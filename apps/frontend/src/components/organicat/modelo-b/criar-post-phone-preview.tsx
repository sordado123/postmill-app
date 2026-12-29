'use client';

import React, { FC, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLaunchStore } from '@postmill-ai/frontend/components/composer/store';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import SafeImage from '@postmill-ai/react/helpers/safe.image';
import { newDayjs } from '@postmill-ai/frontend/components/layout/set.timezone';
import { modeloB } from './theme';
import { splitCaptionHashtags } from './hashtags';
import { LeafLogo } from './calendar-top-nav';

const GREEN = '#2e9e4f';

const handleOf = (name?: string, display?: string): string => {
  const raw = (display || name || 'organicat').trim().replace(/^@/, '');
  return `@${raw.replace(/\s+/g, '').toLowerCase()}`;
};

const isVideoPath = (path?: string): boolean =>
  /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(path || '');

const ActionIcon: FC<{ d: string; label: string }> = ({ d, label }) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#17201a"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    role="img"
    aria-label={label}
  >
    <path d={d} />
  </svg>
);

/**
 * Modelo B live phone preview for "Criar post": reads the composer store
 * (current channel override or the global caption, first media, selected
 * channel handle, scheduled date) so it updates as the user types. The
 * hashtags shown in blue are the field value passed in, falling back to the
 * trailing hashtag block already in the caption.
 */
export const CriarPostPhonePreview: FC<{
  hashtags: string;
  timezone?: string;
  submitMode: 'now' | 'schedule';
}> = ({ hashtags, timezone, submitMode }) => {
  const t = useT();
  const {
    global,
    internal,
    current,
    selectedIntegrations,
    integrations,
    date,
  } = useLaunchStore(
    useShallow((state) => ({
      global: state.global,
      internal: state.internal,
      current: state.current,
      selectedIntegrations: state.selectedIntegrations,
      integrations: state.integrations,
      date: state.date,
    })),
  );

  const value = useMemo(() => {
    const override =
      current !== 'global'
        ? internal.find((item) => item.integration.id === current)
            ?.integrationValue?.[0]
        : undefined;
    return override || global?.[0];
  }, [current, global, internal]);

  const { caption, hashtags: captionHashtags } = useMemo(
    () => splitCaptionHashtags(value?.content || ''),
    [value?.content],
  );
  const shownHashtags = hashtags.trim()
    ? hashtags.trim().split(/\s+/)
    : captionHashtags;

  const channel =
    selectedIntegrations.find(({ integration }) => integration.id === current)
      ?.integration ||
    selectedIntegrations[0]?.integration ||
    integrations[0];
  const handle = handleOf(channel?.name, channel?.display);
  const media = value?.media?.[0] as
    { path?: string; thumbnail?: string } | undefined;
  const scheduled = date ? newDayjs(date.valueOf(), timezone) : null;

  return (
    <div
      className="mx-auto w-full max-w-[360px] shrink-0"
      aria-label={t('modelo_b_live_preview', 'Prévia ao vivo')}
    >
      <div className="rounded-[44px] border-[10px] border-[#111417] bg-white shadow-[0_24px_60px_rgba(23,32,26,.22)] overflow-hidden">
        {/* Notch */}
        <div className="relative flex justify-center bg-white pt-[6px]">
          <div className="h-[22px] w-[110px] rounded-full bg-[#111417]" />
        </div>
        {/* Header */}
        <div className="flex items-center gap-[10px] px-[16px] py-[10px]">
          {channel?.picture ? (
            <SafeImage
              src={channel.picture}
              alt=""
              className="h-[38px] w-[38px] rounded-full object-cover"
            />
          ) : (
            <LeafLogo size={38} />
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-[14px] font-[700] text-[#17201a]">
              {t('modelo_b_live_preview', 'Prévia ao vivo')}
            </div>
            <div className="truncate text-[13px] font-[600] text-[#17201a]">
              {handle}
            </div>
          </div>
          <span
            aria-hidden="true"
            className="text-[18px] font-[700] tracking-[2px] text-[#17201a]"
          >
            ···
          </span>
        </div>
        {/* Media */}
        <div className="relative aspect-square w-full bg-[#eef1ee]">
          {media?.path ? (
            isVideoPath(media.path) ? (
              <video
                src={media.path}
                poster={media.thumbnail}
                className="h-full w-full object-cover"
                muted
                playsInline
                preload="metadata"
              />
            ) : (
              <SafeImage
                src={media.thumbnail || media.path}
                alt=""
                className="h-full w-full object-cover"
              />
            )
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-[8px] px-[24px] text-center">
              <LeafLogo size={56} />
              <p className="text-[13px] text-[#5c6a60]">
                {t(
                  'modelo_b_preview_media_placeholder',
                  'Sua foto ou vídeo aparece aqui',
                )}
              </p>
            </div>
          )}
          {(value?.media?.length || 0) > 1 && (
            <span className="absolute right-[10px] top-[10px] rounded-full bg-black/60 px-[8px] py-[2px] text-[11px] font-[600] text-white">
              1/{value!.media.length}
            </span>
          )}
        </div>
        {/* Actions */}
        <div className="flex items-center gap-[16px] px-[16px] pt-[12px]">
          <ActionIcon
            label={t('modelo_b_like', 'Curtir')}
            d="M12 20.7C6.4 17 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4.9 4.4 2.4C13 5.9 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7.1-9 10.8Z"
          />
          <ActionIcon
            label={t('modelo_b_comment', 'Comentar')}
            d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5Z"
          />
          <ActionIcon
            label={t('modelo_b_share', 'Compartilhar')}
            d="M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8 21 3Z"
          />
          <span className="flex-1" />
          <ActionIcon
            label={t('modelo_b_save', 'Salvar')}
            d="M6 3h12v18l-6-4.5L6 21V3Z"
          />
        </div>
        {/* Caption */}
        <div className="px-[16px] pb-[14px] pt-[8px] text-[13.5px] leading-[1.45] text-[#17201a]">
          <p className="whitespace-pre-wrap break-words">
            <span className="font-[700]">{handle}</span>{' '}
            {caption ||
              t(
                'modelo_b_preview_caption_placeholder',
                'Escreva a legenda para ver a prévia…',
              )}
          </p>
          {shownHashtags.length > 0 && (
            <p
              className="mt-[4px] break-words font-[500]"
              style={{ color: '#1d4ed8' }}
            >
              {shownHashtags.join(' ')}
            </p>
          )}
          {submitMode === 'schedule' && scheduled && (
            <span
              className="mt-[12px] inline-flex items-center gap-[6px] rounded-full px-[10px] py-[4px] text-[12px] font-[600]"
              style={{ backgroundColor: modeloB.greenSoft, color: '#1e6b34' }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              {t('modelo_b_scheduled_for', 'Agendado para')}{' '}
              {scheduled.format('DD/MM')} • {scheduled.format('HH:mm')}
            </span>
          )}
          {submitMode === 'now' && (
            <span
              className="mt-[12px] inline-flex items-center gap-[6px] rounded-full px-[10px] py-[4px] text-[12px] font-[600]"
              style={{ backgroundColor: modeloB.greenSoft, color: GREEN }}
            >
              {t('modelo_b_publish_now', 'Publicar agora')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
