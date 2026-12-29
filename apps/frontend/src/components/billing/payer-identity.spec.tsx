import { fireEvent, render, screen } from '@testing-library/react';
import {
  PayerIdentityFields,
  formatTaxId,
  payerIdentityError,
  payerIdentityPayload,
} from './payer-identity';

vi.mock(
  '@postmill-ai/react/translation/get.transation.service.client',
  () => ({
    useT: () => (_key: string, fallback: string) => fallback,
  })
);

describe('payer identity (Asaas checkout, F1-05)', () => {
  it('masks CPF and CNPJ progressively', () => {
    expect(formatTaxId('52998224725')).toBe('529.982.247-25');
    expect(formatTaxId('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatTaxId('52998')).toBe('529.98');
    expect(formatTaxId('12ABC34501DE35')).toBe('12.ABC.345/01DE-35');
  });

  it('validates name and check digits client-side', () => {
    expect(payerIdentityError('', '529.982.247-25')).toBe(
      'payer_name_required'
    );
    expect(payerIdentityError('Maria Silva', '')).toBe('tax_id_invalid');
    expect(payerIdentityError('Maria Silva', '529.982.247-24')).toBe(
      'tax_id_invalid'
    );
    expect(payerIdentityError('Maria Silva', '111.111.111-11')).toBe(
      'tax_id_invalid'
    );
    expect(payerIdentityError('Maria Silva', '529.982.247-25')).toBeNull();
    expect(payerIdentityError('Empresa LTDA', '11.222.333/0001-81')).toBeNull();
  });

  it('payload carries trimmed name and digits only, or nothing', () => {
    expect(payerIdentityPayload(' Maria Silva ', '529.982.247-25')).toEqual({
      payerName: 'Maria Silva',
      taxId: '52998224725',
    });
    expect(payerIdentityPayload('', '529.982.247-25')).toEqual({});
    expect(payerIdentityPayload('Maria Silva', '123')).toEqual({});
  });

  it('renders PT fields, masks typing and shows errors after attempt', () => {
    const onTaxIdChange = vi.fn();
    render(
      <PayerIdentityFields
        payerName=""
        taxId=""
        onPayerNameChange={vi.fn()}
        onTaxIdChange={onTaxIdChange}
        showErrors={true}
      />
    );
    expect(screen.getByText('Nome do pagador')).toBeTruthy();
    expect(screen.getByText('CPF/CNPJ do pagador')).toBeTruthy();
    expect(screen.getByText('Informe o nome do pagador.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('CPF ou CNPJ (00.000.000/0000-00)'), {
      target: { value: '52998224725' },
    });
    expect(onTaxIdChange).toHaveBeenCalledWith('529.982.247-25');
  });
});
