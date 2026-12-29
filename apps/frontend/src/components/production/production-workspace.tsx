'use client';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { Input } from '@postmill-ai/react/form/input';
import { Select } from '@postmill-ai/react/form/select';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useModals } from '@postmill-ai/frontend/components/layout/new-modal';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';
import {
  RenderWindowFooter,
  useRenderWindow,
  Windowed,
} from '@postmill-ai/frontend/components/ui/render-window';
import { OverflowTabs } from '@postmill-ai/frontend/components/ui/overflow-tabs';
import { useMediaPicker } from '@postmill-ai/frontend/components/media-tools/use-media-picker';
import { useMediaDirectory } from '@postmill-ai/react/helpers/use.media.directory';
import { TeamDesignPreview } from '@postmill-ai/frontend/components/media-tools/designer/design-preview-view';
import { productionFormats } from '@postmill-ai/helpers/organicat/production';
import {
  AssetForm,
  ProjectForm,
  RecipeForm,
  ResetTaskForm,
} from './production.forms';
import { useProductionT } from './production-copy';
import {
  money,
  type Output,
  type Piece,
  type Run,
  type StudioData,
} from './production.types';

export function ProductionWorkspace({ initialSlot }: { initialSlot?: string }) {
  const tr = useProductionT(),
    fetch = useFetch(),
    permissions = usePermissions(),
    modals = useModals(),
    { id } = useParams<{ id: string }>();
  const directory = useMediaDirectory(),
    base = '/production/brands/' + id;
  const [tab, setTab] = useState('board'),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]),
    [batch, setBatch] = useState(false),
    [progress, setProgress] = useState(''),
    stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const canRead =
    permissions.isResolved &&
    permissions.hasPermission('brands', 'read') &&
    permissions.hasPermission('media', 'read');
  const canEdit = permissions.hasPermission('brands', 'update'),
    canProduce = canEdit && permissions.hasPermission('media', 'create');
  const load = useCallback(
    async (url: string): Promise<StudioData> => {
      const response = await fetch(url);
      if (!response.ok) throw Error('studio');
      return response.json();
    },
    [fetch],
  );
  const { data, error, isLoading, mutate } = useSWR<StudioData>(
    canRead ? base : null,
    load,
    {
      revalidateOnFocus: false,
      // L1: poll only while a production task is running.
      refreshInterval: (latest) =>
        latest?.projects.some((piece) =>
          piece.tasks?.some((task) => task.status === 'RUNNING'),
        )
          ? 15000
          : 0,
    },
  );
  const loadSlots = useCallback(
    async (
      url: string,
    ): Promise<{ slots: { id: string; title: string }[] }> => {
      const r = await fetch(url);
      if (!r.ok) throw Error('strategy');
      const data = await r.json();
      return {
        slots: (data.slots || []).filter(
          (slot: { status?: string }) => slot.status === 'APPROVED',
        ),
      };
    },
    [fetch],
  );
  const { data: strategy } = useSWR(
    canRead ? '/research/brands/' + id + '/calendar' : null,
    loadSlots,
    { revalidateOnFocus: false },
  );
  const windowLabels = {
    showing: (shown: number, total: number) =>
      tr('ps_showing') + ' ' + shown + ' ' + tr('ps_of') + ' ' + total,
    more: tr('ps_show_more'),
    less: tr('ps_show_less'),
  };
  const run: Run = async (path, method = 'POST', body, opts) => {
    if (!opts?.quiet) {
      setBusy(true);
      setNotice('');
    }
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
            : tr('ps_error'),
        );
      // Lote/leitura não refazem o estúdio inteiro a cada item (M2).
      if (opts?.refetch !== false) await mutate();
      return payload;
    } catch (e) {
      setNotice((e as Error).message || tr('ps_error'));
      throw e;
    } finally {
      if (!opts?.quiet) setBusy(false);
    }
  };
  // Quadro: filtro memoizado + janela de 30 cards (antes até 300) (M1/M3).
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const filteredProjects = useMemo(() => {
    const q = search.toLowerCase();
    return (data?.projects || []).filter((piece) =>
      piece.data.title.toLowerCase().includes(q),
    );
  }, [data?.projects, search]);
  const boardWindow = useRenderWindow(filteredProjects, 30, search);
  const picker = useMediaPicker({
    title: tr('ps_add_asset'),
    kinds: ['image', 'video', 'audio'],
    requireFile: true,
    multiple: false,
    onConfirm: (items) => {
      const item = items[0];
      if (!item?.fileId || !data) return;
      const asset = data.assets.find((a) => a.fileId === item.fileId);
      modals.openModal({
        title: tr('ps_rights'),
        children: (close) => (
          <AssetForm
            asset={asset}
            file={{ id: item.fileId!, name: item.name || tr('ps_files') }}
            run={run}
            close={close}
          />
        ),
      });
    },
  });
  if (!permissions.isResolved || isLoading) return <LoadingRows />;
  if (!canRead) return <p role="alert">{tr('ps_denied')}</p>;
  if (error || !data)
    return (
      <div role="alert">
        <p>{tr('ps_error')}</p>
        <Button onClick={() => mutate()}>{tr('ps_refresh')}</Button>
      </div>
    );
  const projectForm = (piece?: Piece) =>
    modals.openModal({
      title: piece ? tr('ps_edit') : tr('ps_new'),
      size: 'xl',
      children: (close) => (
        <ProjectForm
          piece={piece}
          data={data}
          slots={strategy?.slots || []}
          initialSlot={initialSlot}
          run={run}
          close={close}
        />
      ),
    });
  const review = (piece: Piece, output: Output) =>
    modals.openModal({
      title: tr('ps_review'),
      size: 'xl',
      children: (close) => (
        <OutputReview
          piece={piece}
          output={output}
          base={base}
          run={run}
          close={close}
          canEdit={canEdit}
          canProduce={canProduce}
          canPost={canEdit && permissions.hasPermission('posts', 'create')}
        />
      ),
    });
  return (
    <div className="max-w-[1300px] grid gap-[20px] text-[#17201a]">
      <header>
        <h1 className="text-[26px] font-[700] tracking-[-0.02em] text-[#17201a]">{tr('ps_title')}</h1>
        <p className="text-[#5c6a60]">{tr('ps_intro')}</p>
      </header>
      <p className="text-[13px] text-[#5c6a60]">{tr('ps_key_hint')}</p>
      <p className="text-[13px]">
        {tr('ps_total')}: {money(data.costs.knownCents)} /{' '}
        {data.costs.unknownItems}
      </p>
      <OverflowTabs
        items={['board', 'recipes', 'library'].map((key) => ({
          key,
          label: tr(
            key === 'board'
              ? 'ps_board'
              : key === 'recipes'
                ? 'ps_recipes'
                : 'ps_library',
          ),
        }))}
        activeKey={tab}
        onSelect={setTab}
        variant="outline"
        semantics="nav"
        ariaLabel={tr('ps_title')}
      />
      {notice && (
        <p
          role="status"
          className="border border-[#e3e8e3] rounded-[8px] p-[12px]"
        >
          {notice}
        </p>
      )}
      <p className="text-[13px] text-[#5c6a60]">{tr('ps_read_only')}</p>
      <div className="flex flex-wrap gap-[12px]">
        <Button secondary disabled={busy || batch} onClick={() => mutate()}>
          {tr('ps_refresh')}
        </Button>
        <Link className="underline" href="/files">
          {tr('ps_files')}
        </Link>
        <Link className="underline" href="/media">
          {tr('ps_tools')}
        </Link>
      </div>
      {tab === 'recipes' && (
        <section className="grid gap-[16px]">
          <p>{tr('ps_independent')}</p>
          {canEdit && (
            <Button
              disabled={busy || batch}
              onClick={() =>
                modals.openModal({
                  title: tr('ps_recipes'),
                  size: 'lg',
                  children: (close) => <RecipeForm run={run} close={close} />,
                })
              }
            >
              {tr('ps_recipes')} +
            </Button>
          )}
          {!data.recipes.length && <p>{tr('ps_empty')}</p>}
          <Windowed items={data.recipes} labels={windowLabels}>
            {(visible) =>
              visible.map((recipe) => (
                <article
                  key={recipe.id}
                  className="bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] p-[20px] grid gap-[8px]"
                >
                  <h2 className="font-semibold">
                    {recipe.data.name} · {recipe.revision}
                  </h2>
                  <p>
                    {recipe.data.kind === 'FACELESS'
                      ? tr('ps_faceless')
                      : tr('ps_product')}{' '}
                    · {recipe.data.format}
                  </p>
                  <p>{recipe.data.style}</p>
                  <p>
                    {recipe.data.estimatedCostCents === null
                      ? tr('ps_unknown')
                      : money(recipe.data.estimatedCostCents)}
                  </p>
                  {canEdit && (
                    <Button
                      secondary
                      disabled={busy || batch}
                      onClick={() =>
                        modals.openModal({
                          title: tr('ps_edit'),
                          size: 'lg',
                          children: (close) => (
                            <RecipeForm
                              recipe={recipe}
                              run={run}
                              close={close}
                            />
                          ),
                        })
                      }
                    >
                      {tr('ps_edit')}
                    </Button>
                  )}
                </article>
              ))
            }
          </Windowed>
        </section>
      )}
      {tab === 'library' && (
        <section className="grid gap-[16px]">
          <p>{tr('ps_library_hint')}</p>
          {canEdit && (
            <Button disabled={busy || batch} onClick={picker.open}>
              {tr('ps_add_asset')}
            </Button>
          )}
          {!data.assets.length && <p>{tr('ps_empty')}</p>}
          <Windowed items={data.assets} labels={windowLabels}>
            {(visible) => (
              <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
                {visible.map((asset) => (
                  <article
                    key={asset.id}
                    className="p-[20px] bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] grid gap-[12px]"
                  >
                    <h2>{asset.file?.name || tr('ps_blocked')}</h2>
                    <p
                      className={
                        asset.usable ? 'text-[#17201a]' : 'text-dangerText'
                      }
                    >
                      {asset.usable ? tr('ps_available') : tr('ps_blocked')}
                    </p>
                    <p>{asset.data.note}</p>
                    {asset.data.expiresAt && (
                      <time dateTime={asset.data.expiresAt}>
                        {new Date(asset.data.expiresAt).toLocaleDateString(
                          'pt-BR',
                        )}
                      </time>
                    )}
                    {asset.file?.kind === 'audio' && asset.usable && (
                      <audio
                        controls
                        preload="none"
                        src={directory.set(asset.file.path)}
                      />
                    )}
                    {canEdit && (
                      <Button
                        secondary
                        disabled={busy || batch}
                        onClick={() =>
                          modals.openModal({
                            title: tr('ps_rights'),
                            children: (close) => (
                              <AssetForm
                                asset={asset}
                                file={{
                                  id: asset.fileId,
                                  name: asset.file?.name || tr('ps_files'),
                                }}
                                run={run}
                                close={close}
                              />
                            ),
                          })
                        }
                      >
                        {tr('ps_edit')}
                      </Button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </Windowed>
        </section>
      )}
      {tab === 'board' && (
        <section className="grid gap-[16px]">
          {canEdit && (
            <Button disabled={busy || batch} onClick={() => projectForm()}>
              {tr('ps_new')}
            </Button>
          )}
          <Input
            disableForm
            name="production-search"
            label={tr('ps_search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {canProduce && (
            <div className="flex flex-wrap items-center gap-[12px]">
              <Button
                disabled={!selected.length || busy || batch}
                onClick={async () => {
                  setBatch(true);
                  stop.current = false;
                  let done = 0,
                    failed = 0;
                  // L1: denominator is the eligible (non-paused) selection, and one
                  // piece failing does not abandon the rest of the batch.
                  const eligible = data.projects.filter(
                    (p) => selectedSet.has(p.id) && p.status !== 'PAUSED',
                  );
                  try {
                    for (const piece of eligible) {
                      if (stop.current) break;
                      try {
                        await run(
                          '/projects/' + piece.id + '/build',
                          'POST',
                          {
                            revision: piece.revision,
                            format: piece.data.recipe.format,
                          },
                          { refetch: false, quiet: true },
                        );
                        done++;
                      } catch {
                        failed++;
                      }
                      setProgress(
                        done +
                          failed +
                          ' / ' +
                          eligible.length +
                          (failed
                            ? ' · ' + tr('ps_batch_failed') + ': ' + failed
                            : ''),
                      );
                    }
                    if (failed)
                      setNotice(
                        tr('ps_batch_failed') +
                          ': ' +
                          failed +
                          ' / ' +
                          eligible.length,
                      );
                  } finally {
                    setBatch(false);
                    await mutate().catch(() => undefined);
                  }
                }}
              >
                {tr('ps_build_selected')} ({selected.length})
              </Button>
              {batch && (
                <Button
                  secondary
                  onClick={() => {
                    stop.current = true;
                  }}
                >
                  {tr('ps_batch_stop')}
                </Button>
              )}
              <span role="status">
                {progress && tr('ps_batch_progress') + ': ' + progress}
              </span>
              <p className="text-[13px] text-[#5c6a60]">
                {tr('ps_batch_run')}
              </p>
            </div>
          )}
          {!data.projects.length && <p>{tr('ps_empty')}</p>}
          <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
            {boardWindow.visible.map((piece) => (
              <article
                key={piece.id}
                className="p-[20px] bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] grid gap-[12px]"
              >
                <h2 className="text-[18px] font-semibold">
                  {piece.data.title}
                </h2>
                <p>
                  {piece.status === 'PAUSED' ? tr('ps_paused') : tr('ps_draft')}{' '}
                  · {tr('ps_current')} {piece.revision} ·{' '}
                  {piece.data.scenes.length} {tr('ps_scene')}
                </p>
                <p className="text-[#5c6a60]">{piece.data.goal}</p>
                <p>
                  {piece.data.recipe.estimatedCostCents === null
                    ? tr('ps_unknown')
                    : money(piece.data.recipe.estimatedCostCents)}
                </p>
                {canProduce && (
                  <Checkbox
                    disableForm
                    name={'select-' + piece.id}
                    label={tr('ps_selected')}
                    checked={selectedSet.has(piece.id)}
                    disabled={busy || batch || piece.status === 'PAUSED'}
                    onChange={(e) =>
                      setSelected((v) =>
                        e.target.value
                          ? [...v, piece.id]
                          : v.filter((id) => id !== piece.id),
                      )
                    }
                  />
                )}
                {canEdit && (
                  <div className="flex flex-wrap gap-[8px]">
                    <Button
                      secondary
                      disabled={busy || batch || piece.status === 'PAUSED'}
                      onClick={() => projectForm(piece)}
                    >
                      {tr('ps_edit')}
                    </Button>
                    <Button
                      secondary
                      disabled={busy || batch}
                      onClick={() =>
                        void run('/projects/' + piece.id + '/status', 'PUT', {
                          revision: piece.revision,
                          status:
                            piece.status === 'PAUSED' ? 'DRAFT' : 'PAUSED',
                        }).catch(() => undefined)
                      }
                    >
                      {piece.status === 'PAUSED'
                        ? tr('ps_resume')
                        : tr('ps_pause')}
                    </Button>
                  </div>
                )}
                {canProduce && piece.status !== 'PAUSED' && (
                  <PieceActions
                    piece={piece}
                    run={run}
                    disabled={busy || batch}
                  />
                )}
                <Windowed
                  items={piece.outputs}
                  pageSize={10}
                  labels={windowLabels}
                >
                  {(visibleOutputs) =>
                    visibleOutputs.map((output) => (
                      <div
                        key={output.id}
                        className="border-t border-[#e3e8e3] pt-[8px] grid gap-[8px]"
                      >
                        <p>
                          {output.format} ·{' '}
                          {output.projectRevision === piece.revision
                            ? tr('ps_current')
                            : tr('ps_old')}{' '}
                          {output.projectRevision}
                        </p>
                        <div className="flex flex-wrap gap-[12px]">
                          {output.designId && (
                            <Link
                              className="underline"
                              href={
                                '/media/designer?designId=' + output.designId
                              }
                            >
                              {tr('ps_editor')}
                            </Link>
                          )}
                          {output.projectRevision === piece.revision && (
                            <Button
                              secondary
                              disabled={busy || batch}
                              onClick={() => review(piece, output)}
                            >
                              {tr('ps_review')}
                            </Button>
                          )}
                          {output.postId && (
                            <Link href="/posts" className="underline">
                              {tr('ps_open_calendar')}
                            </Link>
                          )}
                        </div>
                      </div>
                    ))
                  }
                </Windowed>
                {!!piece.tasks.length && (
                  <details>
                    <summary className="cursor-pointer">
                      {tr('ps_history')}
                    </summary>
                    <Windowed
                      items={piece.tasks}
                      pageSize={20}
                      labels={windowLabels}
                    >
                      {(visibleTasks) => (
                        <ul className="grid gap-[8px] mt-[12px]">
                          {visibleTasks.map((task) => (
                            <li key={task.id} className="text-[13px]">
                              <p>
                                {task.key.split(':')[0]} ·{' '}
                                {task.status === 'DONE'
                                  ? tr('ps_done')
                                  : task.status === 'UNKNOWN'
                                    ? tr('ps_uncertain')
                                    : task.status === 'RESET' ||
                                        task.status === 'RELEASED'
                                      ? tr('ps_reopened')
                                      : tr('ps_running')}
                              </p>
                              {task.result?.fileId && (
                                <>
                                  <p>{task.result.name}</p>
                                  <p>{tr('ps_rights_required')}</p>
                                  {task.result.path && (
                                    <audio
                                      controls
                                      preload="none"
                                      src={directory.set(task.result.path)}
                                    />
                                  )}
                                </>
                              )}
                              {canProduce && task.status === 'UNKNOWN' && (
                                <Button
                                  secondary
                                  disabled={busy || batch}
                                  onClick={() =>
                                    modals.openModal({
                                      title: tr('ps_reset_task'),
                                      children: (close) => (
                                        <ResetTaskForm
                                          piece={piece}
                                          task={task}
                                          run={run}
                                          close={close}
                                        />
                                      ),
                                    })
                                  }
                                >
                                  {tr('ps_reset_task')}
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </Windowed>
                  </details>
                )}
              </article>
            ))}
          </div>
          <RenderWindowFooter
            shown={boardWindow.shown}
            total={boardWindow.total}
            hasMore={boardWindow.hasMore}
            expanded={boardWindow.expanded}
            onMore={boardWindow.showMore}
            onLess={boardWindow.showLess}
            labels={windowLabels}
          />
        </section>
      )}
      {picker.element}
    </div>
  );
}

function PieceActions({
  piece,
  run,
  disabled,
}: {
  piece: Piece;
  run: Run;
  disabled: boolean;
}) {
  const tr = useProductionT(),
    [format, setFormat] = useState<string>(piece.data.recipe.format),
    [scene, setScene] = useState(piece.data.scenes[0]?.id || ''),
    [consent, setConsent] = useState(false);
  return (
    <div className="grid gap-[12px]">
      <Select
        disableForm
        name={'format-' + piece.id}
        label={tr('ps_format')}
        value={format}
        onChange={(e) => setFormat(e.target.value)}
      >
        {productionFormats.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </Select>
      <Button
        disabled={disabled}
        onClick={() =>
          void run('/projects/' + piece.id + '/build', 'POST', {
            revision: piece.revision,
            format,
          }).catch(() => undefined)
        }
      >
        {tr('ps_build')}
      </Button>
      <details>
        <summary className="cursor-pointer">{tr('ps_speech')}</summary>
        <div className="grid gap-[12px] mt-[12px]">
          <p>{tr('ps_cost_warning')}</p>
          <Select
            disableForm
            name={'voice-scene-' + piece.id}
            label={tr('ps_scene')}
            value={scene}
            onChange={(e) => setScene(e.target.value)}
          >
            {piece.data.scenes.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}: {s.narration.slice(0, 80)}
              </option>
            ))}
          </Select>
          <Checkbox
            disableForm
            name={'consent-' + piece.id}
            label={tr('ps_cost_accept')}
            checked={consent}
            onChange={(e) => setConsent(e.target.value)}
          />
          <Button
            disabled={disabled || !consent}
            onClick={() => {
              setConsent(false);
              void run('/projects/' + piece.id + '/speech', 'POST', {
                revision: piece.revision,
                sceneId: scene,
                acceptProviderCost: true,
              }).catch(() => undefined);
            }}
          >
            {tr('ps_speech')}
          </Button>
        </div>
      </details>
    </div>
  );
}

function OutputReview({
  piece,
  output,
  base,
  run,
  close,
  canEdit,
  canProduce,
  canPost,
}: {
  piece: Piece;
  output: Output;
  base: string;
  run: Run;
  close: () => void;
  canEdit: boolean;
  canProduce: boolean;
  canPost: boolean;
}) {
  const tr = useProductionT(),
    fetch = useFetch(),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const path = '/projects/' + piece.id + '/outputs/' + output.id;
  const load = useCallback(
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw Error(
          typeof body.message === 'string' ? body.message : tr('ps_error'),
        );
      }
      return response.json();
    },
    [fetch, tr],
  );
  const { data, error, isLoading, mutate } = useSWR<{
    current: boolean;
    fingerprint: string;
    rendered: boolean;
    caption: string;
    timingReviewRequired: boolean;
  }>(base + path, load, { revalidateOnFocus: false });
  const action = async (suffix: string, body?: unknown, method = 'POST') => {
    setBusy(true);
    setNotice('');
    try {
      const result = await run(
        path + suffix,
        method,
        body,
        method === 'GET' ? { refetch: false } : undefined,
      );
      if (result?.job) setNotice(result.job.status);
      else if (result?.postId) setNotice(tr('ps_calendar_hint'));
      await mutate();
      setConfirmed(false);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-[16px]">
      {isLoading && !data && <p role="status">{tr('ps_loading')}</p>}
      {error && (
        <p role="alert" className="text-dangerText">
          {error.message}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {data && (
        <>
          <p>{data.current ? tr('ps_approved') : tr('ps_stale')}</p>
          {output.designId ? (
            <TeamDesignPreview designId={output.designId} />
          ) : (
            <div className="whitespace-pre-wrap border border-[#e3e8e3] rounded-[8px] p-[16px]">
              {piece.data.scenes.map((s) => s.text || s.narration).join('\n\n')}
            </div>
          )}
          <Button
            secondary
            onClick={() => {
              const blob = new Blob(
                [
                  piece.data.hook,
                  ...piece.data.scenes.map((s) => s.text || s.narration),
                  data.caption,
                ]
                  .filter(Boolean)
                  .map((text) => text + '\n\n'),
                { type: 'text/plain;charset=utf-8' },
              );
              const url = URL.createObjectURL(blob),
                link = document.createElement('a');
              link.href = url;
              link.download = 'roteiro-legenda.txt';
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            {tr('ps_text_export')}
          </Button>
          <h3>{tr('ps_caption')}</h3>
          <p className="whitespace-pre-wrap">{data.caption}</p>
          <p>{tr('ps_timing_hint')}</p>
          {canEdit && (
            <>
              <Checkbox
                disableForm
                name={'approval-' + output.id}
                label={tr('ps_confirm')}
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.value)}
              />
              <Button
                disabled={
                  busy ||
                  !confirmed ||
                  data.timingReviewRequired ||
                  piece.status === 'PAUSED'
                }
                onClick={() =>
                  action('/approve', {
                    reviewed: true,
                    fingerprint: data.fingerprint,
                  })
                }
              >
                {tr('ps_approve')}
              </Button>
            </>
          )}
          {canProduce && (
            <Button
              disabled={busy || !data.current || piece.status === 'PAUSED'}
              onClick={() =>
                action(
                  ['REEL', 'STORY', 'CUT', 'LONG'].includes(output.format)
                    ? '/render-video'
                    : '/render',
                )
              }
            >
              {tr('ps_render')}
            </Button>
          )}
          <Button
            secondary
            disabled={busy}
            onClick={() => action('/progress', undefined, 'GET')}
          >
            {tr('ps_progress')}
          </Button>
          {canPost && (
            <Button
              disabled={
                busy ||
                !data.current ||
                !data.rendered ||
                piece.status === 'PAUSED'
              }
              onClick={() => action('/calendar')}
            >
              {tr('ps_calendar')}
            </Button>
          )}
          <p className="text-[#5c6a60]">{tr('ps_calendar_hint')}</p>
          <Link href="/files" className="underline">
            {tr('ps_download')}
          </Link>
        </>
      )}
      <Button secondary onClick={close}>
        {tr('ps_close')}
      </Button>
    </div>
  );
}
