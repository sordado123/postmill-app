export type ConnectionErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'INSUFFICIENT_BALANCE'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'VALIDATION_FAILED'
  | 'TEST_UNAVAILABLE';

const messages: Record<ConnectionErrorCode, string> = {
  INVALID_CREDENTIALS: 'Chave inválida ou sem permissão. Confira a chave no painel do provedor.',
  INSUFFICIENT_BALANCE: 'O provedor informou falta de saldo. Confira o faturamento da sua conta.',
  RATE_LIMITED: 'O provedor limitou as solicitações. Aguarde e tente novamente.',
  UNAVAILABLE: 'Não foi possível acessar o provedor. Tente novamente mais tarde.',
  VALIDATION_FAILED: 'Não foi possível validar a conexão. Confira os dados e as permissões da chave.',
  TEST_UNAVAILABLE: 'Este provedor não oferece verificação de conexão sem gerar conteúdo. Nenhuma geração foi iniciada.',
};

export function connectionFailure(value: unknown, code?: ConnectionErrorCode) {
  const error = value as { status?: number; statusCode?: number; error?: string; message?: string; code?: string } | null;
  const text = [typeof value === 'string' ? value : '', error?.error, error?.message, error?.code].join(' ').toLowerCase();
  const hintedStatus = /\b(?:http|status|code|response)\s*[:=(]?\s*([45]\d{2})\b/i.exec(text);
  const status = Number(error?.status ?? error?.statusCode ?? hintedStatus?.[1]);
  code ??= status === 402 || /insufficient.quota|insufficient.credit|balance|billing|saldo|payment.required/.test(text)
    ? 'INSUFFICIENT_BALANCE'
    : status === 401 || status === 403 || /invalid.*key|bad.*key|unauthori|forbidden|authentication|incorrect.*key/.test(text)
      ? 'INVALID_CREDENTIALS'
      : status === 429 || /rate.limit|too.many/.test(text)
        ? 'RATE_LIMITED'
        : status >= 500 || /timeout|timed.out|network|unreachable|unavailable|fetch.failed/.test(text)
          ? 'UNAVAILABLE' : 'VALIDATION_FAILED';
  // Vendor payloads can echo credentials. Only fixed messages leave this boundary.
  return { ok: false as const, code, error: messages[code], message: messages[code],
    retryable: code === 'RATE_LIMITED' || code === 'UNAVAILABLE' };
}

export async function checkConnection(action: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
  try {
    const result = await action();
    return result.ok ? { ok: true as const, message: 'Conexão verificada.' } : connectionFailure(result);
  } catch (error) {
    return connectionFailure(error);
  }
}
