/**
 * Brazilian tax-id (CPF/CNPJ) validation for checkout (Organicat F1-05).
 * Pure functions; the document itself is never persisted by Organicat — it is
 * forwarded to the payment provider (Asaas requires cpfCnpj to create a
 * customer) and, for trial anti-abuse, only a salted hash is stored.
 *
 * Audit billing L5: supports the alphanumeric CNPJ (12 alphanumeric chars +
 * 2 numeric check digits, value = charCode - 48 per Receita Federal) and
 * rejects surrounding junk instead of silently extracting digits from any
 * string that happens to contain a valid document.
 */

export type TaxIdKind = 'cpf' | 'cnpj';

/** Strip only the documented formatting characters; keep letters (new CNPJ). */
export function normalizeTaxId(raw: string | null | undefined): string {
  return (raw || '').replace(/[\s.\-/]/g, '').toUpperCase();
}

function checkDigit(values: number[], weights: number[]): number {
  const sum = weights.reduce((acc, w, i) => acc + values[i] * w, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function validateTaxId(
  raw: string | null | undefined,
): { kind: TaxIdKind; digits: string } | null {
  // Strict shape after removing formatting: anything else (letters in a
  // CPF, prose around the number, stray symbols) is not a tax id.
  if (!raw || !/^[\s.\-/0-9A-Za-z]+$/.test(raw)) return null;
  const digits = normalizeTaxId(raw);
  if (/^(.)\1+$/.test(digits)) return null;
  if (/^\d{11}$/.test(digits)) {
    const values = [...digits].map(Number);
    const d1 = checkDigit(values, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = checkDigit(values, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d1 === values[9] && d2 === values[10]
      ? { kind: 'cpf', digits }
      : null;
  }
  if (/^[0-9A-Z]{12}\d{2}$/.test(digits)) {
    const values = [...digits].map((c) => c.charCodeAt(0) - 48);
    const d1 = checkDigit(values, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = checkDigit(values, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d1 === values[12] && d2 === values[13]
      ? { kind: 'cnpj', digits }
      : null;
  }
  return null;
}

/** Masked form safe for logs/UI: keeps only the last two characters visible. */
export function maskTaxId(raw: string | null | undefined): string {
  const digits = normalizeTaxId(raw);
  if (digits.length < 4) return '***';
  return `${'*'.repeat(digits.length - 2)}${digits.slice(-2)}`;
}
