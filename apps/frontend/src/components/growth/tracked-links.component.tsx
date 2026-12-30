'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';
import { TrackedLinkAutoOrgToggle } from './tracked-link-auto-toggle.component';

/**
 * Links rastreáveis (encurtador próprio da Organicat) — modelo B, pt-BR.
 * Lista/busca, criar/editar/ativar/desativar/excluir, copiar, QR Code e
 * estatísticas (por dia, canal e variante). Os provedores BYOK de short-link
 * continuam nas configurações avançadas; aqui é o encurtador da casa.
 */

interface TrackedLink {
  id: string;
  slug: string;
  shortUrl: string;
  targetUrl: string;
  resolvedUrl: string;
  title: string | null;
  channel: string | null;
  postId: string | null;
  variantKey: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  enabled: boolean;
  expired: boolean;
  clickCount: number;
  lastClickedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface LinkList {
  items: TrackedLink[];
  total: number;
  page: number;
  pageSize: number;
}

interface Bucket {
  key: string;
  clicks: number;
}

interface LinkStats {
  days: number;
  truncated: boolean;
  totalLinks: number;
  activeLinks: number;
  totalClicksAllTime: number;
  clicksInPeriod: number;
  botClicksInPeriod: number;
  uniqueVisitorsApprox: number;
  byDay: { date: string; clicks: number; bots: number }[];
  byChannel: Bucket[];
  byVariant: Bucket[];
  byProduct?: Bucket[];
  byPost?: Bucket[];
  byDevice: Bucket[];
  topLinks: (TrackedLink & { clicksInPeriod: number })[];
}

const card =
  'bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] text-[#17201a] p-[20px] grid gap-[12px]';
const row = 'flex flex-wrap items-center gap-[8px]';
const input =
  'border border-[#e3e8e3] rounded-[10px] px-[12px] py-[8px] bg-white text-[#17201a] outline-hidden focus:border-[#3d9a50] w-full min-w-0';
const label = 'grid gap-[4px] text-[13px] font-medium text-[#3d4a40]';
const muted = 'text-[13px] text-[#5c6a60]';
const badge =
  'inline-flex items-center rounded-full px-[8px] py-[2px] text-[12px] font-medium';

const CHANNELS = [
  '', 'instagram', 'facebook', 'threads', 'tiktok', 'youtube', 'linkedin',
  'x', 'whatsapp', 'telegram', 'pinterest', 'google', 'email', 'site',
];
const channelLabel = (channel: string | null) =>
  !channel
    ? 'Sem canal'
    : channel.charAt(0).toUpperCase() + channel.slice(1);

const fmtDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
    : '—';

interface FormState {
  targetUrl: string;
  title: string;
  slug: string;
  channel: string;
  variantKey: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  expiresAt: string;
}
const emptyForm: FormState = {
  targetUrl: '', title: '', slug: '', channel: '', variantKey: '',
  utmSource: '', utmMedium: '', utmCampaign: '', utmContent: '', expiresAt: '',
};

export function TrackedLinks() {
  const fetch = useFetch();
  const permissions = usePermissions();
  const canRead = permissions.isResolved && permissions.hasPermission('posts', 'read');
  const canCreate = permissions.hasPermission('posts', 'create');
  const canEdit = permissions.hasPermission('posts', 'update');
  const canDelete = permissions.hasPermission('posts', 'delete');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [days, setDays] = useState(30);
  const [selectedLink, setSelectedLink] = useState<TrackedLink | null>(null);
  const [notice, setNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TrackedLink | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [confirmDelete, setConfirmDelete] = useState('');
  const [qrLink, setQrLink] = useState<TrackedLink | null>(null);
  const [qrImage, setQrImage] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [searchInput]);

  const load = useCallback(
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('tracked-links');
      return response.json();
    },
    [fetch]
  );

  const listUrl = `/tracked-links?page=${page}&pageSize=20&sort=recent${
    search ? `&search=${encodeURIComponent(search)}` : ''
  }`;
  const {
    data: list,
    error: listError,
    isLoading,
    mutate: mutateList,
  } = useSWR<LinkList>(canRead ? listUrl : null, load, {
    revalidateOnFocus: false,
  });
  const statsUrl = selectedLink
    ? `/tracked-links/${selectedLink.id}/stats?days=${days}`
    : `/tracked-links/stats?days=${days}`;
  const { data: stats, mutate: mutateStats } = useSWR<LinkStats>(
    canRead ? statsUrl : null,
    load,
    { revalidateOnFocus: false }
  );

  const refresh = useCallback(async () => {
    await Promise.all([mutateList(), mutateStats()]);
  }, [mutateList, mutateStats]);

  const run = async (
    key: string,
    url: string,
    method: string,
    body?: unknown,
    success?: string
  ) => {
    setBusy(key);
    setNotice('');
    setErrorNotice('');
    try {
      const response = await fetch(url, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.message === 'string' && payload.message.length <= 500
            ? payload.message
            : 'Não foi possível concluir. Confira os campos e tente de novo.'
        );
      }
      await refresh();
      if (success) setNotice(success);
      return payload;
    } catch (e) {
      setErrorNotice((e as Error).message);
      return null;
    } finally {
      setBusy('');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };
  const openEdit = (link: TrackedLink) => {
    setEditing(link);
    setForm({
      targetUrl: link.targetUrl,
      title: link.title || '',
      slug: link.slug,
      channel: link.channel || '',
      variantKey: link.variantKey || '',
      utmSource: link.utmSource || '',
      utmMedium: link.utmMedium || '',
      utmCampaign: link.utmCampaign || '',
      utmContent: link.utmContent || '',
      expiresAt: link.expiresAt ? link.expiresAt.slice(0, 10) : '',
    });
    setFormOpen(true);
  };

  const submitForm = async () => {
    const body: Record<string, unknown> = {
      targetUrl: form.targetUrl.trim(),
      title: form.title.trim(),
      channel: form.channel,
      variantKey: form.variantKey.trim(),
      utmSource: form.utmSource.trim(),
      utmMedium: form.utmMedium.trim(),
      utmCampaign: form.utmCampaign.trim(),
      utmContent: form.utmContent.trim(),
      expiresAt: form.expiresAt
        ? new Date(`${form.expiresAt}T23:59:59`).toISOString()
        : null,
    };
    if (form.slug.trim()) body.slug = form.slug.trim();
    const result = editing
      ? await run('form', `/tracked-links/${editing.id}`, 'PUT', body, 'Link atualizado.')
      : await run('form', '/tracked-links', 'POST', body, 'Link curto criado. Copie e publique onde quiser.');
    if (result) {
      setFormOpen(false);
      setEditing(null);
      setForm(emptyForm);
    }
  };

  const copy = async (link: TrackedLink) => {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setNotice(`Link copiado: ${link.shortUrl}`);
      setErrorNotice('');
    } catch {
      setErrorNotice(`Não consegui copiar automaticamente. Copie manualmente: ${link.shortUrl}`);
    }
  };

  const openQr = async (link: TrackedLink) => {
    setQrLink(link);
    setQrImage('');
    try {
      const QRCode = (await import('qrcode')).default;
      setQrImage(await QRCode.toDataURL(link.shortUrl, { width: 320, margin: 2 }));
    } catch {
      setErrorNotice('Não foi possível gerar o QR Code deste link.');
    }
  };

  const maxDay = useMemo(
    () => Math.max(1, ...(stats?.byDay || []).map((d) => d.clicks)),
    [stats]
  );
  const totalPages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;

  if (!permissions.isResolved || isLoading) return <LoadingRows />;
  if (!canRead) {
    return (
      <p role="alert" className={muted}>
        Você não tem permissão para ver os links rastreáveis desta organização.
      </p>
    );
  }
  if (listError || !list) {
    return (
      <div role="alert" className="grid gap-[12px]">
        <p>Não foi possível carregar os links. Tente novamente.</p>
        <div>
          <Button onClick={() => mutateList()}>Recarregar</Button>
        </div>
      </div>
    );
  }

  const bucketList = (title: string, buckets: Bucket[] | undefined) => {
    const max = Math.max(1, ...(buckets || []).map((b) => b.clicks));
    return (
      <div className="grid gap-[8px]">
        <h4 className="font-semibold text-[14px]">{title}</h4>
        {!buckets?.length && <p className={muted}>Sem cliques no período.</p>}
        {(buckets || []).slice(0, 8).map((bucket) => (
          <div key={bucket.key} className="grid grid-cols-[110px_1fr_48px] items-center gap-[8px] text-[13px]">
            <span className="truncate" title={bucket.key}>
              {title === 'Por canal' ? channelLabel(bucket.key === 'sem identificação' ? null : bucket.key) : bucket.key}
            </span>
            <span className="h-[10px] rounded-full bg-[#eef3ee] overflow-hidden">
              <span
                className="block h-full rounded-full bg-[#3d9a50]"
                style={{ width: `${Math.max(3, (bucket.clicks / max) * 100)}%` }}
              />
            </span>
            <span className="text-right tabular-nums">{bucket.clicks}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="grid gap-[16px]">
      <div className="flex flex-wrap items-start justify-between gap-[12px]">
        <div>
          <h2 className="text-[20px] font-semibold">Links rastreáveis</h2>
          <p className={muted}>
            Encurtador próprio da Organicat: cada link curto conta os cliques
            por canal, post e variante, com UTM automática. Cole nos posts,
            na bio, em QR Codes e campanhas.
          </p>
        </div>
        {canCreate && <Button onClick={openCreate}>Novo link curto</Button>}
      </div>

      {notice && (
        <p role="status" className="rounded-[10px] bg-[#eaf5ec] border border-[#bfe3c6] px-[12px] py-[8px] text-[13px]">
          {notice}
        </p>
      )}
      {errorNotice && (
        <p role="alert" className="rounded-[10px] bg-[#fdf0f0] border border-[#f3c2c2] px-[12px] py-[8px] text-[13px] text-[#8a2b2b]">
          {errorNotice}
        </p>
      )}

      <TrackedLinkAutoOrgToggle canEdit={canEdit} />

      {/* Estatísticas */}
      <section className={card} aria-label="Estatísticas de cliques">
        <div className="flex flex-wrap items-center justify-between gap-[8px]">
          <h3 className="font-semibold">
            {selectedLink
              ? `Cliques de /l/${selectedLink.slug}`
              : 'Cliques de todos os links'}
          </h3>
          <div className={row}>
            {selectedLink && (
              <Button secondary onClick={() => setSelectedLink(null)}>
                Ver todos
              </Button>
            )}
            {[7, 30, 90].map((option) => (
              <Button
                key={option}
                secondary={days !== option}
                onClick={() => setDays(option)}
              >
                {option} dias
              </Button>
            ))}
          </div>
        </div>
        {!stats ? (
          <p className={muted}>Carregando estatísticas…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-[12px]">
              {[
                ['Cliques no período', stats.clicksInPeriod],
                ['Visitantes (aprox.)', stats.uniqueVisitorsApprox],
                ['Cliques no total', stats.totalClicksAllTime],
                ['Links ativos', `${stats.activeLinks} de ${stats.totalLinks}`],
              ].map(([title, value]) => (
                <div key={title} className="rounded-[12px] bg-[#f6f8f6] border border-[#e3e8e3] p-[12px]">
                  <div className="text-[22px] font-semibold tabular-nums">{value}</div>
                  <div className={muted}>{title}</div>
                </div>
              ))}
            </div>
            <div
              className="flex items-end gap-[3px] h-[110px] overflow-x-auto pb-[2px]"
              role="img"
              aria-label={`Gráfico de cliques por dia nos últimos ${stats.days} dias`}
            >
              {stats.byDay.map((day) => (
                <div
                  key={day.date}
                  className="flex-1 min-w-[6px] rounded-t-[4px] bg-[#3d9a50]"
                  style={{ height: `${Math.max(2, (day.clicks / maxDay) * 100)}%` }}
                  title={`${new Date(`${day.date}T12:00:00`).toLocaleDateString('pt-BR')}: ${day.clicks} clique(s)`}
                />
              ))}
            </div>
            <div className="grid md:grid-cols-3 gap-[16px]">
              {bucketList('Por canal', stats.byChannel)}
              {bucketList('Por variante', stats.byVariant)}
              {bucketList('Por produto', stats.byProduct)}
              {bucketList('Por post', stats.byPost)}
              {bucketList('Por dispositivo', stats.byDevice)}
            </div>
            {stats.botClicksInPeriod > 0 && (
              <p className={muted}>
                {stats.botClicksInPeriod} acesso(s) de robôs/prévias de redes
                sociais foram filtrados e não contam como clique.
              </p>
            )}
            {stats.truncated && (
              <p className={muted}>
                Período com muitos cliques: estatísticas calculadas sobre a
                amostra mais recente.
              </p>
            )}
          </>
        )}
      </section>

      {/* Formulário criar/editar */}
      {formOpen && (
        <section className={card} aria-label={editing ? 'Editar link' : 'Novo link curto'}>
          <h3 className="font-semibold">{editing ? 'Editar link' : 'Novo link curto'}</h3>
          <div className="grid md:grid-cols-2 gap-[12px]">
            <label className={`${label} md:col-span-2`}>
              URL de destino *
              <input
                className={input}
                placeholder="https://sualoja.com.br/produto"
                value={form.targetUrl}
                onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                inputMode="url"
              />
            </label>
            <label className={label}>
              Título (para você identificar)
              <input
                className={input}
                placeholder="Ex.: Promoção de verão"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label className={label}>
              Slug personalizado (opcional)
              <input
                className={input}
                placeholder="Ex.: promo-verao (vazio = automático)"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
              />
            </label>
            <label className={label}>
              Canal
              <select
                className={input}
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
              >
                {CHANNELS.map((channel) => (
                  <option key={channel || 'nenhum'} value={channel}>
                    {channel ? channelLabel(channel) : 'Sem canal específico'}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Variante (teste A/B, opcional)
              <input
                className={input}
                placeholder="Ex.: A ou B"
                value={form.variantKey}
                onChange={(e) => setForm({ ...form, variantKey: e.target.value })}
              />
            </label>
            <label className={label}>
              Expira em (opcional)
              <input
                className={input}
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </label>
          </div>
          <details>
            <summary className="cursor-pointer text-[13px] font-medium text-[#3d4a40]">
              UTMs (preenchidas automaticamente pelo canal; ajuste se quiser)
            </summary>
            <div className="grid md:grid-cols-2 gap-[12px] mt-[12px]">
              {(
                [
                  ['utmSource', 'utm_source', 'Ex.: instagram'],
                  ['utmMedium', 'utm_medium', 'Ex.: social'],
                  ['utmCampaign', 'utm_campaign', 'Ex.: lancamento-verao'],
                  ['utmContent', 'utm_content', 'Ex.: variante-a'],
                ] as const
              ).map(([field, name, placeholder]) => (
                <label key={field} className={label}>
                  {name}
                  <input
                    className={input}
                    placeholder={placeholder}
                    value={form[field]}
                    onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </details>
          <div className={row}>
            <Button
              onClick={submitForm}
              loading={busy === 'form'}
              disabled={!form.targetUrl.trim()}
            >
              {editing ? 'Salvar alterações' : 'Criar link curto'}
            </Button>
            <Button
              secondary
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </section>
      )}

      {/* Lista */}
      <section className={card} aria-label="Seus links">
        <div className="flex flex-wrap items-center justify-between gap-[8px]">
          <h3 className="font-semibold">
            Seus links {list.total > 0 && `(${list.total})`}
          </h3>
          <input
            className={`${input} sm:max-w-[320px]`}
            placeholder="Buscar por slug, título, destino ou campanha…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Buscar links"
          />
        </div>

        {list.items.length === 0 ? (
          <div className="grid gap-[8px] py-[16px] text-center">
            <p className="font-medium">
              {search ? 'Nenhum link encontrado para essa busca.' : 'Você ainda não tem links curtos.'}
            </p>
            <p className={muted}>
              {search
                ? 'Tente outro termo ou limpe a busca.'
                : 'Crie o primeiro link e cole no próximo post, na bio ou num QR Code para começar a medir cliques.'}
            </p>
            {!search && canCreate && (
              <div>
                <Button onClick={openCreate}>Criar meu primeiro link</Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-[12px]">
            {list.items.map((link) => (
              <article
                key={link.id}
                className="rounded-[12px] border border-[#e3e8e3] p-[14px] grid gap-[8px]"
              >
                <div className="flex flex-wrap items-center gap-[8px]">
                  <span className="font-semibold break-all">
                    {link.title || `/l/${link.slug}`}
                  </span>
                  <span
                    className={`${badge} ${
                      link.expired
                        ? 'bg-[#fdf0f0] text-[#8a2b2b]'
                        : link.enabled
                          ? 'bg-[#eaf5ec] text-[#256b35]'
                          : 'bg-[#eef0ee] text-[#5c6a60]'
                    }`}
                  >
                    {link.expired ? 'Expirado' : link.enabled ? 'Ativo' : 'Desativado'}
                  </span>
                  {link.channel && (
                    <span className={`${badge} bg-[#eef3ee] text-[#3d4a40]`}>
                      {channelLabel(link.channel)}
                    </span>
                  )}
                  {link.variantKey && (
                    <span className={`${badge} bg-[#eef3ee] text-[#3d4a40]`}>
                      Variante {link.variantKey}
                    </span>
                  )}
                  <span className="ml-auto text-[14px] font-semibold tabular-nums">
                    {link.clickCount} clique{link.clickCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid gap-[2px] text-[13px] break-all">
                  <a
                    className="text-[#256b35] font-medium hover:underline"
                    href={link.shortUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {link.shortUrl}
                  </a>
                  <span className={muted}>→ {link.resolvedUrl}</span>
                  <span className={muted}>
                    Criado em {fmtDate(link.createdAt)}
                    {link.lastClickedAt &&
                      ` · último clique em ${fmtDate(link.lastClickedAt)}`}
                    {link.expiresAt && ` · expira em ${fmtDate(link.expiresAt)}`}
                  </span>
                </div>
                <div className={row}>
                  <Button secondary onClick={() => copy(link)}>
                    Copiar link
                  </Button>
                  <Button secondary onClick={() => openQr(link)}>
                    QR Code
                  </Button>
                  <Button secondary onClick={() => setSelectedLink(link)}>
                    Estatísticas
                  </Button>
                  {canEdit && (
                    <Button secondary onClick={() => openEdit(link)}>
                      Editar
                    </Button>
                  )}
                  {canEdit &&
                    (link.enabled ? (
                      <Button
                        secondary
                        loading={busy === `toggle-${link.id}`}
                        onClick={() =>
                          run(
                            `toggle-${link.id}`,
                            `/tracked-links/${link.id}/disable`,
                            'POST',
                            undefined,
                            'Link desativado. Quem clicar verá um aviso de indisponível.'
                          )
                        }
                      >
                        Desativar
                      </Button>
                    ) : (
                      <Button
                        secondary
                        loading={busy === `toggle-${link.id}`}
                        onClick={() =>
                          run(
                            `toggle-${link.id}`,
                            `/tracked-links/${link.id}/enable`,
                            'POST',
                            undefined,
                            'Link reativado.'
                          )
                        }
                      >
                        Reativar
                      </Button>
                    ))}
                  {canDelete &&
                    (confirmDelete === link.id ? (
                      <>
                        <span className="text-[13px] text-[#8a2b2b]">
                          Excluir este link e seu histórico de cliques?
                        </span>
                        <Button
                          danger
                          loading={busy === `delete-${link.id}`}
                          onClick={async () => {
                            const result = await run(
                              `delete-${link.id}`,
                              `/tracked-links/${link.id}`,
                              'DELETE',
                              undefined,
                              'Link excluído.'
                            );
                            if (result) {
                              setConfirmDelete('');
                              if (selectedLink?.id === link.id) setSelectedLink(null);
                            }
                          }}
                        >
                          Sim, excluir
                        </Button>
                        <Button secondary onClick={() => setConfirmDelete('')}>
                          Manter
                        </Button>
                      </>
                    ) : (
                      <Button danger onClick={() => setConfirmDelete(link.id)}>
                        Excluir
                      </Button>
                    ))}
                </div>
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className={`${row} justify-between`}>
            <Button
              secondary
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Anterior
            </Button>
            <span className={muted}>
              Página {page} de {totalPages}
            </span>
            <Button
              secondary
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Próxima
            </Button>
          </div>
        )}
      </section>

      {/* Modal QR */}
      {qrLink && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-[16px]"
          role="dialog"
          aria-modal="true"
          aria-label={`QR Code de ${qrLink.shortUrl}`}
          onClick={() => setQrLink(null)}
        >
          <div
            className="bg-white rounded-[16px] p-[24px] grid gap-[12px] justify-items-center max-w-[360px] w-full text-[#17201a]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold">QR Code do link</h3>
            {qrImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrImage} alt={`QR Code para ${qrLink.shortUrl}`} width={240} height={240} />
            ) : (
              <p className={muted}>Gerando QR Code…</p>
            )}
            <p className="text-[13px] break-all text-center">{qrLink.shortUrl}</p>
            <div className={row}>
              {qrImage && (
                <a
                  className="rounded-[10px] border border-[#e3e8e3] px-[14px] py-[8px] text-[14px] font-medium hover:bg-[#f6f8f6]"
                  href={qrImage}
                  download={`qr-${qrLink.slug}.png`}
                >
                  Baixar PNG
                </a>
              )}
              <Button secondary onClick={() => copy(qrLink)}>
                Copiar link
              </Button>
              <Button onClick={() => setQrLink(null)}>Fechar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TrackedLinks;
