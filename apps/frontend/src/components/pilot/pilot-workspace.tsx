'use client';
import React, { useCallback, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useModals } from '@postmill-ai/frontend/components/layout/new-modal';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';
import { Windowed } from '@postmill-ai/frontend/components/ui/render-window';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { useMediaDirectory } from '@postmill-ai/react/helpers/use.media.directory';
import {
  modeloB,
  modeloBCard,
} from '@postmill-ai/frontend/components/organicat/modelo-b/theme';
import type { StudioData } from '../production/production.types';
import {
  AbandonForm,
  AttestForm,
  OperationForm,
  PolicyForm,
  ReconcileForm,
  ResumeForm,
} from './pilot.forms';
import { usePilotT } from './pilot-copy';
import {
  applyPilotAck,
  brl,
  type Operation,
  type PilotData,
  type PilotRequest,
  type Run,
  type Spend,
} from './pilot.types';

type Simulation = {
  fingerprint: string;
  revision: number;
  mode: string;
  paused: boolean;
  sourceMode: string;
  candidates: { id: string; revision: number; title: string }[];
  maxCalls: number;
  estimatedPerCallCents: number | null;
  nextAt: string;
  actions: {
    writeScript: boolean;
    export: boolean;
    calendar: boolean;
    publish: boolean;
  };
  destinations: string[];
  excludedCosts?: string[];
};

const card = modeloBCard + ' p-[20px] grid gap-[12px]';
const row = 'flex flex-wrap items-center gap-[8px]';

// Modelo B inline icons (stroke style matching the reference board).
const iconProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;
const LeafMark = () => (
  <span className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-[11px] bg-gradient-to-br from-[#7ac74f] to-[#2e7d40] shrink-0">
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-13.5 15"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M5 19c1.5-5 5-9.5 10-12"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  </span>
);
const SearchIcon = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" {...iconProps}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);
const BellIcon = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" {...iconProps}>
    <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
    <path d="M10 20a2.2 2.2 0 0 0 4 0" />
  </svg>
);
const ChevronIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" {...iconProps}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
const CalendarIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" {...iconProps}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);
const CheckCircleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.5 2.5 4.5-5" />
  </svg>
);
const WandIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" {...iconProps}>
    <path d="m5 19 9.5-9.5M15 4l.6 1.8L17.5 6.5l-1.9.7L15 9l-.6-1.8-1.9-.7 1.9-.7L15 4ZM20 10l.4 1.2 1.3.5-1.3.5L20 13.5l-.4-1.3-1.3-.5 1.3-.5L20 10ZM9 3l.4 1.2 1.3.5-1.3.5L9 6.5 8.6 5.2 7.3 4.7l1.3-.5L9 3Z" />
  </svg>
);
const SparklesIcon = () => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M11 3l1.4 4.6L17 9l-4.6 1.4L11 15l-1.4-4.6L5 9l4.6-1.4L11 3ZM19 13l.8 2.7L22.5 16.5l-2.7.8L19 20l-.8-2.7-2.7-.8 2.7-.8L19 13ZM5.5 15l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.3Z" />
  </svg>
);
const BulbIcon = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    {...iconProps}
    className="shrink-0 text-[#2e7d40]"
  >
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.7.5-1 1.2-1.1 2.1h-4.8c-.1-.9-.4-1.6-1.1-2.1A6 6 0 0 1 12 3Z" />
  </svg>
);
const SproutIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    {...iconProps}
    className="text-[#3d9a50]"
  >
    <path d="M12 21v-8M12 13c0-3.5-2.5-6-7-6 0 4.5 2.5 7 7 6ZM12 11c0-3.5 2.5-6 7-6 0 4.5-2.5 7-7 6Z" />
  </svg>
);
const channelIconSrc = (provider: string) =>
  provider === 'youtube'
    ? '/icons/platforms/youtube.svg'
    : '/icons/platforms/' + provider + '.png';

export function PilotWorkspace() {
  const tr = usePilotT(),
    fetch = useFetch(),
    permissions = usePermissions(),
    modals = useModals(),
    user = useUser(),
    directory = useMediaDirectory();
  const { id } = useParams<{ id: string }>();
  const base = '/pilot/brands/' + id;
  const [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const [simulations, setSimulations] = useState<Record<string, Simulation>>(
    {},
  );
  const [acks, setAcks] = useState<Record<string, boolean>>({});
  // Modelo B 'Tema' select: which routine's week is on the board.
  const [themeId, setThemeId] = useState('');
  const canRead =
    permissions.isResolved &&
    permissions.hasPermission('brands', 'read') &&
    permissions.hasPermission('media', 'read');
  const canEdit = permissions.hasPermission('brands', 'update');
  const load = useCallback(
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw Error('pilot');
      return response.json();
    },
    [fetch],
  );
  const { data, error, isLoading, mutate } = useSWR<PilotData>(
    canRead ? base : null,
    load,
    {
      revalidateOnFocus: false,
      // L1: poll only while a run is actually in flight.
      refreshInterval: (latest) =>
        latest?.operations.some((op) =>
          op.runs.some((run) =>
            ['QUEUED', 'RUNNING', 'WAIT_EXPORT'].includes(run.status),
          ),
        )
          ? 15000
          : 0,
    },
  );
  const { data: studio, error: studioError } = useSWR<StudioData>(
    canRead ? '/production/brands/' + id : null,
    load,
    { revalidateOnFocus: false },
  );

  const windowLabels = {
    showing: (shown: number, total: number) =>
      tr('pl_showing') + ' ' + shown + ' ' + tr('pl_of') + ' ' + total,
    more: tr('pl_show_more'),
    less: tr('pl_show_less'),
  };
  const run: PilotRequest = async (path, method = 'POST', body, opts) => {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(base + path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw Error(
          typeof payload.message === 'string' && payload.message.length < 500
            ? payload.message
            : tr('pl_error'),
        );
      // Simulação não muda estado: não refaz o agregado inteiro (M2).
      if (opts?.refetch !== false) await mutate();
      return payload;
    } catch (e) {
      setNotice((e as Error).message || tr('pl_error'));
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const act = (path: string, body?: unknown) =>
    run(path, 'POST', body)
      .then((payload) => {
        // M4: already-queued pieces are reported, not presented as new work.
        if (payload?.notice) setNotice(payload.notice);
        return payload;
      })
      .catch(() => undefined);

  if (!permissions.isResolved || isLoading) return <LoadingRows />;
  if (!canRead) return <p role="alert">{tr('pl_denied')}</p>;
  if (error || !data)
    return (
      <div role="alert">
        <p>{tr('pl_error')}</p>
        <Button onClick={() => mutate()}>{tr('pl_refresh')}</Button>
      </div>
    );

  const modeLabel = (mode: string) =>
    tr(
      mode === 'MANUAL'
        ? 'pl_manual'
        : mode === 'COPILOT'
          ? 'pl_copilot'
          : 'pl_auto',
    );
  const stageLabel = (stage: string) =>
    tr(
      stage === 'PREPARE'
        ? 'pl_prepare'
        : stage === 'QUALITY' || stage === 'REVIEW'
          ? 'pl_review'
          : stage === 'EXPORT'
            ? 'pl_export_stage'
            : stage === 'WAIT_EXPORT'
              ? 'pl_wait'
              : stage === 'SCHEDULE'
                ? 'pl_schedule'
                : 'pl_done',
    );
  const statusLabel = (status: string) =>
    tr(
      status === 'QUEUED'
        ? 'pl_queued'
        : status === 'RUNNING'
          ? 'pl_running'
          : status === 'REVIEW'
            ? 'pl_review'
            : status === 'BLOCKED'
              ? 'pl_blocked'
              : status === 'UNCERTAIN'
                ? 'pl_uncertain'
                : status === 'PAUSED'
                  ? 'pl_paused'
                  : status === 'WAIT_EXPORT'
                    ? 'pl_wait'
                    : status === 'ABANDONED'
                      ? 'pl_abandoned'
                      : 'pl_done',
    );
  const domainLabel = (domain: string) =>
    tr(
      domain === 'TECHNICAL'
        ? 'pl_technical'
        : domain === 'VISUAL'
          ? 'pl_visual_check'
          : domain === 'EDITORIAL'
            ? 'pl_editorial'
            : 'pl_commercial',
    );
  const scopeLabel = (scope: string) =>
    scope === 'ORG'
      ? tr('pl_org')
      : scope.startsWith('BRAND:')
        ? tr('pl_brand')
        : scope.startsWith('CAMPAIGN:')
          ? tr('pl_campaign') + ' ' + scope.slice(9)
          : tr('pl_destination') +
            ' ' +
            (data.channels.find((c) => c.id === scope.slice(12))?.name ||
              scope.slice(12));

  const policyForm = (scope: string) =>
    modals.openModal({
      title: tr('pl_policies') + ' · ' + scopeLabel(scope),
      children: (close) => (
        <PolicyForm
          policy={data.policies.find((p) => p.scopeKey === scope)}
          scope={scope}
          run={run}
          close={close}
        />
      ),
    });
  const operationForm = (operation?: Operation) =>
    modals.openModal({
      title: operation ? tr('pl_edit') : tr('pl_new'),
      size: 'xl',
      children: (close) => (
        <OperationForm
          operation={operation}
          projects={studio?.projects || []}
          recipes={studio?.recipes || []}
          assets={studio?.assets || []}
          channels={data.channels}
          run={run}
          close={close}
        />
      ),
    });
  const simulate = async (operation: Operation) => {
    const simulation = await run(
      '/operations/' + operation.id + '/simulate',
      'POST',
      undefined,
      { refetch: false },
    ).catch(() => null);
    if (simulation)
      setSimulations((current) => ({ ...current, [operation.id]: simulation }));
  };
  const spendRow = (spend: Spend, execution?: Run) => {
    // H1: never offer reconcile for a paid call still in flight.
    const inFlight =
      spend.status === 'SENT' &&
      !spend.result &&
      (!execution || execution.status === 'RUNNING');
    return (
      <li key={spend.id} className={row}>
        <span>
          {new Date(spend.createdAt).toLocaleString('pt-BR')} · {spend.status} ·{' '}
          {tr('pl_reserved')}: {brl(spend.reservedCents)}
          {spend.actualCents !== null && (
            <>
              {' '}
              · {tr('pl_confirmed')}: {brl(spend.actualCents)}
            </>
          )}
          {spend.receipt && <> · {spend.receipt}</>}
        </span>
        {inFlight && <span>{tr('pl_in_flight')}</span>}
        {data.canManage &&
          !inFlight &&
          ['SENT', 'UNKNOWN', 'RESERVED'].includes(spend.status) && (
            <Button
              secondary
              disabled={busy}
              onClick={() =>
                modals.openModal({
                  title: tr('pl_reconcile'),
                  children: (close) => (
                    <ReconcileForm spend={spend} run={run} close={close} />
                  ),
                })
              }
            >
              {tr('pl_reconcile')}
            </Button>
          )}
      </li>
    );
  };
  const runRow = (operation: Operation, execution: Run) => (
    <li key={execution.id} className={card}>
      <div className={row}>
        <strong>{stageLabel(execution.stage)}</strong>
        <span>{statusLabel(execution.status)}</span>
        <span>{new Date(execution.scheduledAt).toLocaleString('pt-BR')}</span>
        <span>{execution.origin}</span>
        {execution.postIds.length > 0 && (
          <span>
            {tr('pl_schedule')}: {execution.postIds.length}
          </span>
        )}
      </div>
      {!!execution.quality?.checks?.length && (
        <ul className="grid gap-[4px]">
          {execution.quality.checks.map((check) => (
            <li key={check.domain}>
              {domainLabel(check.domain)}:{' '}
              {check.status === 'PASS'
                ? tr('pl_pass')
                : check.status === 'BLOCK'
                  ? tr('pl_blocked')
                  : tr('pl_review')}{' '}
              — {check.reason}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className={row}>
          {['QUEUED', 'WAIT_EXPORT'].includes(execution.status) && (
            <Button
              secondary
              disabled={busy}
              onClick={() => act('/runs/' + execution.id + '/advance')}
            >
              {tr('pl_advance')}
            </Button>
          )}
          {['REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(execution.status) &&
            execution.fingerprint && (
              <Button
                secondary
                disabled={busy}
                onClick={() =>
                  modals.openModal({
                    title: tr('pl_approve'),
                    children: (close) => (
                      <AttestForm
                        execution={execution}
                        run={run}
                        close={close}
                      />
                    ),
                  })
                }
              >
                {tr('pl_approve')}
              </Button>
            )}
          {['QUEUED', 'WAIT_EXPORT', 'RUNNING', 'REVIEW', 'BLOCKED'].includes(
            execution.status,
          ) && (
            <Button
              secondary
              disabled={busy}
              onClick={() => act('/runs/' + execution.id + '/pause')}
            >
              {tr('pl_pause')}
            </Button>
          )}
          {['PAUSED', 'REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(
            execution.status,
          ) &&
            !execution.postIds.length && (
              <Button
                secondary
                disabled={busy}
                onClick={() =>
                  modals.openModal({
                    title: tr('pl_resume'),
                    children: (close) => (
                      <ResumeForm
                        execution={execution}
                        run={run}
                        close={close}
                      />
                    ),
                  })
                }
              >
                {tr('pl_resume')}
              </Button>
            )}
          {['UNCERTAIN', 'BLOCKED'].includes(execution.status) && (
            <Button
              secondary
              disabled={busy}
              onClick={() =>
                modals.openModal({
                  title: tr('pl_abandon'),
                  children: (close) => (
                    <AbandonForm
                      execution={execution}
                      run={run}
                      close={close}
                    />
                  ),
                })
              }
            >
              {tr('pl_abandon')}
            </Button>
          )}
        </div>
      )}
      {!!execution.spends.length && (
        <Windowed items={execution.spends} pageSize={10} labels={windowLabels}>
          {(visible) => (
            <ul className="grid gap-[4px]">
              {visible.map((spend) => spendRow(spend, execution))}
            </ul>
          )}
        </Windowed>
      )}
      {Object.entries(execution.learning || {}).map(([window, trial]) => (
        <div key={window} className="grid gap-[4px]">
          <span>
            {tr('pl_learning')} · {trial.hours}h · {trial.metric} ·{' '}
            {trial.status === 'COMPARABLE'
              ? tr('pl_comparable')
              : tr('pl_insufficient')}
          </span>
          {trial.results.map((result) => (
            <span key={result.postId}>
              {tr('pl_sample')}: {result.sampleSize} ·{' '}
              {result.value === null ? tr('pl_unknown') : result.value}
              {result.ratio !== null && <> · ×{result.ratio.toFixed(2)}</>}
            </span>
          ))}
          {trial.hypothesis && (
            <span>
              {tr('pl_hypothesis')}: {trial.hypothesis}
            </span>
          )}
          {canEdit &&
            trial.status === 'COMPARABLE' &&
            trial.proposedHour !== null && (
              <div className={row}>
                {!trial.applied && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() =>
                      act('/runs/' + execution.id + '/learning', {
                        window,
                        revert: false,
                      })
                    }
                  >
                    {tr('pl_apply')}
                  </Button>
                )}
                {trial.applied && !trial.reverted && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() =>
                      act('/runs/' + execution.id + '/learning', {
                        window,
                        revert: true,
                      })
                    }
                  >
                    {tr('pl_revert')}
                  </Button>
                )}
                <span>{tr('pl_learning_apply_hint')}</span>
              </div>
            )}
        </div>
      ))}
    </li>
  );

  const scopes = [
    ...new Set([
      ...(data.policies.some((p) => p.scopeKey === 'ORG') ? ['ORG'] : []),
      'BRAND:' + id,
      ...data.policies.map((p) => p.scopeKey),
      ...data.channels.map((c) => 'DESTINATION:' + c.id),
    ]),
  ];

  // ---- Modelo B board derivations (existing data only, no new API) ----
  const userName =
    [user?.profile?.name, user?.profile?.lastName].filter(Boolean).join(' ') ||
    user?.email ||
    'Organicat';
  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  const selectedOperation =
    data.operations.find((operation) => operation.id === themeId) ||
    data.operations.find((operation) => operation.enabled) ||
    data.operations[0];
  // The board shows the most recent week of executions, oldest first.
  const weekRuns = selectedOperation
    ? [...selectedOperation.runs]
        .sort(
          (a, b) =>
            new Date(b.scheduledAt).getTime() -
            new Date(a.scheduledAt).getTime(),
        )
        .slice(0, 7)
        .sort(
          (a, b) =>
            new Date(a.scheduledAt).getTime() -
            new Date(b.scheduledAt).getTime(),
        )
    : [];
  const reviewCount = weekRuns.filter((execution) =>
    ['REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(execution.status),
  ).length;
  const lastGenerationAt = data.operations
    .flatMap((operation) => operation.events.map((event) => event.createdAt))
    .sort()
    .at(-1);
  const lastGenerationLabel = (() => {
    if (!lastGenerationAt) return tr('pl_never_generated');
    const when = new Date(lastGenerationAt);
    const time = when.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const day = new Date(when.toDateString()).getTime();
    const today = new Date(new Date().toDateString()).getTime();
    if (day === today) return tr('pl_today') + ', ' + time;
    if (today - day === 86400000) return tr('pl_yesterday') + ', ' + time;
    return (
      when.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) +
      ', ' +
      time
    );
  })();
  const weekRangeLabel = (() => {
    if (!weekRuns.length) return '';
    const zone = selectedOperation?.data.timezone;
    const first = new Date(weekRuns[0].scheduledAt);
    const last = new Date(weekRuns[weekRuns.length - 1].scheduledAt);
    const dayMonth = (date: Date) =>
      date.toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'long',
        timeZone: zone,
      });
    return weekRuns.length === 1
      ? dayMonth(first)
      : first.toLocaleDateString('pt-BR', { day: 'numeric', timeZone: zone }) +
          ' a ' +
          dayMonth(last) +
          ' de ' +
          last.toLocaleDateString('pt-BR', { year: 'numeric', timeZone: zone });
  })();
  const canGenerateWeek =
    canEdit &&
    (!selectedOperation ||
      (selectedOperation.enabled &&
        !selectedOperation.invalid &&
        (selectedOperation.data.triggers.includes('MANUAL') ||
          selectedOperation.data.triggers.includes('VISUAL'))));
  const generateWeek = () => {
    if (!selectedOperation) return operationForm();
    act('/operations/' + selectedOperation.id + '/queue', {
      origin: selectedOperation.data.triggers.includes('MANUAL')
        ? 'MANUAL'
        : 'VISUAL',
      projectIds: [],
    });
  };
  const projectFor = (execution: Run) =>
    studio?.projects.find((project) => project.id === execution.projectId);
  const thumbnailFor = (execution: Run) => {
    const project = projectFor(execution);
    const visualIds = new Set(
      (project?.data.scenes || [])
        .map((scene) => scene.visualId)
        .filter(Boolean),
    );
    const asset = (studio?.assets || []).find(
      (candidate) =>
        candidate.file?.kind === 'image' &&
        (visualIds.has(candidate.id) ||
          visualIds.has(candidate.fileId) ||
          selectedOperation?.data.assetIds.includes(candidate.id)),
    );
    return asset?.file ? directory.set(asset.file.path) : null;
  };
  const destinationChannels = (selectedOperation?.data.destinations || [])
    .map((destination) =>
      data.channels.find((channel) => channel.id === destination.integrationId),
    )
    .filter(Boolean);
  const cardDateLabel = (execution: Run) => {
    const when = new Date(execution.scheduledAt);
    const zone = selectedOperation?.data.timezone;
    const weekday = when
      .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: zone })
      .replace('.', '');
    return (
      weekday.charAt(0).toUpperCase() +
      weekday.slice(1) +
      ' \u2022 ' +
      when.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        timeZone: zone,
      }) +
      ' \u2022 ' +
      when.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: zone,
      })
    );
  };
  const navItems = [
    { label: tr('pl_nav_overview'), href: '/dashboard' },
    { label: tr('pl_nav_calendar'), href: '/posts' },
  ];
  const navItemsAfter = [
    { label: tr('pl_nav_content'), href: '/brands/' + id + '/production' },
    { label: tr('pl_nav_analytics'), href: '/analytics' },
    { label: tr('pl_nav_settings'), href: '/settings' },
  ];

  return (
    <div
      className="rounded-[16px] p-[20px] mobile:p-[12px] text-[#17201a]"
      style={{ backgroundColor: modeloB.bg }}
    >
      {/* Modelo B top navigation */}
      <header
        className={
          modeloBCard +
          ' flex items-center gap-[24px] px-[24px] py-[14px] mobile:px-[16px]'
        }
      >
        <Link
          href="/dashboard"
          className="flex items-center gap-[10px] shrink-0"
        >
          <LeafMark />
          <span className="text-[27px] font-[800] tracking-[-0.02em] text-[#0b5d2a]">
            Organicat
          </span>
        </Link>
        <nav
          aria-label={tr('pl_title')}
          className="flex items-center gap-[4px] flex-1 justify-center mobile:hidden"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="px-[14px] py-[8px] rounded-full text-[15px] text-[#3d4741] hover:bg-[#eef1ee] whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
          <span
            aria-current="page"
            className="px-[16px] py-[8px] rounded-full text-[15px] font-[600] bg-[#3d9a50] text-white whitespace-nowrap"
          >
            {tr('pl_title')}
          </span>
          {navItemsAfter.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="px-[14px] py-[8px] rounded-full text-[15px] text-[#3d4741] hover:bg-[#eef1ee] whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-[18px] ms-auto shrink-0">
          <Link
            href="/posts"
            aria-label={tr('pl_search')}
            className="text-[#3d4741] hover:text-[#17201a] mobile:hidden"
          >
            <SearchIcon />
          </Link>
          <Link
            href="/notifications"
            aria-label={tr('pl_notifications')}
            className="text-[#3d4741] hover:text-[#17201a]"
          >
            <BellIcon />
          </Link>
          <Link
            href="/profile"
            aria-label={tr('pl_profile')}
            className="flex items-center gap-[9px]"
          >
            <span className="inline-flex items-center justify-center w-[38px] h-[38px] rounded-full bg-[#2e7d40] text-white text-[14px] font-[700]">
              {initials}
            </span>
            <span className="text-[15px] font-[600] mobile:hidden">
              {userName}
            </span>
            <span className="text-[#5c6a60] mobile:hidden">
              <ChevronIcon />
            </span>
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-[24px] mt-[24px] items-start mobile:grid-cols-1">
        {/* Connected channels rail */}
        <aside className={modeloBCard + ' p-[24px] mobile:p-[16px]'}>
          <h2 className="text-[20px] font-[700] tracking-[-0.01em]">
            {tr('pl_channels')}
          </h2>
          {!data.channels.length && (
            <p className="text-[14px] text-[#5c6a60] mt-[16px]">
              {tr('pl_no_channels')}
            </p>
          )}
          <ul>
            {data.channels.map((channel) => (
              <li
                key={channel.id}
                className="flex items-center gap-[14px] py-[16px] border-b border-[#e3e8e3] last:border-b-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={channelIconSrc(channel.provider)}
                  alt=""
                  width={40}
                  height={40}
                  className="w-[40px] h-[40px] rounded-[10px] object-cover shrink-0"
                  onError={(event) => {
                    event.currentTarget.style.visibility = 'hidden';
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-[15px] font-[600] truncate">
                    {channel.name}
                  </span>
                  <span
                    className={
                      'block text-[13px] ' +
                      (channel.disabled ? 'text-[#8a978d]' : 'text-[#2e7d40]')
                    }
                  >
                    {channel.disabled
                      ? tr('pl_channel_disabled')
                      : tr('pl_connected')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex gap-[12px] bg-[#e6f3e8] rounded-[12px] p-[16px] mt-[8px]">
            <BulbIcon />
            <p className="text-[14px] leading-[1.45]">{tr('pl_pilot_info')}</p>
          </div>
          <p className="bg-[#eef1ee] rounded-[10px] px-[16px] py-[12px] text-[14px] text-[#5c6a60] mt-[16px]">
            {tr('pl_last_generation')}: {lastGenerationLabel}
          </p>
        </aside>

        {/* Week board */}
        <main className="min-w-0">
          <div className="flex flex-wrap items-start gap-[16px]">
            <div className="flex-1 min-w-[260px]">
              <h1 className="text-[40px] leading-[1.1] font-[800] tracking-[-0.02em] mobile:text-[30px]">
                {tr('pl_title')}
              </h1>
              <p className="text-[15px] text-[#3d4741] mt-[6px]">
                {weekRuns.length
                  ? (selectedOperation?.data.sourceMode === 'POOL'
                      ? tr('pl_week_planned')
                      : tr('pl_week_generated')) +
                    ' \u2022 ' +
                    weekRangeLabel +
                    ' \u2022 ' +
                    (reviewCount || weekRuns.length) +
                    ' ' +
                    ((reviewCount || weekRuns.length) === 1
                      ? tr('pl_week_one_ready')
                      : tr('pl_week_ready'))
                  : tr('pl_intro')}
              </p>
            </div>
            <div className="flex items-center gap-[12px] pt-[6px]">
              <label htmlFor="pilot-theme" className="text-[15px] font-[500]">
                {tr('pl_theme')}
              </label>
              <span className="relative inline-flex">
                <select
                  id="pilot-theme"
                  value={selectedOperation?.id || ''}
                  disabled={!data.operations.length}
                  onChange={(event) => setThemeId(event.target.value)}
                  className="h-[44px] min-w-[180px] rounded-[10px] border border-[#cfd6cc] bg-white ps-[14px] pe-[54px] text-[15px] appearance-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {!data.operations.length && (
                    <option value="">{tr('pl_theme_none')}</option>
                  )}
                  {data.operations.map((operation) => (
                    <option key={operation.id} value={operation.id}>
                      {operation.data.name}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute end-[30px] top-1/2 -translate-y-1/2">
                  <SproutIcon />
                </span>
                <span className="pointer-events-none absolute end-[10px] top-1/2 -translate-y-1/2 text-[#5c6a60]">
                  <ChevronIcon />
                </span>
              </span>
              <button
                type="button"
                disabled={busy || !canGenerateWeek}
                title={canGenerateWeek ? undefined : tr('pl_generate_hint')}
                onClick={generateWeek}
                className="inline-flex items-center justify-center gap-[8px] h-[44px] px-[20px] rounded-[10px] bg-[#3d9a50] hover:bg-[#2e7d40] text-white text-[15px] font-[600] shadow-[0_1px_2px_rgba(11,93,42,0.25)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <SparklesIcon />
                {tr('pl_generate_week')}
              </button>
            </div>
          </div>

          {!!notice && (
            <p className="text-[#b3261e] text-[14px] mt-[12px]" role="alert">
              {notice}
            </p>
          )}
          {!data.engineEnabled && (
            <p className="text-[#b3261e] text-[14px] mt-[12px]" role="alert">
              {tr('pl_engine_off')}
            </p>
          )}
          {studioError && (
            <p className="text-[#b3261e] text-[14px] mt-[12px]" role="alert">
              {tr('pl_studio_error')}
            </p>
          )}
          <p className="text-[13px] text-[#5c6a60] mt-[8px]">
            {tr('pl_readonly')}{' '}
            <Link
              className="underline text-[#2e7d40]"
              href={'/brands/' + id + '/production'}
            >
              {tr('pl_studio')}
            </Link>{' '}
            ·{' '}
            <button
              type="button"
              className="underline text-[#2e7d40]"
              disabled={busy}
              onClick={() => mutate()}
            >
              {tr('pl_refresh')}
            </button>
          </p>

          {!weekRuns.length ? (
            <div
              className={
                modeloBCard +
                ' mt-[20px] p-[32px] grid justify-items-center gap-[12px] text-center'
              }
            >
              <LeafMark />
              <p className="text-[15px] text-[#3d4741] max-w-[460px]">
                {tr('pl_week_empty')}
              </p>
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    selectedOperation
                      ? operationForm(selectedOperation)
                      : operationForm()
                  }
                  className="inline-flex items-center justify-center gap-[8px] h-[44px] px-[20px] rounded-[10px] bg-[#3d9a50] hover:bg-[#2e7d40] text-white text-[15px] font-[600] disabled:opacity-50"
                >
                  <SparklesIcon />
                  {selectedOperation ? tr('pl_adjust') : tr('pl_new')}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-[20px] mt-[20px] max-[1400px]:grid-cols-2 mobile:grid-cols-1">
              {weekRuns.map((execution) => {
                const project = projectFor(execution);
                const thumbnail = thumbnailFor(execution);
                const approvable =
                  canEdit &&
                  ['REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(
                    execution.status,
                  ) &&
                  !!execution.fingerprint;
                const approved = execution.postIds.length > 0;
                return (
                  <article
                    key={execution.id}
                    className={modeloBCard + ' p-[16px] flex flex-col'}
                  >
                    <p className="flex items-center gap-[7px] text-[14px] font-[600]">
                      <CalendarIcon />
                      {cardDateLabel(execution)}
                    </p>
                    {thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbnail}
                        alt=""
                        className="w-full aspect-[16/9] object-cover rounded-[10px] mt-[12px]"
                      />
                    ) : (
                      <div className="w-full aspect-[16/9] rounded-[10px] mt-[12px] bg-gradient-to-br from-[#e6f3e8] to-[#cfe6d2] flex items-center justify-center">
                        <LeafMark />
                      </div>
                    )}
                    {!!destinationChannels.length && (
                      <p className="flex items-center gap-[8px] mt-[12px]">
                        {destinationChannels.map(
                          (channel) =>
                            channel && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={channel.id}
                                src={channelIconSrc(channel.provider)}
                                alt={channel.provider}
                                title={channel.name}
                                width={20}
                                height={20}
                                className="w-[20px] h-[20px] rounded-[5px] object-cover grayscale"
                                onError={(event) => {
                                  event.currentTarget.style.visibility =
                                    'hidden';
                                }}
                              />
                            ),
                        )}
                      </p>
                    )}
                    <h3 className="text-[17px] font-[700] leading-[1.3] mt-[10px] line-clamp-2">
                      {project?.data.title || selectedOperation?.data.name}
                    </h3>
                    <p className="text-[13px] leading-[1.45] text-[#3d4741] mt-[6px] line-clamp-3">
                      {project?.data.caption ||
                        project?.data.hook ||
                        project?.data.goal ||
                        tr('pl_no_caption')}
                    </p>
                    <p className="text-[12px] text-[#5c6a60] mt-[8px]">
                      {stageLabel(execution.stage)} ·{' '}
                      {statusLabel(execution.status)}
                    </p>
                    <div className="grid grid-cols-2 gap-[12px] mt-auto pt-[16px]">
                      <button
                        type="button"
                        disabled={busy || !approvable}
                        onClick={() =>
                          modals.openModal({
                            title: tr('pl_approve'),
                            children: (close) => (
                              <AttestForm
                                execution={execution}
                                run={run}
                                close={close}
                              />
                            ),
                          })
                        }
                        className="inline-flex items-center justify-center gap-[6px] h-[40px] px-[12px] rounded-[10px] border border-[#3d9a50] text-[#2e7d40] bg-white hover:bg-[#e6f3e8] text-[14px] font-[600] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <CheckCircleIcon />
                        {approved ? tr('pl_approved') : tr('pl_approve_short')}
                      </button>
                      <button
                        type="button"
                        disabled={
                          busy || !canEdit || !!selectedOperation?.invalid
                        }
                        onClick={() =>
                          selectedOperation && operationForm(selectedOperation)
                        }
                        className="inline-flex items-center justify-center gap-[6px] h-[40px] px-[12px] rounded-[10px] border border-[#cfd6cc] text-[#17201a] bg-white hover:bg-[#eef1ee] text-[14px] font-[500] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <WandIcon />
                        {tr('pl_adjust')}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Existing management surface, recomposed below the board */}
          <div className="grid gap-[20px] mt-[32px]">
            <h2 className="text-[20px] font-[700]">{tr('pl_manage')}</h2>
            <section className={card} aria-label={tr('pl_policies')}>
              <h2 className="text-[20px]">{tr('pl_policies')}</h2>
              <p>{tr('pl_mode_hint')}</p>
              {data.organizationPolicy && (
                <p>
                  {tr('pl_org')}: {modeLabel(data.organizationPolicy.mode)}
                  {data.organizationPolicy.paused
                    ? ' · ' + tr('pl_paused')
                    : ''}{' '}
                  · {tr('pl_daily_cap')}:{' '}
                  {data.organizationPolicy.dailyCents === null
                    ? tr('pl_unknown')
                    : brl(data.organizationPolicy.dailyCents)}{' '}
                  · {tr('pl_monthly_cap')}:{' '}
                  {data.organizationPolicy.monthlyCents === null
                    ? tr('pl_unknown')
                    : brl(data.organizationPolicy.monthlyCents)}
                </p>
              )}
              <Windowed items={scopes} labels={windowLabels}>
                {(visibleScopes) => (
                  <ul className="grid gap-[8px]">
                    {visibleScopes.map((scope) => {
                      const policy = data.policies.find(
                        (p) => p.scopeKey === scope,
                      );
                      return (
                        <li key={scope} className={row}>
                          <strong>{scopeLabel(scope)}</strong>
                          <span>
                            {policy
                              ? modeLabel(policy.data.mode) +
                                (policy.data.paused
                                  ? ' · ' + tr('pl_paused')
                                  : '')
                              : tr('pl_none')}
                          </span>
                          {policy && (
                            <span>
                              {tr('pl_daily_cap')}:{' '}
                              {policy.data.dailyCents === null
                                ? '—'
                                : brl(policy.data.dailyCents)}{' '}
                              · {tr('pl_monthly_cap')}:{' '}
                              {policy.data.monthlyCents === null
                                ? '—'
                                : brl(policy.data.monthlyCents)}
                            </span>
                          )}
                          {canEdit && (
                            <Button
                              secondary
                              disabled={busy}
                              onClick={() => policyForm(scope)}
                            >
                              {tr('pl_edit')}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Windowed>
            </section>

            <section
              className="grid gap-[12px]"
              aria-label={tr('pl_operations')}
            >
              <div className={row}>
                <h2 className="text-[20px]">{tr('pl_operations')}</h2>
                {canEdit && (
                  <Button disabled={busy} onClick={() => operationForm()}>
                    {tr('pl_new')}
                  </Button>
                )}
              </div>
              {!data.operations.length && <p>{tr('pl_empty')}</p>}
              <Windowed
                items={data.operations}
                pageSize={10}
                labels={windowLabels}
              >
                {(visibleOperations) =>
                  visibleOperations.map((operation) => {
                    // L1: a simulation/ack from before an edit (revision bump) is
                    // stale and must not be shown or used to activate.
                    const rawSimulation = simulations[operation.id];
                    const simulation =
                      rawSimulation &&
                      rawSimulation.revision === operation.revision
                        ? rawSimulation
                        : undefined;
                    const ackKey =
                      operation.id +
                      ':' +
                      operation.revision +
                      ':' +
                      (simulation?.fingerprint || '');
                    return (
                      <article key={operation.id} className={card}>
                        <div className={row}>
                          <strong>{operation.data.name}</strong>
                          <span>{modeLabel(operation.data.mode)}</span>
                          <span>
                            {operation.enabled
                              ? tr('pl_running')
                              : tr('pl_paused')}
                          </span>
                          <span>{operation.data.triggers.join(' · ')}</span>
                          {operation.nextAt && (
                            <span>
                              {tr('pl_next')}:{' '}
                              {new Date(operation.nextAt).toLocaleString(
                                'pt-BR',
                              )}
                            </span>
                          )}
                          {operation.activeTest && (
                            <span>
                              {tr('pl_learning')}: {operation.activeTest}
                            </span>
                          )}
                        </div>
                        {canEdit && !operation.invalid && (
                          <div className={row}>
                            <Button
                              secondary
                              disabled={busy}
                              onClick={() => operationForm(operation)}
                            >
                              {tr('pl_edit')}
                            </Button>
                            <Button
                              secondary
                              disabled={busy}
                              onClick={() => simulate(operation)}
                            >
                              {tr('pl_simulate')}
                            </Button>
                            {operation.enabled ? (
                              <Button
                                secondary
                                disabled={busy}
                                onClick={() =>
                                  act(
                                    '/operations/' + operation.id + '/enable',
                                    {
                                      enabled: false,
                                      revision: operation.revision,
                                      fingerprint: '',
                                      reviewed: true,
                                    },
                                  )
                                }
                              >
                                {tr('pl_pause')}
                              </Button>
                            ) : (
                              simulation && (
                                <>
                                  <Checkbox
                                    disableForm
                                    name={'ack-' + operation.id}
                                    label={tr('pl_activation_ack')}
                                    checked={!!acks[ackKey]}
                                    onChange={(e) =>
                                      setAcks((current) =>
                                        applyPilotAck(current, ackKey, e),
                                      )
                                    }
                                  />
                                  <Button
                                    disabled={
                                      busy ||
                                      !acks[ackKey] ||
                                      !data.engineEnabled
                                    }
                                    onClick={() =>
                                      act(
                                        '/operations/' +
                                          operation.id +
                                          '/enable',
                                        {
                                          enabled: true,
                                          revision: operation.revision,
                                          fingerprint: simulation.fingerprint,
                                          reviewed: true,
                                        },
                                      )
                                    }
                                  >
                                    {tr('pl_activate')}
                                  </Button>
                                </>
                              )
                            )}
                            {operation.enabled &&
                              operation.data.triggers.includes('MANUAL') && (
                                <Button
                                  secondary
                                  disabled={busy}
                                  onClick={() =>
                                    act(
                                      '/operations/' + operation.id + '/queue',
                                      {
                                        origin: 'MANUAL',
                                        projectIds: [],
                                      },
                                    )
                                  }
                                >
                                  {tr('pl_queue')}
                                </Button>
                              )}
                            {operation.enabled &&
                              operation.data.triggers.includes('VISUAL') && (
                                <Button
                                  secondary
                                  disabled={busy}
                                  onClick={() =>
                                    act(
                                      '/operations/' + operation.id + '/queue',
                                      {
                                        origin: 'VISUAL',
                                        projectIds: [],
                                      },
                                    )
                                  }
                                >
                                  {tr('pl_fire')}
                                </Button>
                              )}
                          </div>
                        )}
                        {simulation && (
                          <div
                            className={card}
                            aria-label={tr('pl_simulation')}
                          >
                            <strong>{tr('pl_simulation')}</strong>
                            <span>
                              {tr('pl_effective')}: {modeLabel(simulation.mode)}
                              {simulation.paused
                                ? ' · ' + tr('pl_paused')
                                : ''}{' '}
                              · {simulation.sourceMode}
                            </span>
                            <span>
                              {tr('pl_sample')}:{' '}
                              {simulation.candidates
                                .map((c) => c.title)
                                .join(', ') || tr('pl_none')}
                            </span>
                            <span>
                              {tr('pl_calls')}: {simulation.maxCalls} ·{' '}
                              {tr('pl_cost')}:{' '}
                              {simulation.estimatedPerCallCents === null
                                ? tr('pl_unknown')
                                : brl(simulation.estimatedPerCallCents)}
                            </span>
                            <span>
                              {tr('pl_next')}:{' '}
                              {new Date(simulation.nextAt).toLocaleString(
                                'pt-BR',
                              )}{' '}
                              · {tr('pl_destination')}:{' '}
                              {simulation.destinations.length} ·{' '}
                              {tr('pl_no_change')}
                            </span>
                            {!!simulation.excludedCosts?.length && (
                              <span>
                                {tr('pl_excluded_costs')}:{' '}
                                {simulation.excludedCosts.join(' · ')}
                              </span>
                            )}
                          </div>
                        )}
                        <h3>{tr('pl_runs')}</h3>
                        {!operation.runs.length && <p>{tr('pl_empty')}</p>}
                        <Windowed
                          items={operation.runs}
                          pageSize={10}
                          labels={windowLabels}
                        >
                          {(visible) => (
                            <ul className="grid gap-[8px]">
                              {visible.map((execution) =>
                                runRow(operation, execution),
                              )}
                            </ul>
                          )}
                        </Windowed>
                        <details>
                          <summary className="cursor-pointer">
                            {tr('pl_history')}
                          </summary>
                          <Windowed
                            items={operation.events}
                            pageSize={20}
                            labels={windowLabels}
                          >
                            {(visible) => (
                              <ul className="grid gap-[4px] mt-[8px]">
                                {visible.map((event) => (
                                  <li key={event.id}>
                                    {new Date(event.createdAt).toLocaleString(
                                      'pt-BR',
                                    )}{' '}
                                    · {event.code}
                                    {event.detail?.reason
                                      ? ' — ' + event.detail.reason
                                      : ''}
                                    {event.detail?.note
                                      ? ' — ' + event.detail.note
                                      : ''}
                                    {event.detail?.scope
                                      ? ' — ' + scopeLabel(event.detail.scope)
                                      : ''}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </Windowed>
                        </details>
                      </article>
                    );
                  })
                }
              </Windowed>
            </section>

            {!!data.spends.length && (
              <section className={card} aria-label={tr('pl_spends')}>
                <h2 className="text-[20px]">{tr('pl_spends')}</h2>
                <p>{tr('pl_spend_hint')}</p>
                <Windowed items={data.spends} labels={windowLabels}>
                  {(visible) => (
                    <ul className="grid gap-[4px]">
                      {visible.map((spend) => spendRow(spend))}
                    </ul>
                  )}
                </Windowed>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
