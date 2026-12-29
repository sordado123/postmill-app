'use client';
import { useDecisionModal } from '@postmill-ai/frontend/components/layout/new-modal';
import React, { useMemo, useState } from 'react';
import {
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
  type FieldValues,
  type RegisterOptions,
  type UseFormReturn,
} from 'react-hook-form';
import {
  cappedOptions,
  type CappedOption,
} from '@postmill-ai/frontend/components/ui/render-window';
import {
  defaultProductionRecipe,
  emptyProductionScene,
  productionFormats,
  projectSchema,
  recipeSchema,
} from '@postmill-ai/helpers/organicat/production';
import { parseMoneyCents } from '@postmill-ai/helpers/organicat/money-input';
import { friendlyFormError } from '@postmill-ai/helpers/organicat/form-error';
import dayjs from 'dayjs';
import { Button } from '@postmill-ai/react/form/button';
import { Input } from '@postmill-ai/react/form/input';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { Select } from '@postmill-ai/react/form/select';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { useGenerationProviders } from '@postmill-ai/frontend/components/media-tools/designer/panels/generation-provider-picker';
import { useMediaVoices } from '@postmill-ai/frontend/components/media-tools/designer/use-media-voices';
import { MediaVoiceSelect } from '@postmill-ai/frontend/components/media-tools/designer/media-voice-select';
import { useProductionT } from './production-copy';
import type {
  Asset,
  Piece,
  Recipe,
  Run,
  StudioData,
  Task,
} from './production.types';

function Frame<T extends FieldValues>({
  form,
  save,
  children,
}: {
  form: UseFormReturn<T>;
  save: (value: T) => Promise<unknown>;
  children: React.ReactNode;
}) {
  const tr = useProductionT(),
    [error, setError] = useState('');
  return (
    <FormProvider {...form}>
      <form
        className="grid gap-[16px]"
        onSubmit={form.handleSubmit(async (v) => {
          setError('');
          try {
            await save(v);
          } catch (e) {
            setError(friendlyFormError(e, tr('ps_error')));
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
            {tr('ps_save')}
          </Button>
        </fieldset>
      </form>
    </FormProvider>
  );
}
// Select com busca e teto de 50 opções (M3): antes cada cena renderizava
// todos os assets (até ~60 mil <option> no modal). A opção selecionada
// sempre permanece visível.
function CappedSelect({
  name,
  label,
  options,
  noneLabel,
  extraForm,
  disableForm,
  defaultValue,
  onChange,
}: {
  name: string;
  label: string;
  options: CappedOption[];
  noneLabel?: string;
  extraForm?: RegisterOptions;
  disableForm?: boolean;
  defaultValue?: string;
  onChange?: React.ChangeEventHandler<HTMLSelectElement>;
}) {
  const tr = useProductionT(),
    form = useFormContext();
  const watched = useWatch({ control: form.control, name });
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const visible = useMemo(
    () =>
      cappedOptions(
        options,
        query,
        50,
        picked ?? (typeof watched === 'string' ? watched : defaultValue),
      ),
    [options, query, picked, watched, defaultValue],
  );
  return (
    <div className="grid gap-[6px]">
      {options.length > 50 && (
        <Input
          disableForm
          name={name + '-search'}
          label={tr('ps_search_options')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <Select
        name={name}
        label={label}
        extraForm={extraForm}
        disableForm={disableForm}
        defaultValue={defaultValue}
        onChange={(e) => {
          setPicked(e.target.value);
          if (!disableForm)
            form.setValue(
              name,
              extraForm?.setValueAs
                ? extraForm.setValueAs(e.target.value)
                : e.target.value,
              { shouldDirty: true },
            );
          onChange?.(e);
        }}
      >
        {noneLabel !== undefined && <option value="">{noneLabel}</option>}
        {visible.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
function CountInput() {
  const tr = useProductionT(),
    form = useFormContext();
  const slotId = useWatch({ control: form.control, name: 'slotId' });
  return (
    <Input
      name="count"
      disabled={!!slotId}
      label={tr('ps_count')}
      type="number"
      min={1}
      max={30}
      required
    />
  );
}
function RecipeFields({ prefix = '' }: { prefix?: string }) {
  const tr = useProductionT(),
    form = useFormContext();
  const [providerValue, voiceValue] = useWatch({
    control: form.control,
    name: [prefix + 'provider', prefix + 'voice'],
  });
  const provider = String(providerValue || ''),
    voice = String(voiceValue || '');
  const { data: catalog } = useGenerationProviders('tts');
  const { data: voices } = useMediaVoices(provider || undefined, !!provider);
  return (
    <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[12px]">
      <Input
        name={prefix + 'name'}
        label={tr('ps_name')}
        required
        maxLength={100}
      />
      <Select name={prefix + 'kind'} label={tr('ps_kind')}>
        <option value="FACELESS">{tr('ps_faceless')}</option>
        <option value="PRODUCT">{tr('ps_product')}</option>
      </Select>
      <Textarea
        name={prefix + 'style'}
        label={tr('ps_style')}
        maxLength={2000}
      />
      <Textarea
        name={prefix + 'constraints'}
        label={tr('ps_constraints')}
        maxLength={3000}
      />
      <Select
        disableForm
        name={prefix + 'provider'}
        label={tr('ps_provider')}
        value={provider}
        onChange={(e) => {
          form.setValue(prefix + 'provider', e.target.value);
          form.setValue(prefix + 'voice', '');
        }}
      >
        <option value="">{tr('ps_none')}</option>
        {provider &&
          !catalog?.providers.some((p) => p.identifier === provider) && (
            <option value={provider}>{provider}</option>
          )}
        {catalog?.providers.map((p) => (
          <option key={p.identifier} value={p.identifier}>
            {p.name}
          </option>
        ))}
      </Select>
      {provider && voices?.length ? (
        <div>
          <label className="block mb-[6px]">{tr('ps_voice')}</label>
          <MediaVoiceSelect
            voices={voices}
            value={voice}
            onChange={(value) => form.setValue(prefix + 'voice', value)}
            ariaLabel={tr('ps_voice')}
            className="h-[42px] bg-white px-[16px] border border-[#e3e8e3] rounded-[8px]"
          />
        </div>
      ) : (
        <Input name={prefix + 'voice'} label={tr('ps_voice')} maxLength={200} />
      )}

      <Textarea
        name={prefix + 'instructions'}
        label={tr('ps_instructions')}
        maxLength={2000}
      />
      <Input
        name={prefix + 'font'}
        label={tr('ps_font')}
        maxLength={100}
        required
      />
      <Input
        name={prefix + 'foreground'}
        label={tr('ps_foreground')}
        pattern="#[0-9a-fA-F]{6}"
        required
      />
      <Input
        name={prefix + 'background'}
        label={tr('ps_background')}
        pattern="#[0-9a-fA-F]{6}"
        required
      />
      <Input
        name={prefix + 'volume'}
        label={tr('ps_volume')}
        type="number"
        min={0}
        max={1}
        step="0.05"
      />
      <Select name={prefix + 'format'} label={tr('ps_format')}>
        {productionFormats.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </Select>
    </div>
  );
}
export function RecipeForm({
  recipe,
  run,
  close,
}: {
  recipe?: Recipe;
  run: Run;
  close: () => void;
}) {
  const tr = useProductionT(),
    form = useForm({
      defaultValues: {
        ...(recipe?.data || defaultProductionRecipe),
        estimate:
          recipe?.data.estimatedCostCents == null
            ? ''
            : String(recipe.data.estimatedCostCents / 100),
      },
    });
  return (
    <Frame
      form={form}
      save={async ({ estimate, ...v }) => {
        const data = recipeSchema.parse({
          ...v,
          volume: Number(v.volume),
          estimatedCostCents: parseMoneyCents(estimate),
        });
        await run(
          '/recipes' + (recipe ? '/' + recipe.id : ''),
          recipe ? 'PUT' : 'POST',
          { data, ...(recipe ? { revision: recipe.revision } : {}) },
        );
        close();
      }}
    >
      <RecipeFields />
      <Input name="estimate" label={tr('ps_estimate')} inputMode="decimal" />
      <Textarea name="costNote" label={tr('ps_cost_note')} maxLength={500} />
      <p className="text-[#5c6a60]">{tr('ps_cost_warning')}</p>
    </Frame>
  );
}
export function AssetForm({
  asset,
  file,
  run,
  close,
}: {
  asset?: Asset;
  file: { id: string; name: string };
  run: Run;
  close: () => void;
}) {
  const tr = useProductionT(),
    form = useForm({
      defaultValues: {
        rights: asset?.data.rights || 'OWNED',
        note: asset?.data.note || '',
        expiry: asset?.data.expiresAt
          ? dayjs(asset.data.expiresAt).format('YYYY-MM-DDTHH:mm')
          : '',
        active: asset?.data.active ?? true,
      },
    });
  return (
    <Frame
      form={form}
      save={async (v) => {
        await run('/assets', 'PUT', {
          revision: asset?.revision || 0,
          data: {
            fileId: file.id,
            rights: v.rights,
            note: v.note,
            expiresAt: v.expiry ? dayjs(v.expiry).utc().toISOString() : null,
            active: v.active,
          },
        });
        close();
      }}
    >
      <p>{file.name}</p>
      <Select name="rights" label={tr('ps_rights')}>
        <option value="OWNED">{tr('ps_owned')}</option>
        <option value="LICENSED">{tr('ps_licensed')}</option>
      </Select>
      <Textarea
        name="note"
        label={tr('ps_license_note')}
        required
        maxLength={2000}
      />
      <Input name="expiry" label={tr('ps_expiry')} type="datetime-local" />
      <Checkbox name="active" label={tr('ps_active')} />
    </Frame>
  );
}
export function ProjectForm({
  piece,
  data,
  slots,
  initialSlot,
  run,
  close,
}: {
  piece?: Piece;
  data: StudioData;
  slots: { id: string; title: string }[];
  initialSlot?: string;
  run: Run;
  close: () => void;
}) {
  const decision = useDecisionModal();
  const tr = useProductionT(),
    [key] = useState(() => crypto.randomUUID());
  const initialRecipe =
    piece?.data.recipe || data.recipes[0]?.data || defaultProductionRecipe;
  const form = useForm({
    defaultValues: {
      ...(piece?.data || {
        title: slots.find((s) => s.id === initialSlot)?.title || '',
        goal: '',
        hook: '',
        caption: '',
        sources: '',
        recipe: initialRecipe,
        scenes: [emptyProductionScene(crypto.randomUUID())],
      }),
      count: 1,
      titles: '',
      estimate:
        initialRecipe.estimatedCostCents == null
          ? ''
          : String(initialRecipe.estimatedCostCents / 100),
      slotId: initialSlot || '',
    },
  });
  const scenes = useFieldArray({
    control: form.control,
    name: 'scenes',
    keyName: 'fieldId',
  });
  // Total is derived from the watched scenes (frontend low): a separate
  // state copy went stale after append/remove/retime.
  const watchedScenes = useWatch({ control: form.control, name: 'scenes' });
  const total = (watchedScenes || []).reduce(
    (sum, s) => sum + (s?.durationMs || 0),
    0,
  );
  const visualOptions = useMemo(
    () =>
      data.assets
        .filter((a) => a.usable && a.file && a.file.kind !== 'audio')
        .map((a) => ({ value: a.fileId, label: a.file!.name })),
    [data.assets],
  );
  const audioOptions = useMemo(
    () =>
      data.assets
        .filter((a) => a.usable && a.file && a.file.kind === 'audio')
        .map((a) => ({ value: a.fileId, label: a.file!.name })),
    [data.assets],
  );
  const recipeOptions = useMemo(
    () =>
      data.recipes.map((r) => ({
        value: r.id,
        label: r.data.name + ' · ' + r.revision,
      })),
    [data.recipes],
  );
  const slotOptions = useMemo(
    () => slots.map((slot) => ({ value: slot.id, label: slot.title })),
    [slots],
  );
  return (
    <Frame
      form={form}
      save={async ({ count, titles, slotId, estimate, ...values }) => {
        const item = projectSchema.parse({
          ...values,
          recipe: {
            ...values.recipe,
            volume: Number(values.recipe.volume),
            estimatedCostCents: parseMoneyCents(estimate),
          },
        });
        if (piece)
          await run('/projects/' + piece.id, 'PUT', {
            revision: piece.revision,
            data: item,
          });
        else {
          const lines = titles
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
          const items = Array.from({ length: Number(count) }, (_, i) => ({
            ...item,
            title:
              lines[i] ||
              item.title + (Number(count) > 1 ? ' · ' + (i + 1) : ''),
          }));
          await run('/projects', 'POST', {
            key,
            items,
            ...(slotId ? { slotId } : {}),
          });
        }
        close();
      }}
    >
      {!piece && (
        <>
          <CappedSelect
            name="recipeChoice"
            label={tr('ps_recipe')}
            options={recipeOptions}
            noneLabel={tr('ps_recipe')}
            disableForm
            defaultValue={data.recipes[0]?.id || ''}
            onChange={(e) => {
              const recipe = data.recipes.find((r) => r.id === e.target.value);
              if (recipe) {
                form.setValue('recipe', structuredClone(recipe.data));
                form.setValue(
                  'estimate',
                  recipe.data.estimatedCostCents === null
                    ? ''
                    : String(recipe.data.estimatedCostCents / 100),
                );
              }
            }}
          />
          <CappedSelect
            name="slotId"
            label={tr('ps_slot')}
            options={slotOptions}
            noneLabel={tr('ps_manual')}
            onChange={(e) => {
              form.setValue('slotId', e.target.value);
              const slot = slots.find((s) => s.id === e.target.value);
              if (slot) {
                form.setValue('title', slot.title);
                form.setValue('count', 1);
              }
            }}
          />
          <CountInput />
          <Textarea name="titles" label={tr('ps_topics')} maxLength={6000} />
          <p>{tr('ps_batch_hint')}</p>
        </>
      )}
      <Input
        name="title"
        label={tr('ps_piece_title')}
        required
        maxLength={200}
      />
      <Textarea name="goal" label={tr('ps_goal')} maxLength={1000} />
      <Textarea name="hook" label={tr('ps_hook')} maxLength={1500} />
      <Textarea name="caption" label={tr('ps_caption')} maxLength={10000} />
      <Textarea name="sources" label={tr('ps_sources')} maxLength={6000} />
      <details>
        <summary className="cursor-pointer">{tr('ps_recipe')}</summary>
        <p className="my-[12px]">{tr('ps_independent')}</p>
        <RecipeFields prefix="recipe." />
        <Input name="estimate" label={tr('ps_estimate')} inputMode="decimal" />
        <Textarea
          name="recipe.costNote"
          label={tr('ps_cost_note')}
          maxLength={500}
        />
      </details>
      <Button
        type="button"
        secondary
        onClick={async () => {
          // Replacing every scene is destructive: confirm when work exists.
          const hasWork = form
            .getValues('scenes')
            .some((s) => s.narration || s.text || s.direction);
          if (hasWork && !(await decision.open({ title: tr('ps_storyboard') + '?', approveDanger: true }))) return;
          const product = form.getValues('recipe.kind') === 'PRODUCT';
          const directions = product
            ? ([
                'ps_step_product',
                'ps_step_demo',
                'ps_step_evidence',
                'ps_step_cta',
              ] as const)
            : ([
                'ps_step_hook',
                'ps_step_context',
                'ps_step_evidence',
                'ps_step_cta',
              ] as const);
          scenes.replace(
            directions.map((key) => ({
              ...emptyProductionScene(crypto.randomUUID()),
              direction: tr(key),
            })),
          );
        }}
      >
        {tr('ps_storyboard')}
      </Button>
      <p>{tr('ps_timing_hint')}</p>
      <p>
        {tr('ps_duration_limit')} · {(total / 1000).toFixed(1)}s
      </p>
      {scenes.fields.map((scene, i) => (
        <SceneFields
          key={scene.fieldId}
          index={i}
          totalScenes={scenes.fields.length}
          visualOptions={visualOptions}
          audioOptions={audioOptions}
          onMove={(from, to) => scenes.move(from, to)}
          onRemove={(index) => scenes.remove(index)}
          onDurationChange={() => undefined}
        />
      ))}
      <Button
        type="button"
        secondary
        disabled={scenes.fields.length >= 30}
        onClick={() => scenes.append(emptyProductionScene(crypto.randomUUID()))}
      >
        {tr('ps_add_scene')}
      </Button>
    </Frame>
  );
}

// Cada cena assina só os próprios campos (M3): digitar numa cena não
// re-renderiza as outras 29 nem os selects de assets.
function SceneFields({
  index,
  totalScenes,
  visualOptions,
  audioOptions,
  onMove,
  onRemove,
  onDurationChange,
}: {
  index: number;
  totalScenes: number;
  visualOptions: CappedOption[];
  audioOptions: CappedOption[];
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onDurationChange: () => void;
}) {
  const tr = useProductionT(),
    form = useFormContext();
  const i = index;
  const [durationMs, trimMs, audioTrimMs, timing] = useWatch({
    control: form.control,
    name: [
      `scenes.${i}.durationMs`,
      `scenes.${i}.trimMs`,
      `scenes.${i}.audioTrimMs`,
      `scenes.${i}.timing`,
    ],
  });
  return (
    <fieldset className="bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] p-[16px] grid gap-[12px]">
      <legend>
        {tr('ps_scene')} {i + 1}
      </legend>
      <div className="flex gap-[8px]">
        <Button
          type="button"
          secondary
          disabled={i === 0}
          onClick={() => onMove(i, i - 1)}
        >
          {tr('ps_up')}
        </Button>
        <Button
          type="button"
          secondary
          disabled={i === totalScenes - 1}
          onClick={() => onMove(i, i + 1)}
        >
          {tr('ps_down')}
        </Button>
      </div>
      <Textarea
        name={'scenes.' + i + '.narration'}
        label={tr('ps_narration')}
        maxLength={3000}
      />
      <Textarea
        name={'scenes.' + i + '.text'}
        label={tr('ps_screen_text')}
        maxLength={1500}
      />
      <Textarea
        name={'scenes.' + i + '.direction'}
        label={tr('ps_direction')}
        maxLength={1500}
      />
      <Textarea
        name={'scenes.' + i + '.sourceNote'}
        label={tr('ps_source_note')}
        maxLength={2000}
      />
      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[12px]">
        <CappedSelect
          name={'scenes.' + i + '.visualId'}
          label={tr('ps_visual')}
          options={visualOptions}
          noneLabel={tr('ps_none')}
          extraForm={{ setValueAs: (v) => v || null }}
        />
        <CappedSelect
          name={'scenes.' + i + '.audioId'}
          label={tr('ps_audio')}
          options={audioOptions}
          noneLabel={tr('ps_none')}
          extraForm={{ setValueAs: (v) => v || null }}
        />
        <Input
          name={'duration-' + i}
          disableForm
          label={tr('ps_duration')}
          type="number"
          min={0.5}
          max={180}
          step=".1"
          value={Number(durationMs || 0) / 1000}
          onChange={(e) => {
            form.setValue(
              `scenes.${i}.durationMs`,
              Math.round(Number(e.target.value) * 1000),
            );
            form.setValue(`scenes.${i}.timing`, 'ESTIMATED');
            onDurationChange();
          }}
        />
        <Input
          name={'visual-trim-' + i}
          disableForm
          label={tr('ps_trim')}
          type="number"
          min={0}
          max={180}
          step=".1"
          value={Number(trimMs || 0) / 1000}
          onChange={(e) =>
            form.setValue(
              `scenes.${i}.trimMs`,
              Math.round(Number(e.target.value) * 1000),
            )
          }
        />
        <Input
          name={'audio-trim-' + i}
          disableForm
          label={tr('ps_audio_trim')}
          type="number"
          min={0}
          max={180}
          step=".1"
          value={Number(audioTrimMs || 0) / 1000}
          onChange={(e) => {
            form.setValue(
              `scenes.${i}.audioTrimMs`,
              Math.round(Number(e.target.value) * 1000),
            );
            form.setValue(`scenes.${i}.timing`, 'ESTIMATED');
          }}
        />
      </div>
      <Checkbox
        disableForm
        name={'review-' + i}
        label={tr('ps_timing')}
        checked={timing === 'REVIEWED'}
        onChange={(e) =>
          form.setValue(
            `scenes.${i}.timing`,
            e.target.value ? 'REVIEWED' : 'ESTIMATED',
          )
        }
      />
      <div className="flex flex-wrap gap-[8px]">
        <Button
          type="button"
          secondary
          onClick={() => {
            const words = String(form.getValues(`scenes.${i}.narration`) || '')
              .trim()
              .split(/\s+/)
              .filter(Boolean).length;
            form.setValue(
              `scenes.${i}.durationMs`,
              Math.max(1000, Math.ceil(words / 2.3) * 1000),
            );
            form.setValue(`scenes.${i}.timing`, 'ESTIMATED');
            onDurationChange();
          }}
        >
          {tr('ps_retime')}
        </Button>
        <Button
          type="button"
          secondary
          disabled={totalScenes === 1}
          onClick={() => onRemove(i)}
        >
          {tr('ps_remove')}
        </Button>
      </div>
    </fieldset>
  );
}
export function ResetTaskForm({
  piece,
  task,
  run,
  close,
}: {
  piece: Piece;
  task: Task;
  run: Run;
  close: () => void;
}) {
  const tr = useProductionT(),
    form = useForm({
      defaultValues: { note: '', checkedProviderAndFiles: false },
    });
  return (
    <Frame
      form={form}
      save={async (v) => {
        if (!v.checkedProviderAndFiles) throw Error(tr('ps_reset_hint'));
        await run(
          '/projects/' + piece.id + '/tasks/' + task.id + '/reset',
          'POST',
          v,
        );
        close();
      }}
    >
      <p>{tr('ps_reset_hint')}</p>
      <Textarea
        name="note"
        label={tr('ps_note')}
        minLength={10}
        maxLength={1500}
        required
      />
      <Checkbox name="checkedProviderAndFiles" label={tr('ps_reset_ack')} />
    </Frame>
  );
}
