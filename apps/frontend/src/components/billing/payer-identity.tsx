'use client';

import React, { FC } from 'react';
import { Input } from '@postmill-ai/react/form/input';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import {
  normalizeTaxId,
  validateTaxId,
} from '@postmill-ai/nestjs-libraries/payments/tax-id';

/**
 * Payer identity for providers that need it to create a customer (Asaas:
 * name + CPF/CNPJ — Organicat F1-05). The document lives only in component
 * state and the checkout request body: never persisted, logged, put in a
 * URL, metadata or analytics. The backend re-validates the check digits
 * and is the authority; this is the same pure validator, reused.
 */

/** Progressive CPF / CNPJ mask; alphanumeric CNPJ letters are preserved (audit L5). */
export const formatTaxId = (raw: string): string => {
  const digits = normalizeTaxId(raw).slice(0, 14);
  if (digits.length <= 11 && /^\d*$/.test(digits)) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/^(.{2})(.)/, '$1.$2')
    .replace(/^(..\..{3})(.)/, '$1.$2')
    .replace(/^(..\..{3}\..{3})(.)/, '$1/$2')
    .replace(/^(..\..{3}\..{3}\/.{4})(.{1,2})$/, '$1-$2');
};

export type PayerIdentityError = 'payer_name_required' | 'tax_id_invalid';

export const payerIdentityError = (
  payerName: string,
  taxId: string,
): PayerIdentityError | null => {
  if (!payerName.trim()) return 'payer_name_required';
  if (!validateTaxId(taxId)) return 'tax_id_invalid';
  return null;
};

/** Request-body fields, only when filled and valid; normalized taxId. */
export const payerIdentityPayload = (
  payerName: string,
  taxId: string,
): { payerName: string; taxId: string } | Record<string, never> => {
  const valid = validateTaxId(taxId);
  if (!payerName.trim() || !valid) return {};
  return { payerName: payerName.trim(), taxId: valid.digits };
};

export const PayerIdentityFields: FC<{
  payerName: string;
  taxId: string;
  onPayerNameChange: (value: string) => void;
  onTaxIdChange: (value: string) => void;
  /** Show field errors (after a submit attempt). */
  showErrors?: boolean;
}> = ({ payerName, taxId, onPayerNameChange, onTaxIdChange, showErrors }) => {
  const t = useT();
  const error = showErrors ? payerIdentityError(payerName, taxId) : null;
  return (
    <div className="flex flex-col gap-[4px]">
      <div className="text-[14px] text-textItemBlur">
        {t(
          'billing_payer_identity_description',
          'Para assinar via Asaas (Pix, boleto ou cartão), informe quem vai pagar. O CPF/CNPJ é usado só para criar o cliente no Asaas e não fica salvo aqui.',
        )}
      </div>
      <Input
        label={t('billing_payer_name', 'Nome do pagador')}
        translationKey="billing_payer_name"
        placeholder={t(
          'billing_payer_name_placeholder',
          'Nome completo ou razão social',
        )}
        disableForm={true}
        name="payerName"
        maxLength={120}
        autoComplete="name"
        value={payerName}
        onChange={(e) => onPayerNameChange(e.target.value)}
        error={
          error === 'payer_name_required'
            ? t('billing_payer_name_required', 'Informe o nome do pagador.')
            : undefined
        }
      />
      <Input
        label={t('billing_payer_tax_id', 'CPF/CNPJ do pagador')}
        translationKey="billing_payer_tax_id"
        placeholder="CPF ou CNPJ (00.000.000/0000-00)"
        disableForm={true}
        name="taxId"
        maxLength={18}
        inputMode="text"
        autoComplete="off"
        value={taxId}
        onChange={(e) => onTaxIdChange(formatTaxId(e.target.value))}
        error={
          error === 'tax_id_invalid'
            ? t(
                'billing_payer_tax_id_invalid',
                'Informe um CPF ou CNPJ válido para assinar via Asaas.',
              )
            : undefined
        }
      />
    </div>
  );
};
