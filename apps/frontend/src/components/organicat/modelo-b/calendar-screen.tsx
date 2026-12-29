'use client';

import React, { FC, ReactNode, useCallback } from 'react';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { CalendarTopNav } from './calendar-top-nav';
import { MediaLibrary } from './media-library';
import { InstagramPreview } from './instagram-preview';
import { modeloB } from './theme';

const LIBRARY_SEARCH_ID = 'modelo-b-library-search';

/** Status legend from the reference board (Agendado / Publicado / Rascunho). */
export const ModeloBStatusLegend: FC = () => {
  const t = useT();
  const items = [
    { color: modeloB.green, label: t('scheduled', 'Agendado') },
    { color: modeloB.blue, label: t('published', 'Publicado') },
    { color: modeloB.orange, label: t('draft', 'Rascunho') },
  ];
  return (
    <div
      className="flex items-center justify-center gap-[28px] pt-[14px] shrink-0"
      aria-label={t('modelo_b_status_legend', 'Legenda de status')}
    >
      {items.map((item) => (
        <span
          key={item.label}
          className="flex items-center gap-[7px] text-[13px] font-[500]"
          style={{ color: modeloB.muted }}
        >
          <span
            className="w-[9px] h-[9px] rounded-full"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
    </div>
  );
};

/**
 * Modelo B calendar screen shell: top nav + Biblioteca de Mídia (left) +
 * Calendário de Conteúdo (center, the existing calendar passed as children
 * so every interaction — drag & drop, filters, plan gates — is preserved) +
 * Prévia do Instagram (right). Side columns collapse away on smaller
 * screens; the center calendar keeps its own mobile behaviour.
 */
export const ModeloBCalendarScreen: FC<{ children: ReactNode }> = ({
  children,
}) => {
  const t = useT();
  const focusLibrarySearch = useCallback(() => {
    document.getElementById(LIBRARY_SEARCH_ID)?.focus();
  }, []);

  return (
    <div
      className="flex-1 min-w-0 min-h-0 flex flex-col gap-[16px] p-[16px] mobile:p-[10px]"
      style={{
        backgroundColor: modeloB.bg,
        color: modeloB.text,
        fontFamily:
          "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <CalendarTopNav onSearchClick={focusLibrarySearch} />
      <div className="flex-1 min-h-0 grid gap-[16px] grid-cols-1 min-[1100px]:grid-cols-[290px_minmax(0,1fr)] min-[1500px]:grid-cols-[310px_minmax(0,1fr)_360px]">
        <div className="hidden min-[1100px]:flex min-h-0 [&>section]:flex-1">
          <MediaLibrary searchInputId={LIBRARY_SEARCH_ID} />
        </div>
        <section
          className="flex flex-col min-w-0 min-h-0 border bg-white p-[20px] mobile:p-[12px]"
          style={{
            borderColor: modeloB.border,
            borderRadius: modeloB.radiusCard,
            boxShadow: modeloB.shadowCard,
          }}
          aria-label={t('modelo_b_content_calendar', 'Calendário de Conteúdo')}
        >
          <h1 className="text-[26px] font-[700] tracking-[-0.4px] shrink-0">
            {t('modelo_b_content_calendar', 'Calendário de Conteúdo')}
          </h1>
          <div className="mt-[14px] flex-1 min-h-0 flex flex-col gap-[12px]">
            {children}
          </div>
          <ModeloBStatusLegend />
        </section>
        <div className="hidden min-[1500px]:flex min-h-0 [&>section]:flex-1">
          <InstagramPreview />
        </div>
      </div>
    </div>
  );
};
