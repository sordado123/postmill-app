import { BadRequestException } from '@nestjs/common';
import { isSafePublicHttpsUrl } from '@postmill-ai/nestjs-libraries/dtos/webhooks/webhook.url.validator';

/**
 * Audit auth A6: ONE baseURL gate for the AI and media surfaces (save +
 * test). A provider base URL must never carry credentials: userinfo, ANY
 * query string (not just key/token-looking names — `?auth=`, `?sig=` …)
 * and fragments are rejected, because baseURL is handed back to the
 * settings UI as a non-secret field and mirrored between surfaces for
 * linked providers. SSRF safety (public HTTPS) is checked on top.
 */
export async function assertBaseUrlSafe(
  baseURL: string | undefined,
): Promise<void> {
  if (typeof baseURL !== 'string' || !baseURL.trim()) return;
  let parsed: URL;
  try {
    parsed = new URL(baseURL);
  } catch {
    throw new BadRequestException('A URL do provedor deve ser HTTPS e válida.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new BadRequestException(
      'A URL do provedor não pode conter credenciais, parâmetros de consulta ou fragmento.',
    );
  }
  if (!(await isSafePublicHttpsUrl(baseURL))) {
    throw new BadRequestException(
      'A URL do provedor deve ser HTTPS pública (hosts privados, loopback e não-HTTPS não são permitidos).',
    );
  }
}

/**
 * Display form for a stored baseURL (legacy rows saved before the gate):
 * strip userinfo/query/fragment so a secret embedded there is never echoed
 * back to settings:read holders. Unparseable values are dropped.
 */
export function sanitizeBaseUrlForDisplay(value: string): string | null {
  try {
    const parsed = new URL(value);
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}
