'use client';

import React, {
  FC,
  MutableRefObject,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useShallow } from 'zustand/react/shallow';
import { useLaunchStore } from '@postmill-ai/frontend/components/composer/store';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { useMediaToolsStatus } from '@postmill-ai/frontend/components/layout/use-media-tools-status';
import { newDayjs } from '@postmill-ai/frontend/components/layout/set.timezone';
import { PlatformIcon } from '@postmill-ai/frontend/components/shared/platform-icon';
import { getChannelPlatformName } from '@postmill-ai/frontend/components/shared/channel-platform-label';
import { useRemoveChannelFromPost } from '@postmill-ai/frontend/components/composer/use-remove-channel-from-post';
import { AiVideo } from '@postmill-ai/frontend/components/launches/ai.video';
import { AiImage } from '@postmill-ai/frontend/components/launches/ai.image';
import type { Integrations } from '@postmill-ai/frontend/components/launches/calendar.context';
import { modeloB, modeloBCard } from './theme';
import { captionHtmlToText, splitCaptionHashtags } from './hashtags';
import { CriarPostPhonePreview } from './criar-post-phone-preview';

// Reference board green (task tokens: green #2e9e4f, light bg, radius 16).
const GREEN = '#2e9e4f';
const GREEN_DARK = '#257a3d';

const SectionTitle: FC<{
  icon: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}> = ({ icon, title, subtitle, action }) => (
  <div className="flex items-start gap-[8px]">
    <span aria-hidden="true" className="mt-[2px] shrink-0 text-[#17201a]">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <h2 className="text-[19px] font-[700] leading-[1.25] text-[#17201a]">
        {title}
      </h2>
      {subtitle && <p className="text-[13.5px] text-[#5c6a60]">{subtitle}</p>}
    </div>
    {action}
  </div>
);

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const PencilIcon = (
  <svg {...iconProps}>
    <path d="M17 3.5a2.8 2.8 0 1 1 4 4L8.5 20 3 21.5 4.5 16 17 3.5Z" />
  </svg>
);
const SparklesIcon = (
  <svg {...iconProps}>
    <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" />
    <path d="M19 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" />
  </svg>
);
const ShareIcon = (
  <svg {...iconProps}>
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <circle cx="18" cy="18" r="2.5" />
    <path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" />
  </svg>
);
const CalendarIcon = (
  <svg {...iconProps}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

const channelSublabel = (
  integration: Integrations,
  t: ReturnType<typeof useT>,
): string => {
  const handle = integration.display || integration.name;
  const at = handle.startsWith('@') ? handle : `@${handle.replace(/\s+/g, '')}`;
  switch (integration.identifier) {
    case 'instagram':
    case 'instagram-standalone':
      return `${t('modelo_b_profile', 'Perfil')}: ${at}`;
    case 'facebook':
      return `${t('modelo_b_page', 'Página')}: ${integration.name}`;
    case 'tiktok':
      return `${t('modelo_b_account', 'Conta')}: ${at}`;
    default:
      return handle;
  }
};

export interface CriarPostModeloBProps {
  /** EditorWrapper + channel-needing-details + preflight + settings accordion. */
  editor: ReactNode;
  /** SelectCurrent tabs + the (trigger-less) channel picker panel. */
  channelTabs: ReactNode;
  /** Templates & drafts / assistant / brand picker row. */
  topActions: ReactNode;
  /** Tags, calendar colour, repeat, shortlink, best time, save-as-template. */
  extras: ReactNode;
  /** ShowAllProviders: kept mounted (validation + settings portal), not shown. */
  providers: ReactNode;
  date: dayjs.Dayjs;
  timezone?: string;
  onPickDate: (date: dayjs.Dayjs) => void;
  submitMode: 'now' | 'schedule';
  onSubmitModeChange: (mode: 'now' | 'schedule') => void;
  loading: boolean;
  locked: boolean;
  onSchedule: () => void;
  onDraft: () => void;
  /** Live hashtags field value, read by ManageModal before submit. */
  hashtagsRef: MutableRefObject<string>;
  /** Merge the hashtags field back into the stored caption (on blur). */
  onMergeHashtags: (value: string) => void;
}

/**
 * Modelo B "Criar post" screen (reference board): left white card with
 * Legenda / Hashtags / Gerar com IA / Canais / Agendar publicação and the
 * green Agendar Post + Salvar como rascunho actions; right grey panel with
 * the live phone preview. All state/logic stays in the existing composer
 * (ManageModal + launch store) — this component only recomposes it.
 */
export const CriarPostModeloB: FC<CriarPostModeloBProps> = (props) => {
  const t = useT();
  const user = useUser();
  const { operationAvailable } = useMediaToolsStatus();
  const removeChannel = useRemoveChannelFromPost();
  const {
    integrations,
    selectedIntegrations,
    addOrRemoveSelectedIntegration,
    global,
    internal,
    current,
    addGlobalValueMedia,
    addInternalValueMedia,
  } = useLaunchStore(
    useShallow((state) => ({
      integrations: state.integrations,
      selectedIntegrations: state.selectedIntegrations,
      addOrRemoveSelectedIntegration: state.addOrRemoveSelectedIntegration,
      global: state.global,
      internal: state.internal,
      current: state.current,
      addGlobalValueMedia: state.addGlobalValueMedia,
      addInternalValueMedia: state.addInternalValueMedia,
    })),
  );

  const currentValue = useMemo(() => {
    const override =
      current !== 'global'
        ? internal.find((item) => item.integration.id === current)
            ?.integrationValue?.[0]
        : undefined;
    return override || global?.[0];
  }, [current, global, internal]);
  const captionText = useMemo(
    () => captionHtmlToText(currentValue?.content || ''),
    [currentValue?.content],
  );

  // Hashtags field: derived from the caption's trailing block, edited
  // locally, merged back on blur/submit (see hashtags.ts for why).
  const derivedHashtags = useMemo(
    () => splitCaptionHashtags(currentValue?.content || '').hashtags.join(' '),
    [currentValue?.content],
  );
  const [hashtags, setHashtags] = useState(derivedHashtags);
  const hashtagsFocused = useRef(false);
  const lastDerived = useRef(derivedHashtags);
  useEffect(() => {
    if (derivedHashtags === lastDerived.current) return;
    lastDerived.current = derivedHashtags;
    if (!hashtagsFocused.current) setHashtags(derivedHashtags);
  }, [derivedHashtags]);
  useEffect(() => {
    props.hashtagsRef.current = hashtags;
  }, [hashtags, props.hashtagsRef]);

  const selectable = useMemo(
    () => integrations.filter((i) => !i.inBetweenSteps && !i.disabled),
    [integrations],
  );
  const isSelected = useCallback(
    (id: string) =>
      selectedIntegrations.some(({ integration }) => integration.id === id),
    [selectedIntegrations],
  );
  const toggleChannel = useCallback(
    (integration: Integrations) => {
      if (props.locked) return;
      if (isSelected(integration.id)) {
        void removeChannel(integration);
      } else {
        addOrRemoveSelectedIntegration(integration, {});
      }
    },
    [addOrRemoveSelectedIntegration, isSelected, props.locked, removeChannel],
  );

  const appendAiMedia = useCallback(
    (media: { id: string; path: string }) => {
      const hasOverride =
        current !== 'global' &&
        internal.some((item) => item.integration.id === current);
      if (hasOverride) {
        addInternalValueMedia(current, 0, [media as never]);
      } else {
        addGlobalValueMedia(0, [media as never]);
      }
    },
    [addGlobalValueMedia, addInternalValueMedia, current, internal],
  );
  // Same gates as the editor toolbar: a plan tier plus a configured media
  // operation. Buttons stay visible (reference) but disabled with a reason.
  const aiEnabled = !!user?.tier;
  const videoDisabled = !aiEnabled || !operationAvailable('video');
  const imageDisabled = !aiEnabled || !operationAvailable('image');

  const zoned = newDayjs(props.date.valueOf(), props.timezone);
  const pickDatePart = (part: 'date' | 'time', value: string) => {
    if (!value) return;
    const next =
      part === 'date'
        ? newDayjs(`${value}T${zoned.format('HH:mm')}`, props.timezone)
        : newDayjs(`${zoned.format('YYYY-MM-DD')}T${value}`, props.timezone);
    if (next.isValid()) props.onPickDate(next);
  };

  const scheduleDisabled =
    selectedIntegrations.length === 0 || props.loading || props.locked;
  // Phone preview stacks below the form on mobile, behind a toggle so the
  // publish actions stay reachable without scrolling past it.
  const [showPreview, setShowPreview] = useState(false);

  return (
    <div
      className="light h-full min-h-0 w-full flex-1 overflow-y-auto"
      style={{ backgroundColor: modeloB.bg }}
      data-modelo-b="criar-post"
      aria-busy={props.loading || undefined}
    >
      <div className="mx-auto grid w-full max-w-[1280px] grid-cols-1 gap-[20px] p-[16px] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)] lg:p-[24px]">
        {/* Left card */}
        <section
          className={clsx(
            modeloBCard,
            'flex min-w-0 flex-col gap-[22px] p-[16px] sm:p-[24px] lg:p-[32px]',
          )}
        >
          <header>
            <h1 className="text-[28px] sm:text-[34px] font-[800] leading-[1.1] tracking-[-0.02em] text-[#17201a]">
              {t('modelo_b_create_post_title', 'Criar post')}
            </h1>
            <p className="mt-[6px] text-[15px] text-[#3d4a40]">
              {t(
                'modelo_b_create_post_subtitle',
                'Monte seu conteúdo e agende para publicar nas redes sociais.',
              )}
            </p>
            <div className="mt-[14px] flex flex-wrap items-center gap-[8px]">
              {props.topActions}
            </div>
          </header>

          {/* Legenda */}
          <div className="flex flex-col gap-[10px]">
            <SectionTitle
              icon={PencilIcon}
              title={t('modelo_b_caption', 'Legenda')}
            />
            <div className="overflow-hidden rounded-[12px] border border-[#d8ded8] bg-white [&_.bg-newSettings]:bg-white [&_.ProseMirror]:min-h-[96px]">
              {props.editor}
            </div>
            {/* Hashtags */}
            <label className="flex flex-col gap-[4px] rounded-[12px] border border-[#d8ded8] bg-white px-[14px] py-[10px] focus-within:border-[#2e9e4f]">
              <span className="text-[15px] font-[700] text-[#17201a]">
                # {t('modelo_b_hashtags', 'Hashtags')}
              </span>
              <input
                type="text"
                value={hashtags}
                onChange={(event) => setHashtags(event.target.value)}
                onFocus={() => {
                  hashtagsFocused.current = true;
                }}
                onBlur={() => {
                  hashtagsFocused.current = false;
                  props.onMergeHashtags(hashtags);
                }}
                placeholder="#orgânico #sustentavel #produtosnaturais"
                aria-label={t('modelo_b_hashtags', 'Hashtags')}
                className="min-h-[44px] w-full bg-transparent text-[16px] sm:text-[14px] text-[#3d4a40] outline-hidden placeholder:text-[#8a978d]"
              />
            </label>
          </div>

          {/* Gerar com IA */}
          <div className="flex flex-col gap-[10px]">
            <SectionTitle
              icon={SparklesIcon}
              title={t('modelo_b_generate_with_ai', 'Gerar com IA')}
            />
            <div className="grid grid-cols-1 gap-[12px] sm:grid-cols-2">
              <AiVideo
                value={captionText}
                onChange={appendAiMedia}
                disabled={videoDisabled}
                triggerLabel={t(
                  'modelo_b_generate_ai_video',
                  'Gerar com IA — vídeo',
                )}
                triggerClassName="flex h-[52px] w-full items-center justify-center gap-[8px] rounded-[10px] bg-[linear-gradient(90deg,#6d4bd8,#a44bd8_55%,#e05299)] px-[16px] text-white shadow-[0_6px_16px_rgba(164,75,216,.35)]"
              />
              <AiImage
                value={captionText}
                onChange={appendAiMedia}
                disabled={imageDisabled}
                triggerLabel={t(
                  'modelo_b_generate_ai_photo',
                  'Gerar com IA — foto',
                )}
                triggerClassName="flex h-[52px] w-full items-center justify-center gap-[8px] rounded-[10px] border-[1.5px] border-[#2e9e4f] bg-white px-[16px] text-[#257a3d] hover:bg-[#e6f3e8]"
              />
            </div>
            {!aiEnabled && (
              <p className="text-[12.5px] text-[#5c6a60]">
                {t(
                  'modelo_b_ai_needs_plan',
                  'A geração com IA fica disponível com um plano ativo e um provedor de mídia configurado.',
                )}
              </p>
            )}
          </div>

          {/* Canais */}
          <div
            className="flex flex-col gap-[10px]"
            data-tour="create-post-channels"
          >
            <SectionTitle
              icon={ShareIcon}
              title={t('modelo_b_channels', 'Canais')}
              subtitle={t(
                'modelo_b_channels_subtitle',
                'Selecione onde publicar',
              )}
            />
            {selectable.length === 0 ? (
              <p className="rounded-[12px] border border-dashed border-[#c9d4c9] px-[14px] py-[16px] text-[14px] text-[#5c6a60]">
                {t(
                  'modelo_b_no_channels',
                  'Nenhum canal conectado ainda. Conecte um canal para publicar.',
                )}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-2 xl:grid-cols-3">
                {selectable.map((integration) => {
                  const selected = isSelected(integration.id);
                  const platform = getChannelPlatformName(integration);
                  return (
                    <button
                      key={integration.id}
                      type="button"
                      role="switch"
                      aria-checked={selected}
                      aria-label={`${platform} · ${integration.name}`}
                      disabled={props.locked}
                      onClick={() => toggleChannel(integration)}
                      className={clsx(
                        'flex min-h-[56px] items-center gap-[10px] rounded-[12px] border px-[12px] py-[10px] text-start transition-colors',
                        selected
                          ? 'border-[#9fd3ab] bg-[#eef7f0]'
                          : 'border-[#d8ded8] bg-white hover:bg-[#f3f5f3]',
                      )}
                    >
                      <PlatformIcon
                        identifier={integration.identifier}
                        name={platform}
                        size={34}
                        className="shrink-0 rounded-[8px]"
                      />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[14.5px] font-[700] text-[#17201a]">
                          {platform}
                        </span>
                        <span className="block truncate text-[12px] text-[#5c6a60]">
                          {channelSublabel(integration, t)}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={clsx(
                          'relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors',
                          selected ? 'bg-[#2e9e4f]' : 'bg-[#cfd8cf]',
                        )}
                      >
                        <span
                          className={clsx(
                            'absolute top-[3px] flex h-[20px] w-[20px] items-center justify-center rounded-full bg-white text-[11px] font-[800] text-[#2e9e4f] shadow transition-all',
                            selected ? 'left-[23px]' : 'left-[3px]',
                          )}
                        >
                          {selected ? '✓' : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {/* Per-channel editing tabs + full channel picker (existing). */}
            <div className="min-w-0 overflow-x-auto [&>div>div]:px-0">{props.channelTabs}</div>
          </div>

          {/* Agendar publicação */}
          <div
            className="flex flex-col gap-[10px]"
            data-tour="create-post-schedule"
          >
            <SectionTitle
              icon={CalendarIcon}
              title={t('modelo_b_schedule_publication', 'Agendar publicação')}
              subtitle={t(
                'modelo_b_schedule_subtitle',
                'Defina data e hora para publicação',
              )}
              action={
                <div
                  className="flex shrink-0 rounded-full border border-[#d8ded8] bg-[#f3f5f3] p-[3px]"
                  role="group"
                  aria-label={t('publish_mode', 'Modo de publicação')}
                >
                  {(
                    [
                      ['schedule', t('schedule', 'Agendar')],
                      ['now', t('post_now', 'Publicar agora')],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={props.submitMode === mode}
                      onClick={() => props.onSubmitModeChange(mode)}
                      className={clsx(
                        'min-h-[44px] rounded-full px-[14px] py-[5px] text-[12.5px] font-[600] transition-colors',
                        props.submitMode === mode
                          ? 'bg-white text-[#257a3d] shadow'
                          : 'text-[#5c6a60]',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            />
            {props.submitMode === 'schedule' && (
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-[12px]">
                <label className="relative flex flex-col gap-[2px] rounded-[12px] border border-[#d8ded8] bg-white px-[14px] py-[8px] focus-within:border-[#2e9e4f]">
                  <span className="absolute -top-[8px] left-[10px] bg-white px-[4px] text-[11.5px] font-[600] text-[#5c6a60]">
                    {t('modelo_b_date', 'Data')}
                  </span>
                  <input
                    type="date"
                    value={zoned.format('YYYY-MM-DD')}
                    onChange={(event) =>
                      pickDatePart('date', event.target.value)
                    }
                    aria-label={t('modelo_b_date', 'Data')}
                    className="min-h-[44px] w-full min-w-0 bg-transparent text-[16px] sm:text-[15px] font-[600] text-[#17201a] outline-hidden"
                  />
                </label>
                <label className="relative flex flex-col gap-[2px] rounded-[12px] border border-[#d8ded8] bg-white px-[14px] py-[8px] focus-within:border-[#2e9e4f]">
                  <span className="absolute -top-[8px] left-[10px] bg-white px-[4px] text-[11.5px] font-[600] text-[#5c6a60]">
                    {t('modelo_b_time', 'Horário')}
                  </span>
                  <input
                    type="time"
                    value={zoned.format('HH:mm')}
                    onChange={(event) =>
                      pickDatePart('time', event.target.value)
                    }
                    aria-label={t('modelo_b_time', 'Horário')}
                    className="min-h-[44px] w-full min-w-0 bg-transparent text-[16px] sm:text-[15px] font-[600] text-[#17201a] outline-hidden"
                  />
                </label>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-[8px]">
              {props.extras}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-[12px]">
            <div className="grid grid-cols-1 gap-[12px] sm:grid-cols-2">
              <button
                type="button"
                data-testid="composer-primary-action"
                data-composer-submit
                disabled={scheduleDisabled}
                onClick={props.onSchedule}
                className="flex h-[52px] items-center justify-center gap-[8px] rounded-[10px] text-[16px] font-[700] text-white shadow-[0_6px_16px_rgba(46,158,79,.35)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: GREEN }}
                onMouseEnter={(e) => {
                  if (!scheduleDisabled)
                    e.currentTarget.style.backgroundColor = GREEN_DARK;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = GREEN;
                }}
              >
                {CalendarIcon}
                {selectedIntegrations.length === 0
                  ? t('select_a_channel', 'Selecione um canal')
                  : props.submitMode === 'now'
                    ? t('post_now', 'Publicar agora')
                    : t('modelo_b_schedule_post', 'Agendar Post')}
                {props.loading && (
                  <>
                    <span aria-hidden="true">…</span>
                    <span className="sr-only" role="status">
                      {t('loading', 'Carregando')}
                    </span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-composer-submit
                disabled={props.loading || props.locked}
                onClick={props.onDraft}
                className="flex h-[52px] items-center justify-center rounded-[10px] border-[1.5px] border-[#c9d4c9] bg-white text-[15.5px] font-[600] text-[#17201a] transition-colors hover:bg-[#f3f5f3] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t('modelo_b_save_as_draft', 'Salvar como rascunho')}
              </button>
            </div>
            <p className="text-[13.5px] text-[#3d4a40]">
              {t(
                'modelo_b_auto_publish_note',
                'O post será publicado automaticamente nos canais selecionados.',
              )}
            </p>
          </div>
        </section>

        {/* Right preview panel (toggle on mobile, always shown on lg) */}
        <div className="flex flex-col gap-[12px] min-w-0">
          <button
            type="button"
            aria-expanded={showPreview}
            aria-controls="modelo-b-criar-preview"
            onClick={() => setShowPreview((open) => !open)}
            className="min-h-[44px] rounded-[10px] border border-[#d8ded8] bg-white px-[16px] text-[14px] font-[600] text-[#17201a] lg:hidden"
          >
            {showPreview
              ? t('modelo_b_hide_preview', 'Ocultar prévia')
              : t('modelo_b_show_preview', 'Mostrar prévia')}
          </button>
          <section
            id="modelo-b-criar-preview"
            className={`${showPreview ? 'flex' : 'hidden'} items-start justify-center self-start w-full rounded-[16px] border border-[#e3e8e3] px-[12px] py-[20px] sm:px-[20px] sm:py-[28px] lg:flex lg:sticky lg:top-[24px] lg:max-h-[calc(100vh-48px)] lg:overflow-y-auto`}
            style={{ backgroundColor: '#eceeed' }}
            data-tour="create-post-preview"
          >
            <CriarPostPhonePreview
              hashtags={hashtags}
              timezone={props.timezone}
              submitMode={props.submitMode}
            />
          </section>
        </div>
      </div>
      {/* Provider forms/validation stay mounted; their settings portal into
          #social-settings inside the editor slot, previews are replaced by
          the phone preview above. */}
      <div className="hidden" aria-hidden="true">
        {props.providers}
      </div>
    </div>
  );
};
