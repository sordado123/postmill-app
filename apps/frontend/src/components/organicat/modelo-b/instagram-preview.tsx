'use client';

import React, { FC, useMemo } from 'react';
import Link from 'next/link';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useMediaDirectory } from '@postmill-ai/react/helpers/use.media.directory';
import { VideoOrImage } from '@postmill-ai/react/helpers/video.or.image';
import { isVideoPath } from '@postmill-ai/helpers/utils/video.extensions';
import { useCalendar } from '@postmill-ai/frontend/components/launches/calendar';
import {
  calendarPostStatus,
  groupCalendarPosts,
} from '@postmill-ai/frontend/components/launches/calendar/model';
import { newDayjs } from '@postmill-ai/frontend/components/layout/set.timezone';
import { LeafLogo } from './calendar-top-nav';
import { modeloB } from './theme';

/**
 * Modelo B "Prévia do Instagram" column: a phone frame showing how the
 * loaded calendar posts (real thumbnails, real schedule) will read as an
 * Instagram profile grid. Profile identity comes from the connected
 * Instagram integration when there is one; nothing is fabricated.
 */
const STATUS_META: Record<string, { color: string; labelKey: string; label: string }> = {
  SCHEDULED: { color: modeloB.green, labelKey: 'scheduled', label: 'Agendado' },
  PUBLISHING: { color: modeloB.green, labelKey: 'publishing', label: 'Publicando' },
  PUBLISHED: { color: modeloB.blue, labelKey: 'published', label: 'Publicado' },
  DRAFT: { color: modeloB.orange, labelKey: 'draft', label: 'Rascunho' },
  IN_REVIEW: { color: modeloB.orange, labelKey: 'in_review', label: 'Em revisão' },
  FAILED: { color: '#d64545', labelKey: 'failed', label: 'Falhou' },
};

const InstagramGlyph: FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="modelo-b-ig" x1="0" y1="24" x2="24" y2="0">
        <stop stopColor="#feda75" />
        <stop offset="0.35" stopColor="#fa7e1e" />
        <stop offset="0.65" stopColor="#d62976" />
        <stop offset="1" stopColor="#962fbf" />
      </linearGradient>
    </defs>
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="url(#modelo-b-ig)" strokeWidth="2" />
    <circle cx="12" cy="12" r="4.2" stroke="url(#modelo-b-ig)" strokeWidth="2" />
    <circle cx="17.4" cy="6.6" r="1.3" fill="url(#modelo-b-ig)" />
  </svg>
);

export const InstagramPreview: FC = () => {
  const t = useT();
  const mediaDir = useMediaDirectory();
  const { posts, integrations, timezone, loading, error, reloadCalendarView } =
    useCalendar();

  const instagram = integrations.find((integration) =>
    integration.identifier?.toLowerCase().includes('instagram')
  );
  const handle =
    instagram?.display || instagram?.name || 'organicat';

  const cards = useMemo(
    () =>
      groupCalendarPosts(posts.filter((post) => post.thumb?.path))
        .sort((a, b) => a.minute.localeCompare(b.minute))
        .slice(0, 9),
    [posts]
  );

  const nextScheduled = useMemo(
    () =>
      posts
        .filter((post) => calendarPostStatus(post) === 'SCHEDULED')
        .sort((a, b) => +new Date(a.publishDate) - +new Date(b.publishDate))[0],
    [posts]
  );

  const scheduledCount = posts.filter(
    (post) => calendarPostStatus(post) === 'SCHEDULED'
  ).length;
  const publishedCount = posts.filter(
    (post) => calendarPostStatus(post) === 'PUBLISHED'
  ).length;

  return (
    <section
      className="flex flex-col min-h-0 min-w-0 border p-[20px] mobile:p-[14px]"
      style={{
        backgroundColor: '#f4f4f2',
        borderColor: modeloB.border,
        borderRadius: modeloB.radiusCard,
        boxShadow: modeloB.shadowCard,
        color: modeloB.text,
      }}
      aria-label={t('modelo_b_instagram_preview', 'Prévia do Instagram')}
    >
      <h2 className="text-[22px] font-[700] tracking-[-0.3px]">
        {t('modelo_b_instagram_preview', 'Prévia do Instagram')}
      </h2>
      <p className="mt-[6px] text-[13px]" style={{ color: modeloB.muted }}>
        {nextScheduled
          ? `${t('modelo_b_viewing', 'Visualizando')}: ${t('modelo_b_scheduled_post', 'Post agendado para')} ${newDayjs(nextScheduled.publishDate, timezone).format('DD/MM')} ${t('modelo_b_at', 'às')} ${newDayjs(nextScheduled.publishDate, timezone).format('HH:mm')}`
          : t(
              'modelo_b_preview_empty_hint',
              'Agende um post com mídia para ver a prévia do feed.'
            )}
      </p>

      {/* Phone frame */}
      <div className="mt-[16px] mx-auto w-full max-w-[320px] flex-1 min-h-0 flex flex-col rounded-[36px] border-[3px] border-[#1c1c1e] bg-white overflow-hidden shadow-[0_12px_32px_rgba(23,32,26,0.18)]">
        <div className="flex items-center gap-[8px] px-[16px] pt-[14px]">
          <InstagramGlyph />
          <span className="text-[16px] font-[700] truncate">{handle}</span>
          {!!instagram && (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#3897f0" aria-hidden="true">
              <path d="M12 1.8 14.5 4l3.3-.3 1 3.1 3 1.4-1.2 3.1 1.2 3.1-3 1.4-1 3.1-3.3-.3L12 22.2 9.5 19.6l-3.3.3-1-3.1-3-1.4L3.4 12 2.2 8.9l3-1.4 1-3.1 3.3.3L12 1.8Zm-1.2 14.9 5.4-5.4-1.4-1.4-4 4-1.6-1.6-1.4 1.4 3 3Z" />
            </svg>
          )}
          <span className="ms-auto text-[16px] font-[700] tracking-[2px]" aria-hidden="true">···</span>
        </div>

        <div className="px-[16px] mt-[12px]">
          {instagram?.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={instagram.picture}
              alt=""
              className="w-[44px] h-[44px] rounded-full object-cover"
            />
          ) : (
            <LeafLogo size={44} />
          )}
          <div className="mt-[8px] text-[14px] font-[700]">{handle}</div>
          <div className="text-[12px]" style={{ color: modeloB.muted }}>
            {scheduledCount} {t('modelo_b_scheduled_count', 'agendados')} •{' '}
            {publishedCount} {t('modelo_b_published_count', 'publicados')}
          </div>
          <div className="text-[12px] font-[500]" style={{ color: modeloB.greenDark }}>
            #organicat
          </div>
        </div>

        <div className="mt-[14px] flex-1 min-h-0 overflow-y-auto">
          {error ? (
            <div className="px-[16px] py-[32px] text-center" role="alert">
              <p className="text-[13px]" style={{ color: modeloB.muted }}>
                {t(
                  'modelo_b_preview_load_failed',
                  'Não foi possível carregar a prévia agora.'
                )}
              </p>
              <button
                type="button"
                onClick={() => void reloadCalendarView()}
                className="mt-[12px] min-h-[44px] rounded-[10px] px-[18px] text-[14px] font-[600] text-white"
                style={{ backgroundColor: modeloB.greenDark }}
              >
                {t('retry', 'Tentar novamente')}
              </button>
            </div>
          ) : loading && cards.length === 0 ? (
            <div
              className="grid grid-cols-3 gap-[2px]"
              role="status"
              aria-label={t('loading', 'Carregando')}
              aria-busy="true"
            >
              {Array.from({ length: 9 }).map((_, i) => (
                <span
                  key={i}
                  className="aspect-square animate-pulse bg-[#eef1ee]"
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : cards.length === 0 ? (
            <p className="px-[16px] py-[32px] text-center text-[13px]" style={{ color: modeloB.muted }}>
              {t(
                'modelo_b_preview_no_media',
                'Nenhum post com mídia neste período.'
              )}
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-[2px]">
              {cards.map((card) => {
                const meta = STATUS_META[card.status] || STATUS_META.SCHEDULED;
                const when = newDayjs(card.post.publishDate, timezone);
                return (
                  <Link
                    key={card.key}
                    href={`/posts?post=${encodeURIComponent(card.post.id)}`}
                    className="block group min-h-[44px]"
                    title={`${when.format('DD/MM HH:mm')} • ${t(meta.labelKey, meta.label)}`}
                  >
                    <span className="relative block aspect-square overflow-hidden bg-[#eef6ee]">
                      <VideoOrImage
                        autoplay={false}
                        src={mediaDir.set(card.post.thumb!.path)}
                        imageClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        videoClassName="w-full h-full object-cover"
                      />
                      {isVideoPath(card.post.thumb!.path) && (
                        <span className="absolute top-[6px] end-[6px] w-[20px] h-[20px] rounded-full bg-black/45 flex items-center justify-center" aria-hidden="true">
                          <svg width="8" height="9" viewBox="0 0 10 11" fill="white"><path d="M1 1.2v8.6L9 5.5 1 1.2Z" /></svg>
                        </span>
                      )}
                    </span>
                    <span
                      className="block px-[4px] py-[3px] text-[10px] font-[600] truncate"
                      style={{ color: meta.color }}
                    >
                      {when.format('HH:mm')} • {t(meta.labelKey, meta.label)}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Instagram bottom bar (decorative, mirrors the reference) */}
        <div
          className="flex items-center justify-around px-[12px] py-[12px] border-t"
          style={{ borderColor: modeloB.border, color: modeloB.text }}
          aria-hidden="true"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 2.5 11.5h2.8V21h5.2v-6h3v6h5.2v-9.5h2.8L12 3Z" /></svg>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M12 8v8M8 12h8" /></svg>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 20.5S3.5 15.4 3.5 9.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.5 2.9c0 5.8-8.5 10.9-8.5 10.9Z" /></svg>
          <span
            className="w-[24px] h-[24px] rounded-full flex items-center justify-center"
            style={{ backgroundColor: modeloB.greenSoft }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={modeloB.greenDark} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-5.5 8-5.5s6.5 1.5 8 5.5" /></svg>
          </span>
        </div>
      </div>
    </section>
  );
};
