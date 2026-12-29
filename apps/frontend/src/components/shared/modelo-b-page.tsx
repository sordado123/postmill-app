'use client';

import React from 'react';
import clsx from 'clsx';
import {
  modeloB,
  modeloBCard,
} from '@postmill-ai/frontend/components/organicat/modelo-b/theme';

/**
 * Organicat modelo B — superfícies compartilhadas das telas internas
 * (settings, marcas/agência, studio, vendas, inbox, campanhas, arquivos,
 * admin). Fundo claro, cards brancos arredondados e verde como primário,
 * usando os tokens de `organicat/modelo-b/theme.ts`. Só apresentação:
 * nenhuma lógica, gate de plano ou fluxo de login vive aqui.
 */

export const modeloBPageClass = 'bg-[#f3f5f3] text-[#17201a]';

export const modeloBCardClass = modeloBCard;

export const modeloBPrimaryButtonClass =
  'inline-flex items-center justify-center gap-[8px] rounded-full bg-[#3d9a50] px-[18px] py-[9px] text-[13px] font-[600] text-white transition-colors hover:bg-[#2e7d40] disabled:cursor-not-allowed disabled:opacity-50';

export const modeloBSecondaryButtonClass =
  'inline-flex items-center justify-center gap-[8px] rounded-full border border-[#e3e8e3] bg-white px-[18px] py-[9px] text-[13px] font-[600] text-[#17201a] transition-colors hover:bg-[#e6f3e8] disabled:cursor-not-allowed disabled:opacity-50';

export const modeloBMutedTextClass = 'text-[#5c6a60]';

/** Cabeçalho de página modelo B: título escuro + subtítulo muted + ações. */
export const ModeloBHeader: React.FC<{
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, actions, className }) => (
  <div
    className={clsx(
      'flex flex-wrap items-start justify-between gap-[16px]',
      className
    )}
  >
    <div className="flex min-w-0 flex-col gap-[4px]">
      {title && (
        <h1 className="text-[24px] font-[700] tracking-[-0.02em] text-[#17201a]">
          {title}
        </h1>
      )}
      {subtitle && (
        <p className="max-w-[720px] text-[13px] leading-[1.5] text-[#5c6a60]">
          {subtitle}
        </p>
      )}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-[8px]">{actions}</div>}
  </div>
);

/** Wrapper de página modelo B (fundo claro) com cabeçalho opcional. */
export const ModeloBPage: React.FC<{
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, className, children }) => (
  <div
    className={clsx(
      modeloBPageClass,
      'flex min-w-0 flex-1 flex-col gap-[20px] p-[20px] mobile:p-[16px]',
      className
    )}
    style={{ backgroundColor: modeloB.bg, color: modeloB.text }}
  >
    {(title || subtitle || actions) && (
      <ModeloBHeader title={title} subtitle={subtitle} actions={actions} />
    )}
    {children}
  </div>
);

/** Card branco arredondado modelo B. */
export const ModeloBCard: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => (
  <section className={clsx(modeloBCardClass, 'p-[20px]', className)}>
    {children}
  </section>
);
