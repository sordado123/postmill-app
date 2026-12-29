'use client';
import React, { useMemo, useState } from 'react';
import {
  FormProvider,
  useForm,
  useFormContext,
  useWatch,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import { Windowed } from '@postmill-ai/frontend/components/ui/render-window';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { Button } from '@postmill-ai/react/form/button';
import { Input } from '@postmill-ai/react/form/input';
import { Select } from '@postmill-ai/react/form/select';
import { Textarea } from '@postmill-ai/react/form/textarea';
import {
  pilotConfigSchema,
  defaultPilotConfig,
  defaultPilotPolicy,
  pilotModes,
  type PilotConfig,
} from '@postmill-ai/helpers/organicat/pilot';
import { parseMoneyCents } from '@postmill-ai/helpers/organicat/money-input';
import { friendlyFormError } from '@postmill-ai/helpers/organicat/form-error';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
dayjs.extend(utc);
dayjs.extend(timezone);
import { productionFormats } from '@postmill-ai/helpers/organicat/production';
import { useCampaigns } from '@postmill-ai/frontend/components/campaigns/hooks/campaign.hooks';
import type { Asset, Piece, Recipe } from '../production/production.types';
import { usePilotT } from './pilot-copy';
import type {
  Channel,
  Operation,
  PilotRequest,
  Policy,
  Run,
  Spend,
} from './pilot.types';
const cents = parseMoneyCents;
// datetime-local is wall-clock in the operation timezone (audit M5), never
// UTC: picking 14:00 in America/Sao_Paulo must not fire at 11:00 BRT.
const iso = (value: string, zone?: string) =>
  (zone ? dayjs.tz(value, zone) : dayjs(value)).utc().toISOString();
const localInput = (value: string, zone?: string) =>
  (zone ? dayjs(value).tz(zone) : dayjs(value)).format('YYYY-MM-DDTHH:mm');
export function PilotFormFrame<T extends FieldValues>({
  form,
  save,
  children,
}: {
  form: UseFormReturn<T>;
  save: (value: T) => Promise<unknown>;
  children: React.ReactNode;
}) {
  const tr = usePilotT(),
    [error, setError] = useState('');
  return (
    <FormProvider {...form}>
      <form
        className="grid gap-[16px]"
        onSubmit={form.handleSubmit(async (data) => {
          setError('');
          try {
            await save(data);
          } catch (e) {
            setError(friendlyFormError(e, tr('pl_error')));
          }
        })}
      >
        <fieldset
          disabled={form.formState.isSubmitting}
          className="grid gap-[16px]"
        >
          {children}
          {error && (
            <p className="text-dangerText" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" loading={form.formState.isSubmitting}>
            {tr('pl_save')}
          </Button>
        </fieldset>
      </form>
    </FormProvider>
  );
}
export function PilotModeSelect({ name }: { name: string }) {
  const tr = usePilotT();
  return (
    <Select name={name} label={tr('pl_mode')}>
      {pilotModes.map((mode) => (
        <option key={mode} value={mode}>
          {tr(
            mode === 'MANUAL'
              ? 'pl_manual'
              : mode === 'COPILOT'
                ? 'pl_copilot'
                : 'pl_auto',
          )}
        </option>
      ))}
    </Select>
  );
}
export function PolicyForm({
  policy,
  scope,
  run,
  close,
}: {
  policy?: Policy;
  scope: string;
  run: PilotRequest;
  close: () => void;
}) {
  const tr = usePilotT(),
    value = policy?.data || {
      ...defaultPilotPolicy,
      dailyCents: scope === 'ORG' ? 0 : null,
      monthlyCents: scope === 'ORG' ? 0 : null,
    };
  const form = useForm({
    defaultValues: {
      mode: value.mode,
      paused: value.paused,
      daily: value.dailyCents === null ? '' : String(value.dailyCents / 100),
      monthly:
        value.monthlyCents === null ? '' : String(value.monthlyCents / 100),
    },
  });
  return (
    <PilotFormFrame
      form={form}
      save={async (data) => {
        await run('/policies', 'PUT', {
          scope,
          revision: policy?.revision || 0,
          data: {
            mode: data.mode,
            paused: data.paused,
            dailyCents: cents(data.daily),
            monthlyCents: cents(data.monthly),
          },
        });
        close();
      }}
    >
      <PilotModeSelect name="mode" />
      <Checkbox name="paused" label={tr('pl_paused')} />
      <Input name="daily" label={tr('pl_daily_cap')} inputMode="decimal" />
      <Input name="monthly" label={tr('pl_monthly_cap')} inputMode="decimal" />
      <p>{tr('pl_cap_hint')}</p>
      <p>{tr('pl_pause_hint')}</p>
    </PilotFormFrame>
  );
}
function CampaignChoice() {
  const tr = usePilotT(),
    { data, isLoading, error } = useCampaigns();
  return (
    <Select
      name="campaignId"
      label={tr('pl_campaign')}
      disabled={isLoading || !!error}
    >
      <option value="">{tr('pl_none')}</option>
      {data?.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}
// Subcomponentes com useWatch próprio (M3): digitar em outro campo não
// re-renderiza a lista de peças/canais; pool tem busca + janela de 30.
function ProjectPool({ projects }: { projects: Piece[] }) {
  const tr = usePilotT(),
    form = useFormContext();
  const ids = (useWatch({ control: form.control, name: 'projectIds' }) ||
    []) as string[];
  const [query, setQuery] = useState('');
  const selected = useMemo(() => new Set(ids), [ids]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? projects.filter((project) =>
          project.data.title.toLowerCase().includes(q),
        )
      : projects;
  }, [projects, query]);
  const labels = {
    showing: (shown: number, total: number) =>
      tr('pl_showing') + ' ' + shown + ' ' + tr('pl_of') + ' ' + total,
    more: tr('pl_show_more'),
    less: tr('pl_show_less'),
  };
  return (
    <fieldset className="grid gap-[8px]">
      <legend>{tr('pl_pool')}</legend>
      <p>{tr('pl_pool_hint')}</p>
      <Input
        disableForm
        name="pool-search"
        label={tr('pl_search_projects')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Windowed items={filtered} labels={labels} resetKey={query}>
        {(visible) => (
          <>
            {visible.map((project) => (
              <Checkbox
                key={project.id}
                disableForm
                name={'piece-' + project.id}
                label={project.data.title + ' · ' + project.revision}
                checked={selected.has(project.id)}
                disabled={
                  project.status === 'PAUSED' ||
                  (!selected.has(project.id) && ids.length >= 100)
                }
                onChange={(e) =>
                  form.setValue(
                    'projectIds',
                    e.target.value
                      ? [...ids, project.id]
                      : ids.filter((id) => id !== project.id),
                  )
                }
              />
            ))}
          </>
        )}
      </Windowed>
    </fieldset>
  );
}
// M7: assetIds finally have a picker (usable, licensed visuals only); the
// backend revalidates them against the rights registry on save.
function AssetPool({ assets }: { assets: Asset[] }) {
  const tr = usePilotT(),
    form = useFormContext();
  const ids = (useWatch({ control: form.control, name: 'assetIds' }) ||
    []) as string[];
  const selected = useMemo(() => new Set(ids), [ids]);
  const usable = assets.filter(
    (asset) => asset.usable && asset.file && asset.file.kind !== 'audio',
  );
  if (!usable.length && !ids.length) return null;
  return (
    <fieldset className="grid gap-[8px]">
      <legend>{tr('pl_assets')}</legend>
      <p>{tr('pl_assets_hint')}</p>
      {usable.map((asset) => (
        <Checkbox
          key={asset.fileId}
          disableForm
          name={'asset-' + asset.fileId}
          label={asset.file!.name}
          checked={selected.has(asset.fileId)}
          disabled={!selected.has(asset.fileId) && ids.length >= 30}
          onChange={(e) =>
            form.setValue(
              'assetIds',
              e.target.value
                ? [...ids, asset.fileId]
                : ids.filter((id) => id !== asset.fileId),
            )
          }
        />
      ))}
    </fieldset>
  );
}
function DestinationList({ channels }: { channels: Channel[] }) {
  const tr = usePilotT(),
    form = useFormContext();
  const destinations = (useWatch({
    control: form.control,
    name: 'destinations',
  }) || []) as { integrationId: string; settings: unknown }[];
  const chosen = useMemo(
    () => new Set(destinations.map((d) => d.integrationId)),
    [destinations],
  );
  return (
    <fieldset className="grid gap-[12px]">
      <legend>{tr('pl_destination')}</legend>
      {channels.map((channel) => (
        <div
          key={channel.id}
          className="border border-newTableBorder rounded-[8px] p-[12px]"
        >
          <Checkbox
            disableForm
            name={'target-' + channel.id}
            label={channel.name + ' · ' + channel.provider}
            checked={chosen.has(channel.id)}
            disabled={channel.disabled}
            onChange={(e) =>
              form.setValue(
                'destinations',
                e.target.value
                  ? [
                      ...destinations,
                      { integrationId: channel.id, settings: {} },
                    ]
                  : destinations.filter((d) => d.integrationId !== channel.id),
              )
            }
          />
          {chosen.has(channel.id) && (
            <details className="mt-[12px]">
              <summary className="cursor-pointer">
                {tr('pl_dest_settings')}
              </summary>
              <Textarea
                name={'settings.' + channel.id}
                label={tr('pl_dest_settings')}
                maxLength={5000}
              />
            </details>
          )}
        </div>
      ))}
    </fieldset>
  );
}
function TriggerFields() {
  const tr = usePilotT(),
    form = useFormContext();
  const triggers = (useWatch({ control: form.control, name: 'triggers' }) ||
    []) as PilotConfig['triggers'];
  const checkTrigger = (trigger: PilotConfig['triggers'][number]) =>
    form.setValue(
      'triggers',
      triggers.includes(trigger)
        ? triggers.filter((t) => t !== trigger)
        : [...triggers, trigger],
    );
  return (
    <fieldset className="border border-newTableBorder rounded-[12px] p-[16px] grid gap-[12px]">
      <legend>{tr('pl_triggers')}</legend>
      <Checkbox
        disableForm
        checked={triggers.includes('DAILY')}
        label={tr('pl_daily')}
        onChange={() => checkTrigger('DAILY')}
      />
      <Checkbox
        disableForm
        checked={triggers.includes('MANUAL')}
        label={tr('pl_batch')}
        onChange={() => checkTrigger('MANUAL')}
      />
      <Checkbox
        disableForm
        checked={triggers.includes('VISUAL')}
        label={tr('pl_visual')}
        onChange={() => checkTrigger('VISUAL')}
      />
    </fieldset>
  );
}
function SourceFields({ recipes }: { recipes: Recipe[] }) {
  const tr = usePilotT(),
    form = useFormContext();
  const sourceMode = useWatch({ control: form.control, name: 'sourceMode' });
  return (
    <>
      <Select name="sourceMode" label={tr('pl_source')}>
        <option value="POOL">{tr('pl_pool')}</option>
        <option value="APPROVED">{tr('pl_approved_source')}</option>
        <option value="STRATEGY">{tr('pl_strategy')}</option>
      </Select>
      {sourceMode !== 'POOL' && (
        <>
          {sourceMode === 'APPROVED' && <p>{tr('pl_approved_hint')}</p>}
          <Select name="recipeId" label={tr('pl_recipe')}>
            <option value="">{tr('pl_builtin')}</option>
            {recipes.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.data.name}
              </option>
            ))}
          </Select>
          <Checkbox name="actions.writeScript" label={tr('pl_write_script')} />
        </>
      )}
    </>
  );
}
export function OperationForm({
  operation,
  projects,
  recipes,
  assets = [],
  channels,
  run,
  close,
}: {
  operation?: Operation;
  projects: Piece[];
  recipes: Recipe[];
  assets?: Asset[];
  channels: Channel[];
  run: PilotRequest;
  close: () => void;
}) {
  const tr = usePilotT(),
    config = operation?.data || defaultPilotConfig,
    tariff = config.ai.tariff;
  const form = useForm({
    defaultValues: {
      ...config,
      recipeId: config.recipeId || '',
      campaignId: config.campaignId || '',
      proposedHour:
        config.learning.proposedHour === null
          ? ''
          : String(config.learning.proposedHour),
      price: tariff ? String(tariff.amountCents / 100) : '',
      currency: tariff?.currency || 'BRL',
      exchange: tariff?.brlPerUnit || 1,
      margin: tariff?.marginPct || 20,
      observed: localInput(
        tariff?.observedAt || new Date().toISOString(),
        config.timezone,
      ),
      expiry: tariff?.validUntil
        ? localInput(tariff.validUntil, config.timezone)
        : '',
      basis: tariff?.basis || '',
      settings: Object.fromEntries(
        config.destinations.map((d) => [
          d.integrationId,
          JSON.stringify(d.settings, null, 2),
        ]),
      ) as Record<string, string>,
    },
  });
  return (
    <PilotFormFrame
      form={form}
      save={async (v) => {
        const {
          price,
          currency,
          exchange,
          margin,
          observed,
          expiry,
          basis,
          proposedHour,
          settings,
          ...base
        } = v;
        const data = pilotConfigSchema.parse({
          ...base,
          recipeId: v.sourceMode === 'POOL' ? null : v.recipeId || null,
          projectIds: v.sourceMode === 'POOL' ? v.projectIds : [],
          assetIds: v.sourceMode === 'POOL' ? [] : v.assetIds,
          actions: { ...base.actions, writeScript: v.sourceMode !== 'POOL' && base.actions.writeScript },
          campaignId: v.campaignId || null,
          hour: Number(v.hour),
          minute: Number(v.minute),
          dailyLimit: Number(v.dailyLimit),
          leadMinutes: Number(v.leadMinutes),
          destinations: (
            form.getValues('destinations') as { integrationId: string }[]
          ).map((d) => ({
            integrationId: d.integrationId,
            settings: (() => {
              try {
                return JSON.parse(settings[d.integrationId] || '{}');
              } catch {
                throw new Error(tr('pl_dest_settings'));
              }
            })(),
          })),
          conditions: {
            ...base.conditions,
            maxDurationSeconds: Number(base.conditions.maxDurationSeconds),
          },
          learning: {
            ...base.learning,
            proposedHour: proposedHour === '' ? null : Number(proposedHour),
          },
          ai: {
            ...base.ai,
            tariff:
              base.ai.enabled || base.actions.writeScript
                ? {
                    amountCents: cents(price),
                    currency,
                    brlPerUnit: Number(exchange),
                    marginPct: Number(margin),
                    observedAt: iso(observed, v.timezone),
                    validUntil: iso(expiry, v.timezone),
                    basis,
                  }
                : null,
          },
        });
        await run(
          '/operations' + (operation ? '/' + operation.id : ''),
          operation ? 'PUT' : 'POST',
          { data, ...(operation ? { revision: operation.revision } : {}) },
        );
        close();
      }}
    >
      <Input name="name" label={tr('pl_name')} maxLength={150} required />
      <PilotModeSelect name="mode" />
      <p>{tr('pl_mode_hint')}</p>
      <CampaignChoice />
      <SourceFields recipes={recipes} />
      {form.watch('sourceMode') === 'POOL' ? <ProjectPool projects={projects} /> : <AssetPool assets={assets} />}
      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[12px]">
        <Select name="format" label={tr('pl_format')}>
          {productionFormats.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </Select>
        <Input name="timezone" label={tr('pl_zone')} required maxLength={100} />
        <Input
          name="hour"
          label={tr('pl_hour')}
          type="number"
          min={0}
          max={23}
          required
        />
        <Input
          name="minute"
          label={tr('pl_minute')}
          type="number"
          min={0}
          max={59}
          required
        />
        <Input
          name="dailyLimit"
          label={tr('pl_limit')}
          type="number"
          min={1}
          max={30}
          required
        />
        <Input
          name="leadMinutes"
          label={tr('pl_lead')}
          type="number"
          min={15}
          max={10080}
          required
        />
      </div>
      <p>{tr('pl_trigger_hint')}</p>
      <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[16px]">
        <TriggerFields />
        <fieldset className="border border-newTableBorder rounded-[12px] p-[16px] grid gap-[12px]">
          <legend>→ {tr('pl_conditions')}</legend>
          <Input
            name="conditions.maxDurationSeconds"
            label={tr('pl_duration')}
            type="number"
            min={1}
            max={180}
          />
          <Checkbox name="conditions.requireSources" label={tr('pl_sources')} />
          <Checkbox
            name="conditions.requireConfirmedProduct"
            label={tr('pl_products')}
          />
        </fieldset>
        <fieldset className="border border-newTableBorder rounded-[12px] p-[16px] grid gap-[12px]">
          <legend>→ {tr('pl_quality')}</legend>
          <p>
            {tr('pl_technical')} · {tr('pl_visual_check')} ·{' '}
            {tr('pl_editorial')} · {tr('pl_commercial')}
          </p>
          <Checkbox name="actions.export" label={tr('pl_export')} />
          <Checkbox name="actions.calendar" label={tr('pl_calendar')} />
          <Checkbox name="actions.publish" label={tr('pl_publish')} />
        </fieldset>
      </div>
      <p>{tr('pl_quality_hint')}</p>
      <p>{tr('pl_publish_hint')}</p>
      <DestinationList channels={channels} />
      <details>
        <summary className="cursor-pointer">{tr('pl_ai')}</summary>
        <div className="grid gap-[12px] mt-[12px]">
          <Checkbox name="ai.enabled" label={tr('pl_ai_enable')} />
          <p>{tr('pl_ai_hint')}</p>
          <a className="underline" href="/settings/ai/llm-providers">
            {tr('pl_ai_settings')}
          </a>
          <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[12px]">
            <Input
              name="ai.provider"
              label={tr('pl_provider')}
              maxLength={100}
            />
            <Input name="ai.version" label={tr('pl_version')} maxLength={30} />
            <Input name="ai.model" label={tr('pl_model')} maxLength={200} />
            <Input name="price" label={tr('pl_tariff')} inputMode="decimal" />
            <Select name="currency" label={tr('pl_currency')}>
              <option>BRL</option>
              <option>USD</option>
            </Select>
            <Input
              name="exchange"
              label={tr('pl_fx')}
              type="number"
              min={0.001}
              max={1000}
              step=".001"
            />
            <Input
              name="margin"
              label={tr('pl_margin')}
              type="number"
              min={0}
              max={100}
            />
            <Input
              name="observed"
              label={tr('pl_observed')}
              type="datetime-local"
            />
            <Input
              name="expiry"
              label={tr('pl_expiry')}
              type="datetime-local"
            />
          </div>
          <Textarea name="basis" label={tr('pl_basis')} maxLength={1000} />
        </div>
      </details>
      <details>
        <summary className="cursor-pointer">{tr('pl_learning')}</summary>
        <div className="grid gap-[12px] mt-[12px]">
          <p>{tr('pl_learning_hint')}</p>
          <Select name="learning.metric" label={tr('pl_metric')}>
            {['views', 'likes', 'comments', 'shares', 'saves', 'clicks'].map(
              (metric) => (
                <option key={metric}>{metric}</option>
              ),
            )}
          </Select>
          <Textarea
            name="learning.hypothesis"
            label={tr('pl_hypothesis')}
            maxLength={1000}
          />
          <Input
            name="proposedHour"
            label={tr('pl_proposed_hour')}
            type="number"
            min={0}
            max={23}
          />
        </div>
      </details>
    </PilotFormFrame>
  );
}
export function AttestForm({
  execution,
  run,
  close,
}: {
  execution: Run;
  run: PilotRequest;
  close: () => void;
}) {
  const tr = usePilotT(),
    form = useForm({
      defaultValues: {
        technical: false,
        visual: false,
        editorial: false,
        commercial: false,
        note: '',
      },
    });
  return (
    <PilotFormFrame
      form={form}
      save={async (value) => {
        if (
          ![
            value.technical,
            value.visual,
            value.editorial,
            value.commercial,
          ].every(Boolean)
        )
          throw Error(tr('pl_quality_hint'));
        await run('/runs/' + execution.id + '/approve', 'POST', {
          ...value,
          fingerprint: execution.fingerprint,
        });
        close();
      }}
    >
      <p>{tr('pl_quality_hint')}</p>
      {(['technical', 'visual', 'editorial', 'commercial'] as const).map(
        (name) => (
          <Checkbox
            name={name}
            key={name}
            label={
              tr(
                name === 'technical'
                  ? 'pl_technical'
                  : name === 'visual'
                    ? 'pl_visual_check'
                    : name === 'editorial'
                      ? 'pl_editorial'
                      : 'pl_commercial',
              ) +
              ': ' +
              tr('pl_approval_ack')
            }
          />
        ),
      )}
      <Textarea
        name="note"
        label={tr('pl_note')}
        minLength={10}
        maxLength={1500}
        required
      />
    </PilotFormFrame>
  );
}
export function ResumeForm({
  execution,
  run,
  close,
}: {
  execution: Run;
  run: PilotRequest;
  close: () => void;
}) {
  const [time] = useState(() => dayjs().add(2, 'hour').format('YYYY-MM-DDTHH:mm'));
  const tr = usePilotT(),
    form = useForm({
      defaultValues: {
        time,
      },
    });
  return (
    <PilotFormFrame
      form={form}
      save={async (v) => {
        await run('/runs/' + execution.id + '/resume', 'POST', {
          scheduledAt: iso(v.time),
        });
        close();
      }}
    >
      <p>{tr('pl_pause_hint')}</p>
      <Input name="time" label={tr('pl_time')} type="datetime-local" required />
    </PilotFormFrame>
  );
}
export function AbandonForm({
  execution,
  run,
  close,
}: {
  execution: Run;
  run: PilotRequest;
  close: () => void;
}) {
  const tr = usePilotT(),
    form = useForm({ defaultValues: { note: '', checked: false } });
  return (
    <PilotFormFrame
      form={form}
      save={async (v) => {
        if (!v.checked) throw Error(tr('pl_abandon_hint'));
        await run('/runs/' + execution.id + '/abandon', 'POST', v);
        close();
      }}
    >
      <p>{tr('pl_abandon_hint')}</p>
      <Textarea
        name="note"
        label={tr('pl_note')}
        minLength={10}
        maxLength={1500}
        required
      />
      <Checkbox name="checked" label={tr('pl_abandon_ack')} />
    </PilotFormFrame>
  );
}
export function ReconcileForm({
  spend,
  run,
  close,
}: {
  spend: Spend;
  run: PilotRequest;
  close: () => void;
}) {
  const tr = usePilotT(),
    form = useForm({
      defaultValues: { actual: '', receipt: '', note: '', notCharged: false },
    });
  return (
    <PilotFormFrame
      form={form}
      save={async (v) => {
        await run('/spends/' + spend.id + '/reconcile', 'POST', {
          cents: v.notCharged ? 0 : cents(v.actual),
          receipt: v.receipt,
          note: v.note,
          notCharged: v.notCharged,
        });
        close();
      }}
    >
      <p>{tr('pl_reconcile_hint')}</p>
      <Input name="actual" label={tr('pl_actual')} inputMode="decimal" />
      <Checkbox name="notCharged" label={tr('pl_not_charged')} />
      <Input
        name="receipt"
        label={tr('pl_receipt')}
        minLength={3}
        maxLength={200}
        required
      />
      <Textarea
        name="note"
        label={tr('pl_note')}
        minLength={10}
        maxLength={1500}
        required
      />
    </PilotFormFrame>
  );
}
