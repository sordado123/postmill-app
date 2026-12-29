'use client';
import React, { useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { useParams } from 'next/navigation';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';
import { Input } from '@postmill-ai/react/form/input';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useModals } from '@postmill-ai/frontend/components/layout/new-modal';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';
import { OverflowTabs } from '@postmill-ai/frontend/components/ui/overflow-tabs';
import {
  SourceForm,
  ReferenceForm,
  IdeaForm,
  StrategyForm,
  SlotForm,
} from './research.forms';
import {
  money,
  type ResearchData,
  type Idea,
  type Run,
} from './research.types';
import { useResearchT } from './research-copy';
dayjs.extend(utc);
dayjs.extend(timezone);
export function ResearchWorkspace({ initialView }: { initialView?: string }) {
  const tr = useResearchT(),
    fetch = useFetch(),
    permissions = usePermissions(),
    modals = useModals(),
    { id } = useParams<{ id: string }>();
  const base = '/research/brands/' + id;
  const [tab, setTab] = useState(
      initialView &&
        ['sources', 'radar', 'ideas', 'strategy'].includes(initialView)
        ? initialView
        : 'sources',
    ),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(''),
    [ideaLimit, setIdeaLimit] = useState(30);
  const canRead =
      permissions.isResolved && permissions.hasPermission('brands', 'read'),
    canEdit =
      permissions.isResolved && permissions.hasPermission('brands', 'update');
  const load = useCallback(
    async (url: string): Promise<ResearchData> => {
      const response = await fetch(url);
      if (!response.ok) throw Error('research');
      return response.json();
    },
    [fetch],
  );
  const { data, error, isLoading, mutate } = useSWR<ResearchData>(
    canRead ? base : null,
    load,
    { revalidateOnFocus: false },
  );
  const run: Run = async (path, method, body) => {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(base + path, {
          method,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
        payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message =
          response.status === 409
            ? tr('rs_conflict')
            : typeof payload.message === 'string' &&
                payload.message.length < 300
              ? payload.message
              : tr('rs_error');
        throw Error(message);
      }
      await mutate();
      setNotice(
        path === '/strategy/generate'
          ? tr('rs_plan_result') +
              ': ' +
              payload.created +
              ' / ' +
              payload.updated +
              ' / ' +
              payload.preserved +
              '. ' +
              tr('rs_skipped') +
              ': ' +
              payload.skipped.length
          : tr('rs_updated'),
      );
      return payload;
    } catch (err) {
      setNotice((err as Error).message || tr('rs_error'));
      throw err;
    } finally {
      setBusy(false);
    }
  };
  const ideas = useMemo(
    () =>
      data?.ideas.filter((idea) =>
        (idea.title + ' ' + idea.topic + ' ' + idea.hook)
          .toLocaleLowerCase('pt-BR')
          .includes(search.toLocaleLowerCase('pt-BR')),
      ) || [],
    [data, search],
  );
  if (!permissions.isResolved || isLoading) return <LoadingRows />;
  if (!canRead) return <p role="alert">{tr('rs_no_access')}</p>;
  if (error || !data)
    return (
      <div role="alert">
        <p>{tr('rs_load_error')}</p>
        <Button onClick={() => mutate()}>{tr('rs_retry')}</Button>
      </div>
    );
  const openSource = () =>
    modals.openModal({
      title: tr('rs_add_source'),
      children: (close) => (
        <SourceForm
          zone={data.timezone}
          save={async (value) => {
            await run('/sources', 'POST', value);
            close();
          }}
        />
      ),
    });
  return (
    <div className="grid gap-[20px] max-w-[1200px]">
      <header className="flex flex-wrap justify-between gap-[16px]">
        <div>
          <h1 className="text-[26px]">{tr('rs_title')}</h1>
          <p className="text-newTableText">{tr('rs_intro')}</p>
          <p className="text-[12px] text-newTableText">{data.timezone}</p>
        </div>
        <Button secondary onClick={() => mutate()}>
          {tr('rs_retry')}
        </Button>
      </header>
      <OverflowTabs
        items={[
          { key: 'sources', label: tr('rs_sources') },
          { key: 'radar', label: tr('rs_radar') },
          { key: 'ideas', label: tr('rs_ideas') },
          { key: 'strategy', label: tr('rs_strategy') },
        ]}
        activeKey={tab}
        onSelect={setTab}
        variant="outline"
        semantics="nav"
        ariaLabel={tr('rs_title')}
      />
      {notice && (
        <p
          role="status"
          className="rounded-[8px] border border-newTableBorder p-[12px]"
        >
          {notice}
        </p>
      )}
      {!canEdit && <p>{tr('rs_read_only')}</p>}
      {tab === 'sources' && (
        <section className="grid gap-[16px]">
          <p className="text-newTableText">{tr('rs_source_hint')}</p>
          {canEdit && (
            <div className="flex flex-wrap gap-[12px]">
              <Button disabled={busy} onClick={openSource}>
                {tr('rs_add_source')}
              </Button>
              <Button
                secondary
                disabled={busy}
                onClick={() =>
                  void run('/own-library', 'POST').catch((): void => {})
                }
              >
                {tr('rs_own')}
              </Button>
            </div>
          )}
          {data.sources.length === 0 && <p>{tr('rs_no_sources')}</p>}
          <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
            {data.sources.map((source) => (
              <article
                key={source.id}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[12px]"
              >
                <h2 className="text-[18px] font-semibold">{source.name}</h2>
                <p>
                  {source.usable ? tr('rs_available') : tr('rs_unavailable')}
                </p>
                {source.url && (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-btnPrimaryAccent break-all"
                  >
                    {source.url}
                  </a>
                )}
                <p className="text-[13px]">
                  {source.feeCents == null
                    ? tr('rs_unknown_cost')
                    : tr('rs_declared_cost') + ': ' + money(source.feeCents)}
                </p>
                <p className="text-[12px] text-newTableText">
                  {source.costNote || tr('rs_cost_hint')}
                </p>
                <p className="text-[13px] whitespace-pre-wrap">
                  {source.permissionNote}
                </p>
                {source.lastCollectedAt && (
                  <p className="text-[12px] text-newTableText">
                    {tr('rs_last_collection')} ·{' '}
                    {dayjs(source.lastCollectedAt)
                      .tz(data.timezone)
                      .format('DD/MM/YYYY HH:mm')}
                  </p>
                )}
                {source.lastErrorCode && (
                  <p role="status" className="text-dangerText">
                    {tr('rs_feed_error')}
                  </p>
                )}
                {canEdit && (
                  <div className="flex flex-wrap gap-[8px]">
                    <Button
                      secondary
                      disabled={busy}
                      onClick={() =>
                        modals.openModal({
                          title: tr('rs_policy'),
                          children: (close) => (
                            <SourceForm
                              source={source}
                              zone={data.timezone}
                              save={async (value) => {
                                await run(
                                  '/sources/' + source.id,
                                  'PUT',
                                  value,
                                );
                                close();
                              }}
                            />
                          ),
                        })
                      }
                    >
                      {tr('rs_policy')}
                    </Button>
                    {source.kind === 'RSS' && (
                      <Button
                        disabled={busy || !source.usable}
                        onClick={() =>
                          void run(
                            '/sources/' + source.id + '/collect',
                            'POST',
                          ).catch((): void => {})
                        }
                      >
                        {tr('rs_collect')}
                      </Button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
      {tab === 'radar' && (
        <section className="grid gap-[20px]">
          <p className="text-newTableText">{tr('rs_scope')}</p>
          {canEdit && (
            <Button
              disabled={busy || !data.sources.some((source) => source.usable)}
              onClick={() =>
                modals.openModal({
                  title: tr('rs_add_reference'),
                  size: 'xl',
                  children: (close) => (
                    <ReferenceForm
                      data={data}
                      save={async (source, value) => {
                        await run(
                          '/sources/' + source + '/import',
                          'POST',
                          value,
                        );
                        close();
                      }}
                    />
                  ),
                })
              }
            >
              {tr('rs_add_reference')}
            </Button>
          )}
          <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[16px]">
            {[
              [tr('rs_formats'), data.summary.formats],
              [tr('rs_topics'), data.summary.topics],
              [tr('rs_frequency'), data.summary.frequency],
            ].map(([label, values]) => (
              <article
                key={String(label)}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[16px]"
              >
                <h3 className="font-semibold">{String(label)}</h3>
                {Object.entries(values as Record<string, number>)
                  .slice(0, 15)
                  .map(([key, count]) => (
                    <p
                      key={key}
                      className="flex justify-between gap-[8px] text-[13px]"
                    >
                      <span>{key}</span>
                      <span>{count}</span>
                    </p>
                  ))}
              </article>
            ))}
          </div>
          {data.observations.length === 0 && <p>{tr('rs_no_observations')}</p>}
          {data.observations.slice(0, 100).map((item) => (
            <article
              key={item.id}
              className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[8px]"
            >
              <h3 className="font-semibold">{item.title}</h3>
              <p className="text-[12px] text-newTableText">
                {item.author} · {item.format} · {item.windowHours} h ·{' '}
                {dayjs(item.measuredAt)
                  .tz(data.timezone)
                  .format('DD/MM/YYYY HH:mm')}
              </p>
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-btnPrimaryAccent break-all"
                >
                  {item.url}
                </a>
              )}
              <p>
                {tr('rs_views')}:{' '}
                {item.views == null ? '—' : item.views.toLocaleString('pt-BR')}
              </p>
              <p>
                {item.comparison.comparable ? (
                  <>
                    <strong>
                      {item.comparison.multiplier?.toLocaleString('pt-BR')}{' '}
                      {tr('rs_times')}
                    </strong>{' '}
                    · {tr('rs_sample')}: {item.comparison.sampleSize}
                  </>
                ) : item.comparison.reason === 'SOURCE_UNAVAILABLE' ? (
                  tr('rs_source_revoked')
                ) : item.comparison.reason === 'WINDOW_UNVERIFIED' ? (
                  tr('rs_window_unknown')
                ) : item.comparison.reason === 'METRIC_UNKNOWN' ? (
                  tr('rs_metric_unknown')
                ) : item.comparison.reason === 'ZERO_BASELINE' ? (
                  tr('rs_zero_baseline')
                ) : (
                  tr('rs_insufficient')
                )}
              </p>
            </article>
          ))}
        </section>
      )}
      {tab === 'ideas' && (
        <section className="grid gap-[16px]">
          <p className="text-newTableText">{tr('rs_ai_hint')}</p>
          {canEdit && (
            <Button
              disabled={busy}
              onClick={() =>
                modals.openModal({
                  title: tr('rs_new_idea'),
                  size: 'xl',
                  children: (close) => (
                    <IdeaForm
                      data={data}
                      save={async (value) => {
                        await run('/ideas', 'POST', value);
                        close();
                      }}
                    />
                  ),
                })
              }
            >
              {tr('rs_new_idea')}
            </Button>
          )}
          <Input
            disableForm
            name="idea-search"
            label={tr('rs_topic')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setIdeaLimit(30);
            }}
          />
          {ideas.length === 0 && <p>{tr('rs_no_ideas')}</p>}
          {ideas.slice(0, ideaLimit).map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              canEdit={canEdit}
              busy={busy}
              run={run}
              edit={() =>
                modals.openModal({
                  title: tr('rs_edit_idea'),
                  size: 'xl',
                  children: (close) => (
                    <IdeaForm
                      data={data}
                      idea={idea}
                      save={async (value) => {
                        await run(
                          '/ideas/' + idea.id + '/content',
                          'PUT',
                          value,
                        );
                        close();
                      }}
                    />
                  ),
                })
              }
            />
          ))}
          {ideaLimit < ideas.length && (
            <Button
              secondary
              onClick={() => setIdeaLimit((value) => value + 30)}
            >
              {tr('rs_more')}
            </Button>
          )}
        </section>
      )}
      {tab === 'strategy' && (
        <section className="grid gap-[20px]">
          <p className="text-newTableText">{tr('rs_plan_hint')}</p>
          <p className="text-newTableText">{tr('rs_preserve')}</p>
          {canEdit && (
            <details
              className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px]"
              open={data.strategy.revision === 0}
            >
              <summary className="cursor-pointer font-semibold">
                {tr('rs_settings')}
              </summary>
              <div className="mt-[16px]">
                <StrategyForm
                  data={data}
                  save={(value) => run('/strategy', 'PUT', value)}
                />
              </div>
            </details>
          )}
          <PlanButton
            zone={data.timezone}
            revision={data.strategy.revision}
            disabled={!canEdit || busy || data.strategy.revision === 0}
            run={run}
          />
          {data.slots.length === 0 && <p>{tr('rs_no_slots')}</p>}
          <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[16px]">
            {data.slots.map((slot) => (
              <article
                key={slot.id}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[12px]"
              >
                <p className="text-[13px] text-newTableText">
                  {dayjs(slot.plannedAt)
                    .tz(data.timezone)
                    .format('DD/MM/YYYY HH:mm')}{' '}
                  · {slot.pillar}
                </p>
                <h3 className="font-semibold">{slot.title}</h3>
                <p>{slot.hypothesis}</p>
                <p className="text-[12px]">
                  {slot.status === 'APPROVED'
                    ? tr('rs_approved')
                    : slot.status === 'DISMISSED'
                      ? tr('rs_discarded')
                      : tr('rs_planned')}
                  {slot.pinned ? ' · ' + tr('rs_pin') : ''}
                </p>
                <p className="text-[13px]">
                  {slot.estimatedCostCents == null
                    ? tr('rs_unknown_cost')
                    : tr('rs_declared_cost') +
                      ': ' +
                      money(slot.estimatedCostCents)}
                </p>
                {slot.stale && (
                  <p className="text-dangerText text-[12px]">
                    {tr('rs_stale')}
                  </p>
                )}
                {!slot.sourcesAvailable && (
                  <p className="text-dangerText text-[12px]">
                    {tr('rs_source_revoked')}
                  </p>
                )}
                {slot.campaignId && (
                  <a
                    href={'/campaigns/' + slot.campaignId}
                    className="underline text-btnPrimaryAccent"
                  >
                    {tr('rs_campaign')}
                  </a>
                )}
                {canEdit &&
                  slot.status === 'APPROVED' &&
                  !slot.stale &&
                  slot.sourcesAvailable && (
                    <a
                      className="underline text-btnPrimaryAccent"
                      href={'/brands/' + id + '/production?slot=' + slot.id}
                    >
                      {tr('rs_production')}
                    </a>
                  )}
                {canEdit && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() =>
                      modals.openModal({
                        title: tr('rs_edit_slot'),
                        size: 'lg',
                        children: (close) => (
                          <SlotForm
                            slot={slot}
                            save={async (value) => {
                              await run(
                                '/strategy/slots/' + slot.id,
                                'PUT',
                                value,
                              );
                              close();
                            }}
                          />
                        ),
                      })
                    }
                  >
                    {tr('rs_edit_slot')}
                  </Button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
function IdeaCard({
  idea,
  canEdit,
  busy,
  run,
  edit,
}: {
  idea: Idea;
  canEdit: boolean;
  busy: boolean;
  run: Run;
  edit: () => unknown;
}) {
  const tr = useResearchT();
  // Decision note survives card remounts/refresh (frontend low): kept in
  // sessionStorage per idea, cleared once the decision is saved.
  const noteKey = 'organicat-idea-note-' + idea.id;
  const [note, setNote] = useState(() => {
    try {
      return window.sessionStorage.getItem(noteKey) || '';
    } catch {
      return '';
    }
  });
  const updateNote = (value: string) => {
    setNote(value);
    try {
      window.sessionStorage.setItem(noteKey, value);
    } catch {}
  };
  const status = (value: string): void =>
    void run('/ideas/' + idea.id, 'PUT', {
      revision: idea.revision,
      status: value,
      note,
    })
      .then(() => {
        try {
          window.sessionStorage.removeItem(noteKey);
        } catch {}
        setNote('');
      })
      .catch((): void => {});
  const labels: Record<string, string> = {
    SIMILAR_HOOK: tr('rs_similarity'),
    ALREADY_COVERED: tr('rs_covered'),
    AFFINITY_REQUIRES_REVIEW: tr('rs_affinity_review'),
  };
  return (
    <article className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[12px]">
      <h3 className="text-[18px] font-semibold">{idea.title}</h3>
      <p className="text-[12px] text-newTableText">
        {idea.status === 'SELECTED'
          ? tr('rs_selected')
          : idea.status === 'DISMISSED'
            ? tr('rs_discarded')
            : tr('rs_candidates')}{' '}
        · {idea.pillar}
      </p>
      <p className="font-semibold">{idea.hook}</p>
      <p className="whitespace-pre-wrap">{idea.angle}</p>
      {idea.stale && <p className="text-dangerText">{tr('rs_stale')}</p>}
      {!idea.sourcesAvailable && (
        <p className="text-dangerText">{tr('rs_source_revoked')}</p>
      )}
      {(idea.analysis.warnings || []).map((warning: string) => (
        <p key={warning} className="text-[13px] text-dangerText">
          {labels[warning] || warning}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer">
          {idea.analysis.method === 'AI'
            ? tr('rs_ai_analysis')
            : tr('rs_local_analysis')}
        </summary>
        {[
          ['hook', tr('rs_hook')],
          ['pacing', tr('rs_pacing')],
          ['originality', tr('rs_originality')],
          ['affinity', tr('rs_affinity')],
          ['proposal', tr('rs_proposal')],
        ].map(([key, label]) => (
          <p key={key} className="my-[8px] text-[13px]">
            <strong>{label}: </strong>
            {String(idea.analysis[key] || '—')}
          </p>
        ))}
      </details>
      {canEdit && (
        <>
          <Textarea
            disableForm
            name={'decision-' + idea.id}
            label={tr('rs_note')}
            maxLength={1000}
            value={note}
            onChange={(event) => updateNote(event.target.value)}
          />
          <div className="flex flex-wrap gap-[8px]">
            <Button
              disabled={busy || idea.stale || !idea.sourcesAvailable}
              onClick={() => status('SELECTED')}
            >
              {tr('rs_select')}
            </Button>
            <Button
              secondary
              disabled={busy}
              onClick={() => status('DISMISSED')}
            >
              {tr('rs_dismiss')}
            </Button>
            <Button
              secondary
              disabled={busy}
              onClick={() => status('CANDIDATE')}
            >
              {tr('rs_candidate')}
            </Button>
            <Button secondary disabled={busy} onClick={edit}>
              {tr('rs_edit_idea')}
            </Button>
          </div>
          <div className="flex flex-wrap gap-[8px]">
            <Button
              secondary
              disabled={busy}
              onClick={() =>
                void run('/ideas/' + idea.id + '/analyze', 'POST', {
                  mode: 'LOCAL',
                }).catch((): void => {})
              }
            >
              {tr('rs_local')}
            </Button>
            <Button
              secondary
              disabled={busy || !idea.sourcesAvailable}
              onClick={() =>
                void run('/ideas/' + idea.id + '/analyze', 'POST', {
                  mode: 'AI',
                }).catch((): void => {})
              }
            >
              {tr('rs_ai')}
            </Button>
          </div>
        </>
      )}
    </article>
  );
}
function PlanButton({
  zone,
  revision,
  disabled,
  run,
}: {
  zone: string;
  revision: number;
  disabled: boolean;
  run: Run;
}) {
  const tr = useResearchT(),
    [date, setDate] = useState(() => dayjs().tz(zone).format('YYYY-MM-DD'));
  return (
    <div className="flex flex-wrap items-end gap-[16px]">
      <Input
        disableForm
        name="strategy-start"
        label={tr('rs_start')}
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
      />
      <Button
        disabled={disabled || !date}
        onClick={() =>
          void run('/strategy/generate', 'POST', {
            startDate: date,
            revision,
          }).catch((): void => {})
        }
      >
        {tr('rs_plan')}
      </Button>
    </div>
  );
}
