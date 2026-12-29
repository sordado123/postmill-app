/**
 * True when a Meta Graph API response reports an OAuth token failure.
 *
 * Graph returns an expired, revoked, or unparsable token as HTTP 400 with
 * `error.code === 190` (`OAuthException`) and a message that varies by failure:
 * "Error validating access token", "Invalid OAuth access token - Cannot parse
 * access token", "Session has expired", and so on. Matching only the first
 * message leaves the channel connected while every scheduled post fails, so
 * the code is the reliable signal.
 */
export function isMetaGraphTokenError(body: string): boolean {
  if (!body) {
    return false;
  }

  // Legacy text match kept as a fallback for non-JSON bodies.
  if (body.includes('Error validating access token')) {
    return true;
  }

  try {
    const parsed = JSON.parse(body);
    return Number(parsed?.error?.code) === 190;
  } catch {
    return false;
  }
}

export interface MetaGraphError {
  code: number;
  subcode?: number;
  message?: string;
}

export function parseMetaGraphError(body: string): MetaGraphError | undefined {
  if (!body) return undefined;
  try {
    const parsed = JSON.parse(body);
    const code = Number(parsed?.error?.code);
    if (!Number.isFinite(code)) return undefined;
    return {
      code,
      subcode: Number(parsed?.error?.error_subcode) || undefined,
      message: parsed?.error?.message,
    };
  } catch {
    return undefined;
  }
}

/**
 * Token-shape classification. Meta does not document token prefixes as an
 * API contract, so this is a heuristic fallback only — the authoritative
 * signal is the Facebook Login for Business configuration (config_id) the
 * token was minted under. Verified live 2026-12-29: user tokens EAA…,
 * Business Integration System User tokens EAG…, legacy Instagram Login
 * tokens IGAA….
 */
export type MetaTokenKind = 'system-user' | 'user' | 'instagram-login' | 'unknown';

export function classifyMetaToken(token: string): MetaTokenKind {
  if (!token) return 'unknown';
  if (token.startsWith('EAG')) return 'system-user';
  if (token.startsWith('EAA')) return 'user';
  if (token.startsWith('IGAA')) return 'instagram-login';
  return 'unknown';
}

/**
 * Map a Graph error body to a clear pt-BR message + handling type.
 * 190 = token expired/revoked → reconnect. 10/200 = permission missing →
 * reconnect sharing the asset/permission. Rate-limit codes → retry.
 */
export function mapMetaGraphError(
  body: string
): { type: 'refresh-token' | 'bad-body' | 'retry'; value: string } | undefined {
  if (isMetaGraphTokenError(body) || body?.includes('REVOKED_ACCESS_TOKEN')) {
    return {
      type: 'refresh-token',
      value:
        'A conexão com a Meta expirou ou foi revogada. Reconecte o canal para continuar publicando.',
    };
  }
  const err = parseMetaGraphError(body);
  if (!err) return undefined;
  if (err.code === 10 || err.code === 200) {
    return {
      type: 'refresh-token',
      value:
        'A Meta não concedeu uma permissão necessária. Reconecte o canal e compartilhe a Página/conta e todas as permissões solicitadas.',
    };
  }
  if ([4, 17, 32, 613].includes(err.code)) {
    return {
      type: 'retry',
      value: 'Limite de chamadas da Meta atingido. Tentaremos de novo em alguns minutos.',
    };
  }
  if (err.code === 368) {
    return {
      type: 'bad-body',
      value:
        'A Meta bloqueou temporariamente esta ação por política da plataforma. Verifique a conta no Gerenciador de Negócios.',
    };
  }
  if (err.code === 100) {
    return {
      type: 'bad-body',
      value:
        'A Meta recusou a solicitação (parâmetro inválido ou ativo não compartilhado). Confira se a Página/conta foi compartilhada na conexão.',
    };
  }
  return undefined;
}
