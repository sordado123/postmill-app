'use client';
import React, { useEffect, useRef, useState } from 'react';
import {
  FormProvider,
  useForm,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { Input } from '@postmill-ai/react/form/input';
import { Select } from '@postmill-ai/react/form/select';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { Button } from '@postmill-ai/react/form/button';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useCampaigns } from '@postmill-ai/frontend/components/campaigns/hooks/campaign.hooks';
import {
  cents,
  decimal,
  type Source,
  type Idea,
  type Slot,
  type ResearchData,
} from './research.types';
import { friendlyFormError } from '@postmill-ai/helpers/organicat/form-error';
import { useResearchT } from './research-copy';
dayjs.extend(utc);
dayjs.extend(timezone);

function Frame<T extends FieldValues>({
  form,
  children,
  save,
}: {
  form: UseFormReturn<T>;
  children: React.ReactNode;
  save: (values: T) => Promise<unknown>;
}) {
  const tr = useResearchT();
  const [error, setError] = useState('');
  return (
    <FormProvider {...form}>
      <form
        className="grid gap-[16px]"
        onSubmit={form.handleSubmit(async (values) => {
          setError('');
          try {
            await save(values);
          } catch (err) {
            setError(friendlyFormError(err, tr('rs_invalid')));
          }
        })}
      >
        <fieldset
          disabled={form.formState.isSubmitting}
          className="grid gap-[16px]"
        >
          {children}
          {error && (
            <p role="alert" className="text-dangerText">
              {error}
            </p>
          )}
          <Button type="submit" loading={form.formState.isSubmitting}>
            {tr('rs_save')}
          </Button>
        </fieldset>
      </form>
    </FormProvider>
  );
}
export function SourceForm({
  source,
  zone,
  save,
}: {
  source?: Source;
  zone: string;
  save: (value: unknown) => Promise<unknown>;
}) {
  const tr = useResearchT();
  const form = useForm({
    defaultValues: {
      name: source?.name || '',
      kind: source?.kind || 'MANUAL',
      url: source?.url || '',
      rights: source?.rights || 'UNVERIFIED',
      permissionNote: source?.permissionNote || '',
      authorized: source?.authorized || false,
      enabled: source?.enabled ?? true,
      expiry: source?.permissionExpiresAt
        ? dayjs(source.permissionExpiresAt).tz(zone).format('YYYY-MM-DDTHH:mm')
        : '',
      fee: decimal(source?.feeCents),
      costNote: source?.costNote || '',
    },
  });
  return (
    <Frame
      form={form}
      save={async (values) => {
        const policy = {
          rights: values.rights,
          permissionNote: values.permissionNote,
          authorized: values.authorized,
          permissionExpiresAt: values.expiry
            ? dayjs.tz(values.expiry, zone).utc().toISOString()
            : null,
          feeCents: cents(values.fee),
          costNote: values.costNote,
        };
        return save(
          source
            ? { ...policy, revision: source.revision, enabled: values.enabled }
            : {
                ...policy,
                name: values.name,
                kind: values.kind,
                url: values.url.trim() || undefined,
              },
        );
      }}
    >
      <Input
        name="name"
        label={tr('rs_name')}
        maxLength={120}
        required
        disabled={!!source}
      />
      <Select name="kind" label={tr('rs_kind')} disabled={!!source}>
        <option value="MANUAL">{tr('rs_manual')}</option>
        <option value="RSS">{tr('rs_rss')}</option>
        {source?.kind === 'OWN' && <option value="OWN">{tr('rs_own')}</option>}
      </Select>
      <Input
        name="url"
        label={tr('rs_url')}
        type="url"
        maxLength={2048}
        disabled={!!source}
      />
      {source && (
        <p className="text-[12px] text-newTableText">
          {tr('rs_immutable_source')}
        </p>
      )}
      <Select name="rights" label={tr('rs_rights')}>
        <option value="UNVERIFIED">{tr('rs_unverified')}</option>
        <option value="REFERENCE">{tr('rs_reference')}</option>
        <option value="OWNED">{tr('rs_owned')}</option>
      </Select>
      <Textarea
        name="permissionNote"
        label={tr('rs_permission')}
        maxLength={2000}
      />
      <Checkbox name="authorized" label={tr('rs_authorized')} />
      {source && <Checkbox name="enabled" label={tr('rs_enabled')} />}
      <Input name="expiry" label={tr('rs_expiry')} type="datetime-local" />
      <Input
        name="fee"
        label={tr('rs_fee')}
        inputMode="decimal"
        placeholder="0,00"
      />
      <Textarea name="costNote" label={tr('rs_cost_note')} maxLength={1000} />
    </Frame>
  );
}
export function ReferenceForm({
  data,
  save,
}: {
  data: ResearchData;
  save: (sourceId: string, value: unknown) => Promise<unknown>;
}) {
  const tr = useResearchT(),
    form = useForm({
      defaultValues: {
        sourceId: data.sources.find((source) => source.usable)?.id || '',
        externalId: '',
        title: '',
        url: '',
        author: '',
        topic: '',
        format: 'reel',
        evidenceText: '',
        published: '',
        measured: dayjs().tz(data.timezone).format('YYYY-MM-DDTHH:mm'),
        window: '48',
        views: '',
        duration: '',
        reliable: false,
      },
    });
  return (
    <Frame
      form={form}
      save={async (values) =>
        save(values.sourceId, {
          items: [
            {
              externalId: values.externalId,
              title: values.title,
              url: values.url.trim() || undefined,
              author: values.author,
              topic: values.topic,
              format: values.format,
              evidenceText: values.evidenceText,
              publishedAt: values.published
                ? dayjs.tz(values.published, data.timezone).utc().toISOString()
                : undefined,
              measuredAt: dayjs
                .tz(values.measured, data.timezone)
                .utc()
                .toISOString(),
              windowHours: Number(values.window),
              views: values.views.trim() ? Number(values.views) : undefined,
              durationSeconds: values.duration.trim()
                ? Number(values.duration)
                : undefined,
              measurementReliable: values.reliable,
            },
          ],
        })
      }
    >
      <Select name="sourceId" label={tr('rs_source')} required>
        <option value="">—</option>
        {data.sources
          .filter((source) => source.usable)
          .map((source) => (
            <option key={source.id} value={source.id}>
              {source.name}
            </option>
          ))}
      </Select>
      <Input
        name="externalId"
        label={tr('rs_external_id')}
        maxLength={200}
        required
      />
      <Input
        name="title"
        label={tr('rs_reference_title')}
        maxLength={280}
        required
      />
      <Input name="url" label={tr('rs_url')} type="url" maxLength={2048} />
      <Input name="author" label={tr('rs_author')} maxLength={120} />
      <Input name="topic" label={tr('rs_topic')} maxLength={120} />
      <Select name="format" label={tr('rs_format')}>
        {['reel', 'video', 'carousel', 'image', 'story', 'text', 'article'].map(
          (format) => (
            <option key={format} value={format}>
              {format}
            </option>
          ),
        )}
      </Select>
      <Textarea
        name="evidenceText"
        label={tr('rs_evidence')}
        maxLength={12000}
      />
      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
        <Input
          name="published"
          label={tr('rs_published')}
          type="datetime-local"
        />
        <Input
          name="measured"
          label={tr('rs_measured')}
          type="datetime-local"
          required
        />
      </div>
      <Input
        name="window"
        label={tr('rs_window')}
        type="number"
        min={0}
        max={87600}
        required
      />
      <Input
        name="views"
        label={tr('rs_views')}
        type="number"
        min={0}
        max={1e12}
      />
      <Input
        name="duration"
        label={tr('rs_duration')}
        type="number"
        min={0}
        max={86400}
        step="0.1"
      />
      <Checkbox name="reliable" label={tr('rs_reliable')} />
    </Frame>
  );
}
export function IdeaForm({
  data,
  idea,
  save,
}: {
  data: ResearchData;
  idea?: Idea;
  save: (value: unknown) => Promise<unknown>;
}) {
  const tr = useResearchT(),
    form = useForm({
      defaultValues: {
        title: idea?.title || '',
        topic: idea?.topic || '',
        hook: idea?.hook || '',
        angle: idea?.angle || '',
        pillar: idea?.pillar || data.strategy.settings.pillars[0] || '',
        observationIds: idea?.observationIds || ([] as string[]),
      },
    });
  const ids = form.watch('observationIds');
  return (
    <Frame
      form={form}
      save={async (values) =>
        save({ ...values, ...(idea ? { revision: idea.revision } : {}) })
      }
    >
      <Input
        name="title"
        label={tr('rs_title_field')}
        maxLength={200}
        required
      />
      <Input name="topic" label={tr('rs_topic')} maxLength={120} required />
      <Textarea name="hook" label={tr('rs_hook')} maxLength={500} required />
      <Textarea name="angle" label={tr('rs_angle')} maxLength={3000} required />
      <Input name="pillar" label={tr('rs_pillar')} maxLength={120} />
      <fieldset className="grid gap-[8px]">
        <legend className="mb-[8px]">{tr('rs_references')}</legend>
        {data.observations
          .filter((item) => item.usable)
          .slice(0, 100)
          .map((item) => (
            <Checkbox
              key={item.id}
              disableForm
              label={item.title}
              checked={ids.includes(item.id)}
              disabled={!ids.includes(item.id) && ids.length >= 10}
              onChange={() =>
                form.setValue(
                  'observationIds',
                  ids.includes(item.id)
                    ? ids.filter((id) => id !== item.id)
                    : [...ids, item.id],
                )
              }
            />
          ))}
      </fieldset>
    </Frame>
  );
}
function CampaignOptions() {
  const tr = useResearchT(),
    { data, error, isLoading } = useCampaigns();
  return (
    <Select
      name="campaignId"
      label={tr('rs_campaign')}
      disabled={isLoading || !!error}
    >
      <option value="">—</option>
      {data?.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </Select>
  );
}
export function StrategyForm({
  data,
  save,
}: {
  data: ResearchData;
  save: (value: unknown) => Promise<unknown>;
}) {
  const tr = useResearchT(),
    permissions = usePermissions(),
    settings = data.strategy.settings;
  const defaults = (s: typeof settings) => ({
    pillars: s.pillars.join('\n'),
    goal: s.goal,
    metric: s.metric,
    target: s.target == null ? '' : String(s.target),
    seasonality: s.seasonality,
    events: (s.events || [])
      .map((event) => event.date + ' | ' + event.title)
      .join('\n'),
    localTime: s.localTime,
    budget: decimal(s.weeklyBudgetCents),
    piece: decimal(s.estimatedPieceCostCents),
    strictBudget: s.strictBudget,
    campaignId: s.campaignId || '',
  });
  const form = useForm({ defaultValues: defaults(settings) });
  // No key={revision} remount (frontend low): a background revalidation
  // must not discard in-progress edits. Refresh defaults only when clean.
  const seenRevision = useRef(data.strategy.revision);
  useEffect(() => {
    if (seenRevision.current === data.strategy.revision) return;
    seenRevision.current = data.strategy.revision;
    if (!form.formState.isDirty) form.reset(defaults(data.strategy.settings));
  }, [data.strategy.revision]);
  return (
    <Frame
      form={form}
      save={async (values) =>
        save({
          revision: data.strategy.revision,
          pillars: values.pillars
            .split('\n')
            .map((item) => item.trim())
            .filter(Boolean),
          goal: values.goal,
          metric: values.metric,
          target: values.target.trim() ? Number(values.target) : null,
          seasonality: values.seasonality,
          events: values.events
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const [date, ...title] = line.split('|');
              return { date: date.trim(), title: title.join('|').trim() };
            }),
          localTime: values.localTime,
          weeklyBudgetCents: cents(values.budget),
          estimatedPieceCostCents: cents(values.piece),
          strictBudget: values.strictBudget,
          campaignId: values.campaignId || null,
        })
      }
    >
      <Textarea
        name="pillars"
        label={tr('rs_pillars')}
        maxLength={1400}
        required
      />
      <Textarea name="goal" label={tr('rs_goal')} maxLength={2000} />
      <Select name="metric" label={tr('rs_metric')}>
        {(
          ['reach', 'views', 'engagement', 'clicks', 'leads', 'orders'] as const
        ).map((value) => (
          <option key={value} value={value}>
            {tr(('rs_metric_' + value) as never)}
          </option>
        ))}
      </Select>
      <Input
        name="target"
        label={tr('rs_target')}
        type="number"
        min={0}
        max={1e12}
      />
      <Textarea
        name="seasonality"
        label={tr('rs_seasonality')}
        maxLength={4000}
      />
      <Textarea name="events" label={tr('rs_events')} maxLength={8000} />
      <Input name="localTime" label={tr('rs_time')} type="time" required />
      <Input name="budget" label={tr('rs_budget')} inputMode="decimal" />
      <Input name="piece" label={tr('rs_piece_cost')} inputMode="decimal" />
      <Checkbox name="strictBudget" label={tr('rs_strict')} />
      {permissions.isResolved &&
        permissions.hasPermission('campaigns', 'read') && <CampaignOptions />}
    </Frame>
  );
}
export function SlotForm({
  slot,
  save,
}: {
  slot: Slot;
  save: (value: unknown) => Promise<unknown>;
}) {
  const tr = useResearchT(),
    form = useForm({
      defaultValues: {
        title: slot.title,
        hypothesis: slot.hypothesis,
        pillar: slot.pillar,
        status: slot.status,
        pinned: slot.pinned,
        autoManaged: slot.origin !== 'MANUAL',
        cost: decimal(slot.estimatedCostCents),
      },
    });
  return (
    <Frame
      form={form}
      save={async (values) => {
        const { cost, ...rest } = values;
        return save({
          ...rest,
          revision: slot.revision,
          estimatedCostCents: cents(cost),
        });
      }}
    >
      <Input
        name="title"
        label={tr('rs_title_field')}
        maxLength={280}
        required
      />
      <Textarea
        name="hypothesis"
        label={tr('rs_hypothesis')}
        maxLength={4000}
        required
      />
      <Input name="pillar" label={tr('rs_pillar')} maxLength={120} />
      <Input name="cost" label={tr('rs_piece_cost')} inputMode="decimal" />
      <Select name="status" label={tr('rs_status')}>
        <option value="PLANNED">{tr('rs_planned')}</option>
        <option value="APPROVED">{tr('rs_approved')}</option>
        <option value="DISMISSED">{tr('rs_discarded')}</option>
      </Select>
      <Checkbox name="pinned" label={tr('rs_pin')} />
      <Checkbox name="autoManaged" label={tr('rs_auto')} />
    </Frame>
  );
}
