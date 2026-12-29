import { describe, it, expect } from 'vitest';
import { validateTaxId, maskTaxId, normalizeTaxId } from './tax-id';

describe('tax-id', () => {
  it('accepts valid CPF/CNPJ, formatted or not', () => {
    expect(validateTaxId('529.982.247-25')).toEqual({ kind: 'cpf', digits: '52998224725' });
    expect(validateTaxId('11.222.333/0001-81')).toEqual({ kind: 'cnpj', digits: '11222333000181' });
  });
  it('rejects bad checksum, repeated digits, wrong length', () => {
    expect(validateTaxId('529.982.247-24')).toBeNull();
    expect(validateTaxId('111.111.111-11')).toBeNull();
    expect(validateTaxId('123')).toBeNull();
    expect(validateTaxId('')).toBeNull();
    expect(validateTaxId(undefined)).toBeNull();
  });
  it('accepts alphanumeric CNPJ and rejects junk around a valid document (audit L5)', () => {
    expect(validateTaxId('12.ABC.345/01DE-35')).toEqual({ kind: 'cnpj', digits: '12ABC34501DE35' });
    expect(validateTaxId('12abc34501de35')).toEqual({ kind: 'cnpj', digits: '12ABC34501DE35' });
    expect(validateTaxId('cpf: 529.982.247-25')).toBeNull();
    expect(validateTaxId('529.982.247-25!')).toBeNull();
    expect(validateTaxId('5299822472A')).toBeNull();
  });
  it('masks all but last two digits', () => {
    expect(maskTaxId('529.982.247-25')).toBe('*********25');
    expect(normalizeTaxId('11.222.333/0001-81')).toBe('11222333000181');
  });
});
