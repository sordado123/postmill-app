// Shared strict money parsing for Organicat forms (audit 2026-12-28,
// frontend M4). The old per-form copies did Number(value.replace(',', '.')),
// so pt-BR thousand format "1.234,56" became NaN -> JSON null, silently
// turning a typed spend cap into "no cap" and a price into "sob consulta".
// Here invalid input throws a pt-BR message the form frame can show.

export const MONEY_ERROR = 'Valor inválido. Use o formato 1.234,56 (sem sinal negativo).';

/**
 * Parse a typed amount in reais to integer cents.
 * Accepts "49", "49,9", "49,90", "1.234,56", "1234.56", "R$ 49,90".
 * Empty -> null (unknown, never zero). Anything else invalid throws.
 */
export function parseMoneyCents(value: string): number | null {
  const raw = value.trim().replace(/^R\$\s*/i, '');
  if (!raw) return null;
  let normalized: string;
  if (raw.includes(',')) {
    // pt-BR: dots are thousand separators, comma is the decimal mark.
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(raw)) throw new Error(MONEY_ERROR);
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else {
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error(MONEY_ERROR);
    normalized = raw;
  }
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(MONEY_ERROR);
  return cents;
}

/** Like parseMoneyCents but empty is also an error (required amount). */
export function requireMoneyCents(value: string): number {
  const cents = parseMoneyCents(value);
  if (cents === null) throw new Error(MONEY_ERROR);
  return cents;
}
