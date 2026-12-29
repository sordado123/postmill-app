'use client';

import React, { FC, useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useMediaDirectory } from '@postmill-ai/react/helpers/use.media.directory';
import { VideoOrImage } from '@postmill-ai/react/helpers/video.or.image';
import { isVideoPath } from '@postmill-ai/helpers/utils/video.extensions';
import {
  FileUploader,
} from '@postmill-ai/frontend/components/files/file-uploader';
import type { FileItem } from '@postmill-ai/frontend/components/files/file-manager';
import { modeloB } from './theme';

/**
 * Modelo B "Biblioteca de Mídia" column. Reads the same `/files` listing the
 * file manager uses (search + type filter server-side) and uploads through
 * the existing FileUploader, so quotas / storage providers stay untouched.
 */
type LibraryFilter = '' | 'image' | 'video';

const FILTERS: { value: LibraryFilter; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'image', label: 'Fotos' },
  { value: 'video', label: 'Vídeos' },
];

const formatDuration = (durationMs?: number | null) => {
  if (!durationMs || durationMs <= 0) return null;
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

export const MediaLibrary: FC<{ searchInputId?: string }> = ({
  searchInputId = 'modelo-b-library-search',
}) => {
  const t = useT();
  const fetch = useFetch();
  const mediaDir = useMediaDirectory();
  const [filter, setFilter] = useState<LibraryFilter>('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isLoading, error, mutate } = useSWR(
    `modelo-b-library-${filter}-${debouncedSearch}`,
    async () => {
      const params = new URLSearchParams({ page: '1', limit: '24' });
      if (filter) params.set('type', filter);
      if (debouncedSearch) params.set('search', debouncedSearch);
      const response = await fetch(`/files?${params.toString()}`);
      if (!response.ok) throw new Error('files');
      return response.json();
    },
    { keepPreviousData: true }
  );

  const items: FileItem[] = Array.isArray(data?.results) ? data.results : [];
  const total = typeof data?.total === 'number' ? data.total : items.length;

  return (
    <section
      className="flex flex-col min-h-0 min-w-0 border p-[20px] mobile:p-[14px]"
      style={{
        backgroundColor: '#eef6ee',
        borderColor: modeloB.border,
        borderRadius: modeloB.radiusCard,
        boxShadow: modeloB.shadowCard,
        color: modeloB.text,
      }}
      aria-label={t('modelo_b_media_library', 'Biblioteca de Mídia')}
    >
      <h2 className="text-[22px] font-[700] tracking-[-0.3px]">
        {t('modelo_b_media_library', 'Biblioteca de Mídia')}
      </h2>

      <div className="relative mt-[16px]">
        <input
          id={searchInputId}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('modelo_b_library_search', 'Buscar na biblioteca...')}
          aria-label={t('modelo_b_library_search', 'Buscar na biblioteca')}
          className="w-full h-[44px] ps-[14px] pe-[42px] rounded-[10px] bg-white border text-[14px] outline-hidden placeholder:text-[#8a978d]"
          style={{ borderColor: modeloB.border, color: modeloB.text }}
        />
        <svg
          className="absolute end-[14px] top-1/2 -translate-y-1/2 pointer-events-none"
          width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke={modeloB.muted} strokeWidth="2" strokeLinecap="round" aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </div>

      <div className="flex gap-[8px] mt-[14px]" role="tablist" aria-label={t('modelo_b_library_filter', 'Filtrar mídia')}>
        {FILTERS.map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={item.value || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(item.value)}
              className={clsx(
                'px-[16px] min-h-[44px] rounded-[10px] text-[14px] border transition-colors',
                active ? 'font-[600] border-transparent' : 'bg-white font-[500]'
              )}
              style={
                active
                  ? { backgroundColor: '#cfe8d2', color: modeloB.text }
                  : { borderColor: modeloB.border, color: modeloB.text }
              }
            >
              {t(`modelo_b_library_${item.value || 'all'}`, item.label)}
            </button>
          );
        })}
      </div>

      <div
        className="mt-[18px] text-[12px] font-[600] tracking-[0.8px] uppercase"
        style={{ color: modeloB.muted }}
      >
        {t('modelo_b_recent', 'Recentes')} • {total}{' '}
        {t('modelo_b_items', total === 1 ? 'item' : 'itens')}
      </div>

      <div className="mt-[12px] flex-1 min-h-0 overflow-y-auto pe-[2px]">
        {error && !data ? (
          <div className="py-[24px] text-center" role="alert">
            <p className="text-[13px]" style={{ color: modeloB.muted }}>
              {t(
                'modelo_b_library_load_failed',
                'Não foi possível carregar a biblioteca agora.'
              )}
            </p>
            <button
              type="button"
              onClick={() => void mutate()}
              className="mt-[12px] min-h-[44px] rounded-[10px] bg-white px-[18px] text-[14px] font-[600] border"
              style={{ borderColor: modeloB.border, color: modeloB.text }}
            >
              {t('retry', 'Tentar novamente')}
            </button>
          </div>
        ) : isLoading && !data ? (
          <div
            className="grid grid-cols-2 gap-[10px]"
            role="status"
            aria-label={t('loading', 'Carregando')}
            aria-busy="true"
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-square rounded-[12px] bg-white/70 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="text-[13px] py-[24px] text-center" style={{ color: modeloB.muted }}>
            {debouncedSearch || filter
              ? t('modelo_b_library_empty_filter', 'Nenhuma mídia encontrada para este filtro.')
              : t('modelo_b_library_empty', 'Nenhuma mídia ainda. Envie a primeira pelo botão de envio.')}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-[10px]">
            {items.map((file) => {
              const src = mediaDir.set(file.thumbnail || file.path);
              const isVideo = file.type === 'video' || isVideoPath(file.path);
              const duration = formatDuration(file.metadata?.durationMs);
              return (
                <Link
                  key={file.id}
                  href={`/files?highlight=${encodeURIComponent(file.id)}`}
                  title={file.originalName || file.name}
                  className="relative block aspect-square rounded-[12px] overflow-hidden bg-white group"
                >
                  <VideoOrImage
                    autoplay={false}
                    src={src}
                    imageClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    videoClassName="w-full h-full object-cover"
                  />
                  {isVideo && (
                    <>
                      <span className="absolute top-[8px] end-[8px] w-[26px] h-[26px] rounded-[8px] bg-black/45 flex items-center justify-center" aria-hidden="true">
                        <svg width="10" height="11" viewBox="0 0 10 11" fill="white"><path d="M1 1.2v8.6L9 5.5 1 1.2Z" /></svg>
                      </span>
                      {!!duration && (
                        <span className="absolute bottom-[8px] end-[8px] px-[6px] py-[1px] rounded-[6px] bg-black/55 text-white text-[11px] font-[600]">
                          {duration}
                        </span>
                      )}
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Existing uploader (quotas, storage providers, progress) restyled to
          the reference's full-width outlined Upload button. */}
      <div className="mt-[16px] shrink-0 [&>div]:mb-0 [&>div>div]:flex-col [&>div>div]:items-stretch [&_button]:w-full [&_button]:!h-[48px] [&_button]:rounded-[12px] [&_button]:border [&_button]:!border-[#b9d8bc] [&_button]:!bg-white/60 [&_button:hover]:!bg-white [&_button]:!text-[15px] [&_button]:font-[600]">
        <FileUploader folderId={null} onUploadComplete={() => mutate()} />
      </div>
    </section>
  );
};
