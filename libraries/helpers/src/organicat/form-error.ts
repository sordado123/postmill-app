// Friendly form-error mapping (audit 2026-12-28, frontend M7): raw Zod
// JSON blobs and English SyntaxErrors must never reach pt-BR users.

interface ZodLikeIssue { path?: unknown[]; message?: string }

/**
 * Map a thrown error to a short user-facing message:
 * - ZodError -> first issue as "campo: mensagem" (capped), never JSON.
 * - SyntaxError (JSON.parse of settings) -> the pt fallback.
 * - Anything else -> its message, capped at 500 chars; empty -> fallback.
 */
export function friendlyFormError(error: unknown, fallback: string): string {
  const issues = (error as { issues?: unknown })?.issues;
  if (Array.isArray(issues) && issues.length) {
    const first = issues[0] as ZodLikeIssue;
    const path = Array.isArray(first.path) ? first.path.join('.') : '';
    const message = typeof first.message === 'string' && first.message ? first.message : fallback;
    return (path ? path + ': ' + message : message).slice(0, 500);
  }
  if (error instanceof SyntaxError) return fallback;
  const message = error instanceof Error ? error.message : '';
  if (!message || message.startsWith('[') || message.startsWith('{')) return fallback;
  return message.slice(0, 500);
}
