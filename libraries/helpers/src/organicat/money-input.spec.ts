import { describe, expect, it } from 'vitest';
import { parseMoneyCents, requireMoneyCents } from './money-input';
import { friendlyFormError } from './form-error';

describe('parseMoneyCents (frontend M4)', () => {
  it('parses pt-BR thousand format instead of NaN/null', () => {
    expect(parseMoneyCents('1.234,56')).toBe(123456);
    expect(parseMoneyCents('49,90')).toBe(4990);
    expect(parseMoneyCents('49,9')).toBe(4990);
    expect(parseMoneyCents('1234.56')).toBe(123456);
    expect(parseMoneyCents('R$ 49,90')).toBe(4990);
    expect(parseMoneyCents('0')).toBe(0);
  });
  it('empty is null (unknown), invalid/negative throws pt message', () => {
    expect(parseMoneyCents('')).toBeNull();
    expect(parseMoneyCents('  ')).toBeNull();
    for (const bad of ['abc', '-10', '1,234', '1.2.3,4', 'NaN', '1e3'])
      expect(() => parseMoneyCents(bad)).toThrow(/Valor inválido/);
    expect(() => requireMoneyCents('')).toThrow(/Valor inválido/);
  });
});

describe('friendlyFormError (frontend M7)', () => {
  it('maps Zod issues and SyntaxError, never raw JSON', () => {
    expect(friendlyFormError({ issues: [{ path: ['name'], message: 'Obrigatório' }] }, 'fallback'))
      .toBe('name: Obrigatório');
    expect(friendlyFormError(new SyntaxError('Unexpected token'), 'Confira os campos.'))
      .toBe('Confira os campos.');
    expect(friendlyFormError(new Error('[{"code":"x"}]'), 'fallback')).toBe('fallback');
    expect(friendlyFormError(new Error('x'.repeat(900)), 'fallback').length).toBe(500);
  });
});
