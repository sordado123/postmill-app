import { describe, expect, it, vi } from 'vitest';
import {
  fetchLogoDataUri,
  handlePdfRequest,
  isAllowedLogoUrl,
  isAllowedPdfRequestUrl,
  PdfBusyError,
  PdfTimeoutError,
  ReportPdfRenderer,
  type LogoFetcher,
  type PdfBrowserLike,
  type PdfPageLike,
} from './report-pdf';

const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeBrowser(overrides: Partial<PdfPageLike> = {}) {
  const pages: PdfPageLike[] = [];
  const browser: PdfBrowserLike & { close: ReturnType<typeof vi.fn> } = {
    connected: true,
    close: vi.fn(async () => undefined),
    on: vi.fn(),
    newPage: vi.fn(async () => {
      const page: PdfPageLike = {
        setRequestInterception: vi.fn(async () => undefined),
        on: vi.fn(),
        setContent: vi.fn(async () => undefined),
        pdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])), // %PDF
        close: vi.fn(async () => undefined),
        ...overrides,
      };
      pages.push(page);
      return page;
    }),
  };
  return { browser, pages };
}

describe('ReportPdfRenderer pool/cache/dedupe', () => {
  it('reuses one Chromium across renders and caches by key', async () => {
    const { browser } = fakeBrowser();
    const launch = vi.fn(async () => browser);
    const renderer = new ReportPdfRenderer({ launch, idleCloseMs: 0 });
    const build = vi.fn(async () => '<html>relatório</html>');

    const a = await renderer.render('org:brand:hash1', build);
    const b = await renderer.render('org:brand:hash1', build); // cache hit
    const c = await renderer.render('org:brand:hash2', build); // new render

    expect(a.toString()).toBe('%PDF');
    expect(b.equals(a)).toBe(true);
    expect(c.equals(a)).toBe(true);
    expect(launch).toHaveBeenCalledTimes(1); // pooled, not per-request
    expect(build).toHaveBeenCalledTimes(2); // hit skipped build+render
    expect(browser.newPage).toHaveBeenCalledTimes(2);
    await renderer.close();
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  it('dedupes in-flight renders of the same key', async () => {
    const { browser } = fakeBrowser();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const build = vi.fn(async () => {
      await gate;
      return '<html>x</html>';
    });
    const renderer = new ReportPdfRenderer({ launch: async () => browser, idleCloseMs: 0 });
    const p1 = renderer.render('k', build);
    const p2 = renderer.render('k', build);
    await tick();
    release();
    const [a, b] = await Promise.all([p1, p2]);
    expect(a.equals(b)).toBe(true);
    expect(build).toHaveBeenCalledTimes(1);
    await renderer.close();
  });

  it('expires cache entries after the TTL', async () => {
    const { browser } = fakeBrowser();
    let now = 1_000;
    const build = vi.fn(async () => '<html>x</html>');
    const renderer = new ReportPdfRenderer({
      launch: async () => browser,
      idleCloseMs: 0,
      cacheTtlMs: 60_000,
      now: () => now,
    });
    await renderer.render('k', build);
    now += 59_000;
    await renderer.render('k', build);
    expect(build).toHaveBeenCalledTimes(1);
    now += 2_000; // past TTL
    await renderer.render('k', build);
    expect(build).toHaveBeenCalledTimes(2);
    await renderer.close();
  });
});

describe('ReportPdfRenderer concurrency + timeout', () => {
  it('caps concurrent pages with the semaphore and bounds the queue', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let concurrent = 0;
    let peak = 0;
    const { browser } = fakeBrowser({
      pdf: vi.fn(async () => {
        concurrent++;
        peak = Math.max(peak, concurrent);
        await gate;
        concurrent--;
        return new Uint8Array([1]);
      }),
    });
    const renderer = new ReportPdfRenderer({
      launch: async () => browser,
      idleCloseMs: 0,
      maxConcurrent: 2,
      maxQueue: 1,
      timeoutMs: 5_000,
    });
    const build = async () => '<html>x</html>';
    const jobs = [
      renderer.render('a', build),
      renderer.render('b', build),
      renderer.render('c', build), // queued
    ];
    await expect(renderer.render('d', build)).rejects.toBeInstanceOf(PdfBusyError);
    await tick();
    release();
    await Promise.all(jobs);
    expect(peak).toBe(2);
    await renderer.close();
  });

  it('times out a hung render, closes the page and recycles the browser', async () => {
    const { browser, pages } = fakeBrowser({
      pdf: vi.fn(() => new Promise<Uint8Array>(() => undefined)), // hangs
    });
    const launch = vi.fn(async () => browser);
    const renderer = new ReportPdfRenderer({ launch, idleCloseMs: 0, timeoutMs: 1_000 });
    await expect(renderer.render('k', async () => '<html>x</html>'))
      .rejects.toBeInstanceOf(PdfTimeoutError);
    await tick();
    expect(pages[0].close).toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled(); // recycled, not reused wedged
    await renderer.close();
  }, 10_000);

  it('blocks external network in the page, allows data:/about:', async () => {
    const { browser, pages } = fakeBrowser();
    const renderer = new ReportPdfRenderer({ launch: async () => browser, idleCloseMs: 0 });
    await renderer.render('k', async () => '<html>x</html>');
    expect(pages[0].setRequestInterception).toHaveBeenCalledWith(true);
    expect(pages[0].on).toHaveBeenCalledWith('request', handlePdfRequest);
    await renderer.close();

    expect(isAllowedPdfRequestUrl('data:image/png;base64,AA==')).toBe(true);
    expect(isAllowedPdfRequestUrl('about:blank')).toBe(true);
    expect(isAllowedPdfRequestUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedPdfRequestUrl('http://example.com/x.png')).toBe(false);
    const abort = vi.fn(async () => undefined);
    const cont = vi.fn(async () => undefined);
    handlePdfRequest({ url: () => 'https://example.com/logo.png', abort, continue: cont });
    expect(abort).toHaveBeenCalledTimes(1);
    expect(cont).not.toHaveBeenCalled();
  });
});

describe('logo guards', () => {
  it('allows only public HTTPS URLs without credentials/custom ports', () => {
    expect(isAllowedLogoUrl('https://cdn.example.com/logo.png')).toBe(true);
    expect(isAllowedLogoUrl('http://cdn.example.com/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('https://user:pass@cdn.example.com/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('https://cdn.example.com:8443/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('https://localhost/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('https://intranet/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('https://printer.local/logo.png')).toBe(false);
    expect(isAllowedLogoUrl('not a url')).toBe(false);
  });

  it('blocks private/loopback/link-local IP literals (v4, v6, mapped)', () => {
    for (const host of [
      '127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.1', '192.168.1.1',
      '169.254.169.254', '0.0.0.0', '100.64.0.1', '[::1]', '[fe80::1]',
      '[fd00::1]', '[::ffff:127.0.0.1]',
    ]) {
      expect(isAllowedLogoUrl(`https://${host}/logo.png`), host).toBe(false);
    }
    expect(isAllowedLogoUrl('https://8.8.8.8/logo.png')).toBe(true);
    expect(isAllowedLogoUrl('https://172.32.0.1/logo.png')).toBe(true);
  });

  const fetcherReturning = (response: Response): LogoFetcher =>
    vi.fn(async () => response);

  it('embeds a small image as data URI with a bounded timeout', async () => {
    const fetcher = fetcherReturning(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    );
    const uri = await fetchLogoDataUri('https://cdn.example.com/logo.png', fetcher);
    expect(uri).toBe(`data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`);
    expect(fetcher).toHaveBeenCalledWith(
      'https://cdn.example.com/logo.png',
      expect.objectContaining({ timeoutMs: 3_000 }),
    );
  });

  it('drops the logo (null, never throws) on bad type, oversize, HTTP error, fetch failure', async () => {
    const url = 'https://cdn.example.com/logo.png';
    await expect(fetchLogoDataUri(url, fetcherReturning(
      new Response('<html>nope</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    ))).resolves.toBeNull();
    await expect(fetchLogoDataUri(url, fetcherReturning(
      new Response(new Uint8Array(600 * 1024), { status: 200, headers: { 'content-type': 'image/png' } }),
    ))).resolves.toBeNull();
    await expect(fetchLogoDataUri(url, fetcherReturning(
      new Response('gone', { status: 404, headers: { 'content-type': 'image/png' } }),
    ))).resolves.toBeNull();
    await expect(fetchLogoDataUri(url, async () => { throw new Error('Blocked URL'); }))
      .resolves.toBeNull();
    // Guard runs before any fetch: private target never reaches the fetcher.
    const spy = vi.fn(async () => new Response('x'));
    await expect(fetchLogoDataUri('https://169.254.169.254/logo.png', spy)).resolves.toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
});
