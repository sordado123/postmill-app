import { isIP } from 'net';
import { safeFetch } from '../dtos/webhooks/safe.fetch';

/**
 * Commerce report PDF rendering (performance + SSRF hardening, 2026-12-28).
 *
 * Before: every request launched a fresh Chromium, with no concurrency
 * limit, no timeout and no cache, and Chromium fetched the brand's
 * arbitrary HTTPS `logoUrl` server-side on each render.
 *
 * Now:
 * - one shared Chromium (browser pool of 1, pages are the unit of work),
 *   relaunched if it disconnects, closed after an idle window;
 * - a FIFO semaphore caps concurrent pages (default 2) with a bounded
 *   queue (default 16) — beyond that the caller gets PdfBusyError (503);
 * - a total deadline (default 20s, queue wait included) — PdfTimeoutError;
 * - a short in-memory cache (default 60s) keyed by the caller
 *   (org + brand + report-content hash) with in-flight dedupe, so a burst
 *   of identical downloads renders once;
 * - the logo is fetched server-side through `safeFetch` (SSRF-safe DNS
 *   pinning, per-hop redirect revalidation) behind explicit guards
 *   (HTTPS only, no credentials/custom port, no private/loopback host,
 *   3s timeout, 512KB cap, image content-type allowlist) and embedded as
 *   a data URI; any failure drops the logo instead of failing the report;
 * - Chromium request interception aborts every subresource that is not
 *   `data:`/`about:` — the page can never reach the network.
 */

export class PdfBusyError extends Error {
  constructor() {
    super('Muitos relatórios em geração. Tente novamente em instantes.');
    this.name = 'PdfBusyError';
  }
}

export class PdfTimeoutError extends Error {
  constructor() {
    super('A geração do relatório demorou demais. Tente novamente.');
    this.name = 'PdfTimeoutError';
  }
}

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

// ---------------------------------------------------------------- logo ---

export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_TIMEOUT_MS = 3_000;

const LOGO_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

function isPrivateIpv4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || // 0.0.0.0/8 "this host"
    a === 10 || // private
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local (cloud metadata)
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 192 && b === 0) || // 192.0.0.0/24 + TEST-NET-1 neighbours
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 100 && b >= 64 && b <= 127) || // CGNAT shared space
    a >= 224 // multicast / reserved
  );
}

function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return isPrivateIpv4(ip);
  if (kind !== 6) return true; // unparseable literal: fail closed
  const lower = ip.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  // URL parsing normalizes ::ffff:127.0.0.1 to the hex form ::ffff:7f00:1.
  const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe8') || lower.startsWith('fe9') ||
    lower.startsWith('fea') || lower.startsWith('feb') || // fe80::/10 link-local
    lower.startsWith('fc') || lower.startsWith('fd') || // fc00::/7 unique-local
    lower.startsWith('ff') // multicast
  );
}

/** Explicit first-line guard; safeFetch re-validates DNS + every redirect. */
export function isAllowedLogoUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (isIP(host)) return !isPrivateIp(host);
  if (!host.includes('.')) return false; // single-label intranet name
  return true;
}

export type LogoFetcher = (
  url: string,
  init: { timeoutMs: number; headers: Record<string, string> },
) => Promise<Response>;

const defaultLogoFetcher: LogoFetcher = (url, init) => safeFetch(url, init);

async function readCapped(response: Response, maxBytes: number): Promise<Buffer | null> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const body = response.body as ReadableStream<Uint8Array> | null;
  if (!body || typeof body.getReader !== 'function') {
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length <= maxBytes ? buf : null;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Fetch the brand logo as an embeddable data URI, or null (logo dropped)
 * on any guard/network/content failure. Never throws.
 */
export async function fetchLogoDataUri(
  rawUrl: string,
  fetcher: LogoFetcher = defaultLogoFetcher,
): Promise<string | null> {
  if (!rawUrl || !isAllowedLogoUrl(rawUrl)) return null;
  try {
    const response = await fetcher(rawUrl, {
      timeoutMs: LOGO_TIMEOUT_MS,
      headers: { accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml' },
    });
    if (!response.ok) return null;
    const contentType = (response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!LOGO_CONTENT_TYPES.has(contentType)) return null;
    const buf = await readCapped(response, LOGO_MAX_BYTES);
    if (!buf || buf.length === 0) return null;
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- renderer ---

export interface PdfRequestLike {
  url(): string;
  abort(): Promise<void>;
  continue(): Promise<void>;
}

export interface PdfPageLike {
  setRequestInterception(enabled: boolean): Promise<void>;
  on(event: 'request', handler: (request: PdfRequestLike) => void): void;
  setContent(html: string, options: { waitUntil: 'load'; timeout: number }): Promise<void>;
  pdf(options: { format: 'A4'; printBackground: boolean }): Promise<Uint8Array>;
  close(): Promise<void>;
}

export interface PdfBrowserLike {
  newPage(): Promise<PdfPageLike>;
  close(): Promise<void>;
  connected?: boolean;
  on?(event: 'disconnected', handler: () => void): void;
}

export type PdfLaunchFn = () => Promise<PdfBrowserLike>;

const defaultLaunch: PdfLaunchFn = async () => {
  const puppeteer = (await import('puppeteer')).default;
  // Only disable Chromium's sandbox in CI/container environments where a
  // real user namespace is unavailable (same policy as campaign reports).
  const disableSandbox =
    process.env.CI === 'true' || process.env.PUPPETEER_DISABLE_SANDBOX === 'true';
  return puppeteer.launch({
    headless: true,
    args: [
      ...(disableSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
      '--disable-dev-shm-usage',
    ],
  }) as unknown as Promise<PdfBrowserLike>;
};

/** The report page may only load embedded data: everything else aborts. */
export function isAllowedPdfRequestUrl(url: string): boolean {
  return url.startsWith('data:') || url.startsWith('about:');
}

export function handlePdfRequest(request: PdfRequestLike): void {
  // Fire-and-forget: interception handlers must not throw into Chromium.
  const action = isAllowedPdfRequestUrl(request.url())
    ? request.continue()
    : request.abort();
  void Promise.resolve(action).catch(() => undefined);
}

export interface ReportPdfRendererOptions {
  launch?: PdfLaunchFn;
  maxConcurrent?: number;
  maxQueue?: number;
  timeoutMs?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  maxCacheBytes?: number;
  idleCloseMs?: number;
  now?: () => number;
}

interface CacheEntry {
  buffer: Buffer;
  expiresAt: number;
}

export class ReportPdfRenderer {
  private readonly launch: PdfLaunchFn;
  private readonly maxConcurrent: number;
  private readonly maxQueue: number;
  private readonly timeoutMs: number;
  private readonly cacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly maxCacheBytes: number;
  private readonly idleCloseMs: number;
  private readonly now: () => number;

  private browserPromise: Promise<PdfBrowserLike> | null = null;
  private active = 0;
  private waiters: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  private cache = new Map<string, CacheEntry>();
  private cacheBytes = 0;
  private inFlight = new Map<string, Promise<Buffer>>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ReportPdfRendererOptions = {}) {
    this.launch = options.launch ?? defaultLaunch;
    this.maxConcurrent = clampInt(
      options.maxConcurrent ?? process.env.COMMERCE_PDF_MAX_CONCURRENT, 2, 1, 8);
    this.maxQueue = clampInt(options.maxQueue, 16, 0, 128);
    this.timeoutMs = clampInt(
      options.timeoutMs ?? process.env.COMMERCE_PDF_TIMEOUT_MS, 20_000, 1_000, 120_000);
    this.cacheTtlMs = clampInt(
      options.cacheTtlMs ?? process.env.COMMERCE_PDF_CACHE_TTL_MS, 60_000, 0, 600_000);
    this.maxCacheEntries = clampInt(options.maxCacheEntries, 20, 1, 200);
    this.maxCacheBytes = clampInt(options.maxCacheBytes, 32 * 1024 * 1024, 1024, 256 * 1024 * 1024);
    this.idleCloseMs = clampInt(options.idleCloseMs, 60_000, 0, 3_600_000);
    this.now = options.now ?? Date.now;
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  /**
   * Render `buildHtml()` to PDF under `key` (org+brand+content hash).
   * Cache hits and in-flight duplicates never touch Chromium; note the
   * caller must authorize before calling — a hit skips buildHtml, not auth.
   */
  async render(key: string, buildHtml: () => Promise<string>): Promise<Buffer> {
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > this.now()) return Buffer.from(hit.buffer);
    if (hit) this.evict(key);
    const pending = this.inFlight.get(key);
    if (pending) return Buffer.from(await pending);
    const work = this.renderUncached(key, buildHtml);
    this.inFlight.set(key, work);
    try {
      return Buffer.from(await work);
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async renderUncached(key: string, buildHtml: () => Promise<string>): Promise<Buffer> {
    const deadline = this.now() + this.timeoutMs;
    await this.acquire(deadline);
    let page: PdfPageLike | null = null;
    try {
      const html = await this.withDeadline(buildHtml(), deadline);
      const browser = await this.withDeadline(this.browser(), deadline);
      page = await this.withDeadline(browser.newPage(), deadline);
      await page.setRequestInterception(true);
      page.on('request', handlePdfRequest);
      const remaining = Math.max(1, deadline - this.now());
      await this.withDeadline(
        page.setContent(html, { waitUntil: 'load', timeout: remaining }), deadline);
      const pdf = await this.withDeadline(
        page.pdf({ format: 'A4', printBackground: true }), deadline);
      const buffer = Buffer.from(pdf);
      this.store(key, buffer);
      return buffer;
    } catch (error) {
      // A hung page can poison the shared browser: recycle it so the next
      // render starts clean. Other in-flight pages fail fast and retry on
      // a fresh browser instead of queueing behind a wedged one.
      if (error instanceof PdfTimeoutError) void this.recycleBrowser();
      throw error;
    } finally {
      if (page) void page.close().catch(() => undefined);
      this.release();
    }
  }

  private withDeadline<T>(work: Promise<T>, deadline: number): Promise<T> {
    const remaining = deadline - this.now();
    if (remaining <= 0) return Promise.reject(new PdfTimeoutError());
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PdfTimeoutError()), remaining);
      timer.unref?.();
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  }

  private acquire(deadline: number): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return Promise.resolve();
    }
    if (this.waiters.length >= this.maxQueue) return Promise.reject(new PdfBusyError());
    return new Promise<void>((resolve, reject) => {
      const waiter = {
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (e: Error) => { clearTimeout(timer); reject(e); },
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new PdfTimeoutError());
      }, Math.max(1, deadline - this.now()));
      timer.unref?.();
      this.waiters.push(waiter);
    });
  }

  private release(): void {
    const next = this.waiters.shift();
    if (next) {
      next.resolve(); // slot transfers; `active` unchanged
    } else {
      this.active = Math.max(0, this.active - 1);
    }
    if (this.active === 0 && this.waiters.length === 0) this.scheduleIdleClose();
  }

  private browser(): Promise<PdfBrowserLike> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (!this.browserPromise) {
      const launched = this.launch().then((browser) => {
        browser.on?.('disconnected', () => {
          if (this.browserPromise === launched) this.browserPromise = null;
        });
        return browser;
      });
      // A failed launch must not be cached forever.
      launched.catch(() => {
        if (this.browserPromise === launched) this.browserPromise = null;
      });
      this.browserPromise = launched;
    }
    return this.browserPromise.then((browser) => {
      if (browser.connected === false) {
        this.browserPromise = null;
        return this.browser();
      }
      return browser;
    });
  }

  private async recycleBrowser(): Promise<void> {
    const current = this.browserPromise;
    this.browserPromise = null;
    if (!current) return;
    try {
      const browser = await current;
      await browser.close();
    } catch {
      // Already dead/failed launch: nothing to recycle.
    }
  }

  private scheduleIdleClose(): void {
    if (this.idleCloseMs <= 0 || !this.browserPromise) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => void this.recycleBrowser(), this.idleCloseMs);
    this.idleTimer.unref?.();
  }

  private store(key: string, buffer: Buffer): void {
    if (this.cacheTtlMs <= 0 || buffer.length > this.maxCacheBytes) return;
    this.evict(key);
    this.cache.set(key, { buffer, expiresAt: this.now() + this.cacheTtlMs });
    this.cacheBytes += buffer.length;
    while (this.cache.size > this.maxCacheEntries || this.cacheBytes > this.maxCacheBytes) {
      const oldest = this.cache.keys().next().value as string;
      this.evict(oldest);
    }
  }

  private evict(key: string): void {
    const entry = this.cache.get(key);
    if (!entry) return;
    this.cacheBytes -= entry.buffer.length;
    this.cache.delete(key);
  }

  /** Shutdown hook (Nest onModuleDestroy): drop cache + close Chromium. */
  async close(): Promise<void> {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.cache.clear();
    this.cacheBytes = 0;
    await this.recycleBrowser();
  }
}
