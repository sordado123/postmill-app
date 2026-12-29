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

const card =
  'border border-newTableBorder rounded-[12px] p-[16px] grid gap-[12px]';
const row = 'flex flex-wrap items-center gap-[8px]';

export function PilotWorkspace() {
  const tr = usePilotT(),
    fetch = useFetch(),
    permissions = usePermissions(),
    modals = useModals();
  const { id } = useParams<{ id: string }>();
  const base = '/pilot/brands/' + id;
  const [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const [simulations, setSimulations] = useState<Record<string, Simulation>>(
    {},
  );
  const [acks, setAcks] = useState<Record<string, boolean>>({});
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

  return (
    <div className="max-w-[1300px] grid gap-[20px]">
      <header className="grid gap-[8px]">
        <h1 className="text-[26px]">{tr('pl_title')}</h1>
        <p>{tr('pl_intro')}</p>
        <p>{tr('pl_readonly')}</p>
        {!data.engineEnabled && <p role="alert">{tr('pl_engine_off')}</p>}
        <div className={row}>
          <Link className="underline" href={'/brands/' + id + '/production'}>
            {tr('pl_studio')}
          </Link>
          <Button secondary disabled={busy} onClick={() => mutate()}>
            {tr('pl_refresh')}
          </Button>
        </div>
        {notice && (
          <p className="text-dangerText" role="alert">
            {notice}
          </p>
        )}
        {studioError && (
          <p className="text-dangerText" role="alert">
            {tr('pl_studio_error')}
          </p>
        )}
      </header>

      <section className={card} aria-label={tr('pl_policies')}>
        <h2 className="text-[20px]">{tr('pl_policies')}</h2>
        <p>{tr('pl_mode_hint')}</p>
        {data.organizationPolicy && (
          <p>
            {tr('pl_org')}: {modeLabel(data.organizationPolicy.mode)}
            {data.organizationPolicy.paused
              ? ' · ' + tr('pl_paused')
              : ''} · {tr('pl_daily_cap')}:{' '}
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
                const policy = data.policies.find((p) => p.scopeKey === scope);
                return (
                  <li key={scope} className={row}>
                    <strong>{scopeLabel(scope)}</strong>
                    <span>
                      {policy
                        ? modeLabel(policy.data.mode) +
                          (policy.data.paused ? ' · ' + tr('pl_paused') : '')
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

      <section className="grid gap-[12px]" aria-label={tr('pl_operations')}>
        <div className={row}>
          <h2 className="text-[20px]">{tr('pl_operations')}</h2>
          {canEdit && (
            <Button disabled={busy} onClick={() => operationForm()}>
              {tr('pl_new')}
            </Button>
          )}
        </div>
        {!data.operations.length && <p>{tr('pl_empty')}</p>}
        <Windowed items={data.operations} pageSize={10} labels={windowLabels}>
          {(visibleOperations) =>
            visibleOperations.map((operation) => {
              // L1: a simulation/ack from before an edit (revision bump) is
              // stale and must not be shown or used to activate.
              const rawSimulation = simulations[operation.id];
              const simulation =
                rawSimulation && rawSimulation.revision === operation.revision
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
                      {operation.enabled ? tr('pl_running') : tr('pl_paused')}
                    </span>
                    <span>{operation.data.triggers.join(' · ')}</span>
                    {operation.nextAt && (
                      <span>
                        {tr('pl_next')}:{' '}
                        {new Date(operation.nextAt).toLocaleString('pt-BR')}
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
                            act('/operations/' + operation.id + '/enable', {
                              enabled: false,
                              revision: operation.revision,
                              fingerprint: '',
                              reviewed: true,
                            })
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
                                busy || !acks[ackKey] || !data.engineEnabled
                              }
                              onClick={() =>
                                act('/operations/' + operation.id + '/enable', {
                                  enabled: true,
                                  revision: operation.revision,
                                  fingerprint: simulation.fingerprint,
                                  reviewed: true,
                                })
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
                              act('/operations/' + operation.id + '/queue', {
                                origin: 'MANUAL',
                                projectIds: [],
                              })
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
                              act('/operations/' + operation.id + '/queue', {
                                origin: 'VISUAL',
                                projectIds: [],
                              })
                            }
                          >
                            {tr('pl_fire')}
                          </Button>
                        )}
                    </div>
                  )}
                  {simulation && (
                    <div className={card} aria-label={tr('pl_simulation')}>
                      <strong>{tr('pl_simulation')}</strong>
                      <span>
                        {tr('pl_effective')}: {modeLabel(simulation.mode)}
                        {simulation.paused
                          ? ' · ' + tr('pl_paused')
                          : ''} · {simulation.sourceMode}
                      </span>
                      <span>
                        {tr('pl_sample')}:{' '}
                        {simulation.candidates.map((c) => c.title).join(', ') ||
                          tr('pl_none')}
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
                        {new Date(simulation.nextAt).toLocaleString('pt-BR')} ·{' '}
                        {tr('pl_destination')}: {simulation.destinations.length}{' '}
                        · {tr('pl_no_change')}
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
  );
}
