'use client';

import React, { FC, ReactNode, useState } from 'react';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { MediaLibrary } from './media-library';
import { InstagramPreview } from './instagram-preview';
import { modeloB } from './theme';
import { ORGANICAT } from '@postmill-ai/helpers/branding';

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
      className="flex flex-wrap items-center justify-center gap-x-[28px] gap-y-[6px] pt-[14px] shrink-0"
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
 * Modelo B calendar screen: Biblioteca de Mídia (left) +
 * Calendário de Conteúdo (center, the existing calendar passed as children
 * so every interaction — drag & drop, filters, plan gates — is preserved) +
 * Prévia do Instagram (right). Navigation is the single app nav rendered
 * by the (site) shell (./app-nav) — this screen renders none of its own.
 * Side columns stack behind toggles on smaller screens; the center
 * calendar keeps its own mobile behaviour.
 */
export const ModeloBCalendarScreen: FC<{ children: ReactNode }> = ({
  children,
}) => {
  const t = useT();
  // Below the side-column breakpoints the library/preview stack under the
  // calendar behind toggles instead of disappearing (mobile <lg included).
  const [showLibrary, setShowLibrary] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  return (
    <div
      // In the Organicat shell the page padding/background come from the
      // layout, so the screen sits flush under the app nav.
      className={`flex-1 min-w-0 min-h-0 flex flex-col gap-[16px] ${ORGANICAT ? '' : 'p-[16px] mobile:p-[10px]'}`}
      style={{
        backgroundColor: modeloB.bg,
        color: modeloB.text,
        fontFamily:
          "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <div className="flex flex-wrap gap-[8px] min-[1500px]:hidden">
        <button
          type="button"
          aria-expanded={showLibrary}
          aria-controls="modelo-b-library-panel"
          onClick={() => setShowLibrary((open) => !open)}
          className="min-h-[44px] rounded-[10px] border bg-white px-[16px] text-[14px] font-[600] min-[1100px]:hidden"
          style={{ borderColor: modeloB.border, color: modeloB.text }}
        >
          {t('modelo_b_media_library', 'Biblioteca de Mídia')}
        </button>
        <button
          type="button"
          aria-expanded={showPreview}
          aria-controls="modelo-b-preview-panel"
          onClick={() => setShowPreview((open) => !open)}
          className="min-h-[44px] rounded-[10px] border bg-white px-[16px] text-[14px] font-[600]"
          style={{ borderColor: modeloB.border, color: modeloB.text }}
        >
          {t('modelo_b_instagram_preview', 'Prévia do Instagram')}
        </button>
      </div>
      <div className="flex-1 min-h-0 grid gap-[16px] grid-cols-1 min-[1100px]:grid-cols-[290px_minmax(0,1fr)] min-[1500px]:grid-cols-[310px_minmax(0,1fr)_360px]">
        <div
          id="modelo-b-library-panel"
          className={`${showLibrary ? 'flex' : 'hidden'} order-2 min-[1100px]:order-none min-[1100px]:flex min-h-0 max-[1099px]:h-[520px] [&>section]:flex-1 [&>section]:min-w-0`}
        >
          <MediaLibrary searchInputId={LIBRARY_SEARCH_ID} />
        </div>
        <section
          className="order-1 min-[1100px]:order-none flex flex-col min-w-0 min-h-0 border bg-white p-[20px] mobile:p-[12px]"
          style={{
            borderColor: modeloB.border,
            borderRadius: modeloB.radiusCard,
            boxShadow: modeloB.shadowCard,
          }}
          aria-label={t('modelo_b_content_calendar', 'Calendário de Conteúdo')}
        >
          <h1 className="text-[26px] mobile:text-[21px] font-[700] tracking-[-0.4px] shrink-0">
            {t('modelo_b_content_calendar', 'Calendário de Conteúdo')}
          </h1>
          <div className="mt-[14px] flex-1 min-w-0 min-h-0 flex flex-col gap-[12px] overflow-x-auto">
            {children}
          </div>
          <ModeloBStatusLegend />
        </section>
        <div
          id="modelo-b-preview-panel"
          className={`${showPreview ? 'flex' : 'hidden'} order-3 min-[1500px]:order-none min-[1500px]:flex min-h-0 max-[1499px]:h-[600px] [&>section]:flex-1 [&>section]:min-w-0`}
        >
          <InstagramPreview />
        </div>
      </div>
    </div>
  );
};
