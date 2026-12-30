'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { parseMoneyCents } from '@postmill-ai/helpers/organicat/money-input';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';

// Produtos (modelo B, pt-BR): catálogo + modelos de vídeo por produto +
// variações com roteiro pronto para avatar/voz BYOK + atribuição de vendas.
// A geração não chama provedor nenhum: entrega roteiro/legenda/link
// rastreado e, se pedido, um rascunho no calendário.

const card =
  'bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] text-[#17201a] p-[20px] mobile:p-[14px] grid gap-[12px]';
const input =
  'w-full border border-[#e3e8e3] rounded-[10px] px-[12px] py-[9px] bg-white text-[#17201a] outline-hidden focus:border-[#3d9a50] text-[14px] min-h-[42px]';
const label = 'grid gap-[5px] text-[13px] font-[600] text-[#3c4a40]';
const btnPrimary =
  'inline-flex items-center justify-center gap-[6px] min-h-[42px] px-[16px] rounded-[999px] bg-[#3d9a50] hover:bg-[#2e7d40] text-white text-[14px] font-[600] disabled:opacity-45 disabled:cursor-not-allowed';
const btnGhost =
  'inline-flex items-center justify-center gap-[6px] min-h-[42px] px-[14px] rounded-[999px] border border-[#cfd6cc] bg-white hover:bg-[#eef1ee] text-[#17201a] text-[14px] font-[500] disabled:opacity-45 disabled:cursor-not-allowed';
const chip =
  'inline-flex items-center rounded-[999px] px-[9px] py-[2px] text-[12px] font-[600]';

const brl = (cents: number | null | undefined) =>
  cents === null || cents === undefined
    ? 'sem preço'
    : (cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });
const pct = (value: number | null | undefined) =>
  value === null || value === undefined
    ? '—'
    : (value * 100).toFixed(1).replace('.', ',') + '%';

const SCRIPT_TYPES: Record<string, string> = {
  OFERTA: 'Oferta',
  DEPOIMENTO: 'Depoimento',
  UNBOXING: 'Unboxing',
  ANTES_DEPOIS: 'Antes e depois',
  TOUR: 'Tour pelo produto',
};
const FORMATS: Record<string, string> = {
  REELS: 'Reels',
  STORIES: 'Stories',
  FEED: 'Feed',
};
const STATUSES: Record<string, string> = {
  ACTIVE: 'Ativo',
  PAUSED: 'Pausado',
  ARCHIVED: 'Arquivado',
};
const AVATAR_PROVIDERS = ['', 'heygen', 'd-id', 'hedra', 'tavus'];
const VOICE_PROVIDERS = ['', 'elevenlabs', 'openai', 'deepgram'];

const PRODUCTS_CSV_TEMPLATE =
  'nome;sku;descricao;preco;url;fotos;beneficios;tags;status\n' +
  'Sérum facial;SER-01;Hidratação diária;49,90;https://sualoja.com.br/serum;https://sualoja.com.br/foto1.jpg|https://sualoja.com.br/foto2.jpg;Hidrata em 7 dias|Não deixa oleoso;skincare|rosto;ativo\n';
const SALES_CSV_TEMPLATE =
  'external_id;valor;utm_content;sku;status;data\n' +
  'pedido-123;49,90;ser-01-avatar-oferta-a1b2c3;SER-01;pago;2026-12-20\n';

interface Brand {
  id: string;
  name?: string | null;
}
interface Template {
  id: string;
  name: string;
  avatarProvider?: string | null;
  avatarId?: string | null;
  voiceProvider?: string | null;
  voiceId?: string | null;
  scriptType: string;
  format: string;
  hook?: string | null;
  scriptTemplate?: string | null;
  cta?: string | null;
  enabled: boolean;
}
interface Product {
  id: string;
  brandId?: string | null;
  name: string;
  sku?: string | null;
  description?: string | null;
  priceCents?: number | null;
  currency: string;
  productUrl?: string | null;
  photos: string[];
  benefits: string[];
  tags: string[];
  status: string;
  templates: Template[];
  generationCount: number;
  totals: { clicks: number; sales: number; revenueCents: number };
}
interface Generation {
  id: string;
  templateId?: string | null;
  postId?: string | null;
  variantKey: string;
  status: string;
  clicks: number;
  sales: number;
  revenueCents: number;
  createdAt: string;
  output?: {
    script?: string;
    caption?: string;
    trackedUrl?: string | null;
    shortUrl?: string | null;
    angleLabel?: string;
    draftPostId?: string | null;
    draftError?: string;
    nextSteps?: string[];
    avatar?: { provider?: string | null; note?: string };
    voice?: { provider?: string | null; note?: string };
  } | null;
}
interface VariantStat {
  generationId: string;
  productId: string;
  templateId: string | null;
  variantKey: string;
  clicks: number;
  sales: number;
  revenueCents: number;
  conversionRate: number | null;
  score: number;
  recommendation?: string;
  reason?: string;
}
interface Stats {
  totals: {
    variants: number;
    clicks: number;
    sales: number;
    revenueCents: number;
    conversionRate: number | null;
  };
  products: {
    productId: string;
    name: string;
    sku: string | null;
    variants: number;
    clicks: number;
    sales: number;
    revenueCents: number;
    conversionRate: number | null;
  }[];
  templates: {
    templateId: string;
    name: string;
    scriptType: string;
    format: string;
    variants: number;
    clicks: number;
    sales: number;
    revenueCents: number;
    conversionRate: number | null;
  }[];
  variants: VariantStat[];
  note: string;
}

const downloadCsv = (filename: string, content: string) => {
  const url = URL.createObjectURL(
    new Blob(['﻿' + content], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const ProductsComponent: React.FC = () => {
  const fetch = useFetch();
  const permissions = usePermissions();
  const canRead =
    permissions.isResolved && permissions.hasPermission('brands', 'read');
  const canEdit = permissions.hasPermission('brands', 'update');

  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [ranking, setRanking] = useState<VariantStat[]>([]);
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null,
  );
  const [form, setForm] = useState<Record<string, string>>({});
  const set =
    (key: string) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setForm((current) => ({ ...current, [key]: e.target.value }));

  const selected = useMemo(
    () => products.find((p) => p.id === selectedId) || null,
    [products, selectedId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productsRes, brandsRes, statsRes, rankingRes] = await Promise.all([
        fetch('/products'),
        fetch('/brands'),
        fetch('/products/stats'),
        fetch('/products/ranking'),
      ]);
      if (!productsRes.ok) throw new Error('products');
      setProducts(await productsRes.json());
      if (brandsRes.ok) setBrands(await brandsRes.json());
      if (statsRes.ok) setStats(await statsRes.json());
      if (rankingRes.ok) setRanking((await rankingRes.json()).ranking || []);
    } catch {
      setError(
        'Não foi possível carregar os produtos. Confira sua conexão e tente de novo.',
      );
    } finally {
      setLoading(false);
    }
  }, [fetch]);

  useEffect(() => {
    if (canRead) load();
    else if (permissions.isResolved) setLoading(false);
  }, [canRead, permissions.isResolved, load]);

  const loadGenerations = useCallback(
    async (productId: string) => {
      const response = await fetch(`/products/${productId}/generations`);
      if (response.ok) setGenerations(await response.json());
    },
    [fetch],
  );

  useEffect(() => {
    if (selectedId) loadGenerations(selectedId);
    else setGenerations([]);
  }, [selectedId, loadGenerations]);

  const run = async (
    key: string,
    path: string,
    method = 'POST',
    body?: unknown,
  ): Promise<Record<string, any> | null> => {
    setBusy(key);
    setNotice('');
    try {
      const response = await fetch(path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          typeof payload.message === 'string'
            ? payload.message
            : 'Não foi possível concluir. Confira os campos e tente de novo.',
        );
      if (typeof payload.message === 'string') setNotice(payload.message);
      await load();
      if (selectedId) await loadGenerations(selectedId);
      return payload;
    } catch (e) {
      setNotice((e as Error).message);
      return null;
    } finally {
      setBusy('');
    }
  };

  const fillProductForm = (product: Product | null) => {
    setForm((current) => ({
      ...current,
      name: product?.name || '',
      sku: product?.sku || '',
      description: product?.description || '',
      price:
        product?.priceCents !== null && product?.priceCents !== undefined
          ? (product.priceCents / 100).toFixed(2).replace('.', ',')
          : '',
      productUrl: product?.productUrl || '',
      photos: (product?.photos || []).join('\n'),
      benefits: (product?.benefits || []).join('\n'),
      tags: (product?.tags || []).join(', '),
      brandId: product?.brandId || '',
      status: product?.status || 'ACTIVE',
    }));
    setShowForm(true);
  };

  const saveProduct = async () => {
    let priceCents: number | null = null;
    try {
      priceCents = form.price ? parseMoneyCents(form.price) : null;
    } catch {
      setNotice('Preço inválido. Use ex.: 49,90.');
      return;
    }
    const body = {
      name: form.name || '',
      sku: form.sku || '',
      description: form.description || '',
      priceCents,
      productUrl: form.productUrl || '',
      photos: (form.photos || '')
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
      benefits: (form.benefits || '')
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
      tags: (form.tags || '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      brandId: form.brandId || null,
      status: form.status || 'ACTIVE',
    };
    const payload = selected
      ? await run('save-product', `/products/${selected.id}`, 'PUT', body)
      : await run('save-product', '/products', 'POST', body);
    if (payload) {
      setShowForm(false);
      if (!selected && payload.id) setSelectedId(payload.id);
      setNotice(selected ? 'Produto atualizado.' : 'Produto criado.');
    }
  };

  const fillTemplateForm = (template: Template | null) => {
    setEditingTemplateId(template?.id || null);
    setForm((current) => ({
      ...current,
      tplName: template?.name || '',
      tplScriptType: template?.scriptType || 'OFERTA',
      tplFormat: template?.format || 'REELS',
      tplAvatarProvider: template?.avatarProvider || '',
      tplAvatarId: template?.avatarId || '',
      tplVoiceProvider: template?.voiceProvider || '',
      tplVoiceId: template?.voiceId || '',
      tplHook: template?.hook || '',
      tplScript: template?.scriptTemplate || '',
      tplCta: template?.cta || '',
      tplEnabled: template ? String(template.enabled) : 'true',
    }));
  };

  const saveTemplate = async () => {
    if (!selected) return;
    const body = {
      name: form.tplName || '',
      scriptType: form.tplScriptType || 'OFERTA',
      format: form.tplFormat || 'REELS',
      avatarProvider: form.tplAvatarProvider || '',
      avatarId: form.tplAvatarId || '',
      voiceProvider: form.tplVoiceProvider || '',
      voiceId: form.tplVoiceId || '',
      hook: form.tplHook || '',
      scriptTemplate: form.tplScript || '',
      cta: form.tplCta || '',
      enabled: form.tplEnabled !== 'false',
    };
    const payload = editingTemplateId
      ? await run(
          'save-template',
          `/products/${selected.id}/templates/${editingTemplateId}`,
          'PUT',
          body,
        )
      : await run(
          'save-template',
          `/products/${selected.id}/templates`,
          'POST',
          body,
        );
    if (payload) {
      fillTemplateForm(null);
      setNotice('Modelo salvo.');
    }
  };

  const readFileInto =
    (key: string) => async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      setForm((current) => ({ ...current, [key]: text }));
    };

  const visible = products.filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    const term = search.trim().toLowerCase();
    return (
      !term ||
      p.name.toLowerCase().includes(term) ||
      (p.sku || '').toLowerCase().includes(term)
    );
  });
  const maxClicks = Math.max(1, ...ranking.map((r) => r.clicks));

  if (permissions.isResolved && !canRead)
    return (
      <div className="p-[24px] mobile:p-[14px]">
        <div className={card}>
          <h1 className="text-[22px] font-[700]">Produtos</h1>
          <p className="text-[#5c6a60]">
            Você não tem permissão para ver produtos nesta organização. Peça a
            um administrador a permissão de marcas (leitura).
          </p>
        </div>
      </div>
    );

  return (
    <div className="grid gap-[16px] p-[24px] mobile:p-[14px] bg-[#f3f5f3] min-h-full">
      <header className="flex flex-wrap items-end justify-between gap-[12px]">
        <div>
          <h1 className="text-[26px] mobile:text-[22px] font-[800] text-[#17201a]">
            Produtos
          </h1>
          <p className="text-[#5c6a60] text-[14px] max-w-[640px]">
            Cadastre produtos, crie modelos de vídeo com seu avatar e voz
            (BYOK), gere variações com roteiro pronto e descubra qual vende.
          </p>
        </div>
        {canEdit && (
          <button
            className={btnPrimary}
            onClick={() => {
              setSelectedId(null);
              fillProductForm(null);
            }}
          >
            + Novo produto
          </button>
        )}
      </header>

      {notice && (
        <div
          role="status"
          className="rounded-[12px] bg-[#e6f3e8] border border-[#bfe0c7] text-[#1e4d2a] px-[14px] py-[10px] text-[14px]"
        >
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-[12px] bg-[#fdecec] border border-[#f3c2c2] text-[#7a1f1f] px-[14px] py-[10px] text-[14px] flex flex-wrap gap-[10px] items-center justify-between">
          <span>{error}</span>
          <button className={btnGhost} onClick={load}>
            Tentar de novo
          </button>
        </div>
      )}

      {stats && (
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-[12px]">
          {[
            ['Produtos', String(products.length)],
            ['Variações', String(stats.totals.variants)],
            ['Cliques', String(stats.totals.clicks)],
            ['Vendas atribuídas', String(stats.totals.sales)],
            ['Receita atribuída', brl(stats.totals.revenueCents)],
          ].map(([title, value]) => (
            <div key={title} className={card + ' !p-[14px] gap-[2px]'}>
              <span className="text-[12px] font-[600] text-[#5c6a60] uppercase tracking-wide">
                {title}
              </span>
              <strong className="text-[20px]">{value}</strong>
            </div>
          ))}
        </section>
      )}

      <section className={card}>
        <div className="flex flex-wrap gap-[10px] items-center">
          <input
            className={input + ' flex-1 min-w-[200px]'}
            placeholder="Buscar por nome ou SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar produtos"
          />
          <select
            className={input + ' w-auto'}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por status"
          >
            <option value="">Todos os status</option>
            {Object.entries(STATUSES).map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </div>
        {loading ? (
          <p className="text-[#5c6a60] py-[24px] text-center">
            Carregando produtos…
          </p>
        ) : visible.length === 0 ? (
          <div className="py-[28px] text-center grid gap-[8px] justify-items-center">
            <strong className="text-[17px]">
              {products.length
                ? 'Nenhum produto neste filtro.'
                : 'Nenhum produto ainda.'}
            </strong>
            <p className="text-[#5c6a60] text-[14px] max-w-[480px]">
              Cadastre o primeiro produto ou importe seu catálogo em CSV para
              gerar vídeos de oferta, depoimento e unboxing.
            </p>
            {canEdit && !products.length && (
              <button
                className={btnPrimary}
                onClick={() => fillProductForm(null)}
              >
                Cadastrar produto
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-[12px]">
            {visible.map((product) => (
              <button
                key={product.id}
                onClick={() => {
                  setSelectedId(product.id);
                  setShowForm(false);
                  fillTemplateForm(null);
                }}
                className={
                  'text-left rounded-[14px] border p-[14px] grid gap-[8px] bg-white hover:border-[#3d9a50] ' +
                  (selectedId === product.id
                    ? 'border-[#3d9a50] ring-2 ring-[#3d9a50]/25'
                    : 'border-[#e3e8e3]')
                }
              >
                {product.photos[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.photos[0]}
                    alt={product.name}
                    className="w-full h-[140px] object-cover rounded-[10px] bg-[#eef1ee]"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-[140px] rounded-[10px] bg-[#e6f3e8] grid place-items-center text-[#2e7d40] font-[700]">
                    {product.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="flex items-start justify-between gap-[8px]">
                  <strong className="text-[16px] leading-tight">
                    {product.name}
                  </strong>
                  <span
                    className={
                      chip +
                      (product.status === 'ACTIVE'
                        ? ' bg-[#e6f3e8] text-[#2e7d40]'
                        : ' bg-[#eef1ee] text-[#5c6a60]')
                    }
                  >
                    {STATUSES[product.status] || product.status}
                  </span>
                </span>
                <span className="text-[13px] text-[#5c6a60]">
                  {product.sku ? `SKU ${product.sku} • ` : ''}
                  {brl(product.priceCents)} • {product.templates.length}{' '}
                  modelo(s) • {product.generationCount} variação(ões)
                </span>
                <span className="text-[13px] text-[#3c4a40]">
                  {product.totals.clicks} cliques • {product.totals.sales}{' '}
                  vendas • {brl(product.totals.revenueCents)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {showForm && canEdit && (
        <section className={card} aria-label="Formulário do produto">
          <h2 className="text-[18px] font-[700]">
            {selected ? `Editar ${selected.name}` : 'Novo produto'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[12px]">
            <label className={label}>
              Nome *
              <input
                className={input}
                value={form.name || ''}
                onChange={set('name')}
                placeholder="Ex.: Sérum facial"
              />
            </label>
            <label className={label}>
              SKU
              <input
                className={input}
                value={form.sku || ''}
                onChange={set('sku')}
                placeholder="Ex.: SER-01"
              />
            </label>
            <label className={label}>
              Preço (R$)
              <input
                className={input}
                value={form.price || ''}
                onChange={set('price')}
                placeholder="49,90"
                inputMode="decimal"
              />
            </label>
            <label className={label}>
              Marca
              <select
                className={input}
                value={form.brandId || ''}
                onChange={set('brandId')}
              >
                <option value="">Sem marca</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name || brand.id}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Link do produto
              <input
                className={input}
                value={form.productUrl || ''}
                onChange={set('productUrl')}
                placeholder="https://sualoja.com.br/produto"
              />
            </label>
            <label className={label}>
              Status
              <select
                className={input}
                value={form.status || 'ACTIVE'}
                onChange={set('status')}
              >
                {Object.entries(STATUSES).map(([value, title]) => (
                  <option key={value} value={value}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            <label className={label + ' md:col-span-2'}>
              Descrição
              <textarea
                className={input}
                rows={3}
                value={form.description || ''}
                onChange={set('description')}
              />
            </label>
            <label className={label}>
              Fotos (uma URL por linha)
              <textarea
                className={input}
                rows={3}
                value={form.photos || ''}
                onChange={set('photos')}
                placeholder="https://…"
              />
            </label>
            <label className={label}>
              Benefícios (um por linha)
              <textarea
                className={input}
                rows={3}
                value={form.benefits || ''}
                onChange={set('benefits')}
                placeholder={'Hidrata em 7 dias\nNão deixa oleoso'}
              />
            </label>
            <label className={label + ' md:col-span-2'}>
              Tags (separadas por vírgula)
              <input
                className={input}
                value={form.tags || ''}
                onChange={set('tags')}
                placeholder="skincare, rosto"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-[10px]">
            <button
              className={btnPrimary}
              disabled={busy === 'save-product'}
              onClick={saveProduct}
            >
              {busy === 'save-product' ? 'Salvando…' : 'Salvar produto'}
            </button>
            <button className={btnGhost} onClick={() => setShowForm(false)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {selected && (
        <section className={card} aria-label="Detalhes do produto">
          <div className="flex flex-wrap items-start justify-between gap-[10px]">
            <div>
              <h2 className="text-[20px] font-[800]">{selected.name}</h2>
              <p className="text-[13px] text-[#5c6a60]">
                {selected.sku ? `SKU ${selected.sku} • ` : ''}
                {brl(selected.priceCents)} • {STATUSES[selected.status]}
                {selected.productUrl ? (
                  <>
                    {' • '}
                    <a
                      className="text-[#2e7d40] underline"
                      href={selected.productUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      abrir link
                    </a>
                  </>
                ) : null}
              </p>
              {selected.description && (
                <p className="text-[14px] mt-[6px] max-w-[720px]">
                  {selected.description}
                </p>
              )}
              {!!selected.benefits.length && (
                <p className="text-[13px] text-[#3c4a40] mt-[6px]">
                  {selected.benefits.map((b) => '• ' + b).join('  ')}
                </p>
              )}
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-[8px]">
                <button
                  className={btnGhost}
                  onClick={() => fillProductForm(selected)}
                >
                  Editar
                </button>
                <button
                  className={btnGhost}
                  disabled={busy === 'delete-product'}
                  onClick={async () => {
                    if (!window.confirm('Excluir ou arquivar este produto?'))
                      return;
                    const payload = await run(
                      'delete-product',
                      `/products/${selected.id}`,
                      'DELETE',
                    );
                    if (payload?.deleted) setSelectedId(null);
                  }}
                >
                  Excluir / arquivar
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-[16px]">
            <div className="grid gap-[12px] content-start">
              <h3 className="text-[16px] font-[700]">Modelos de vídeo</h3>
              {selected.templates.length === 0 && (
                <p className="text-[14px] text-[#5c6a60]">
                  Nenhum modelo ainda. Crie um com seu avatar e voz (BYOK) ou
                  gere direto: usamos um modelo de oferta padrão.
                </p>
              )}
              {selected.templates.map((template) => (
                <div
                  key={template.id}
                  className="rounded-[12px] border border-[#e3e8e3] p-[12px] grid gap-[6px]"
                >
                  <span className="flex flex-wrap items-center justify-between gap-[8px]">
                    <strong>{template.name}</strong>
                    <span
                      className={
                        chip +
                        (template.enabled
                          ? ' bg-[#e6f3e8] text-[#2e7d40]'
                          : ' bg-[#eef1ee] text-[#5c6a60]')
                      }
                    >
                      {template.enabled ? 'Ativo' : 'Desativado'}
                    </span>
                  </span>
                  <span className="text-[13px] text-[#5c6a60]">
                    {SCRIPT_TYPES[template.scriptType] || template.scriptType} •{' '}
                    {FORMATS[template.format] || template.format}
                    {template.avatarProvider
                      ? ` • avatar ${template.avatarProvider}`
                      : ''}
                    {template.voiceProvider
                      ? ` • voz ${template.voiceProvider}`
                      : ''}
                  </span>
                  {canEdit && (
                    <span className="flex flex-wrap gap-[8px]">
                      <button
                        className={btnGhost}
                        onClick={() => fillTemplateForm(template)}
                      >
                        Editar modelo
                      </button>
                      <button
                        className={btnGhost}
                        onClick={() =>
                          run(
                            'delete-template',
                            `/products/${selected.id}/templates/${template.id}`,
                            'DELETE',
                          )
                        }
                      >
                        Excluir / desativar
                      </button>
                    </span>
                  )}
                </div>
              ))}
              {canEdit && (
                <div className="rounded-[12px] bg-[#f7f9f7] border border-[#e3e8e3] p-[14px] grid gap-[10px]">
                  <strong>
                    {editingTemplateId ? 'Editar modelo' : 'Novo modelo'}
                  </strong>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
                    <label className={label}>
                      Nome *
                      <input
                        className={input}
                        value={form.tplName || ''}
                        onChange={set('tplName')}
                        placeholder="Ex.: Avatar oferta"
                      />
                    </label>
                    <label className={label}>
                      Tipo de roteiro
                      <select
                        className={input}
                        value={form.tplScriptType || 'OFERTA'}
                        onChange={set('tplScriptType')}
                      >
                        {Object.entries(SCRIPT_TYPES).map(([value, title]) => (
                          <option key={value} value={value}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      Formato
                      <select
                        className={input}
                        value={form.tplFormat || 'REELS'}
                        onChange={set('tplFormat')}
                      >
                        {Object.entries(FORMATS).map(([value, title]) => (
                          <option key={value} value={value}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      Ativo
                      <select
                        className={input}
                        value={form.tplEnabled || 'true'}
                        onChange={set('tplEnabled')}
                      >
                        <option value="true">Sim</option>
                        <option value="false">Não</option>
                      </select>
                    </label>
                    <label className={label}>
                      Avatar (sua chave BYOK)
                      <select
                        className={input}
                        value={form.tplAvatarProvider || ''}
                        onChange={set('tplAvatarProvider')}
                      >
                        {AVATAR_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p || 'Escolher depois no estúdio'}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      ID do avatar
                      <input
                        className={input}
                        value={form.tplAvatarId || ''}
                        onChange={set('tplAvatarId')}
                        placeholder="ID no provedor"
                      />
                    </label>
                    <label className={label}>
                      Voz (sua chave BYOK)
                      <select
                        className={input}
                        value={form.tplVoiceProvider || ''}
                        onChange={set('tplVoiceProvider')}
                      >
                        {VOICE_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p || 'Escolher depois no estúdio'}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      ID da voz
                      <input
                        className={input}
                        value={form.tplVoiceId || ''}
                        onChange={set('tplVoiceId')}
                        placeholder="ID no provedor"
                      />
                    </label>
                    <label className={label + ' sm:col-span-2'}>
                      Gancho inicial (opcional)
                      <input
                        className={input}
                        value={form.tplHook || ''}
                        onChange={set('tplHook')}
                        placeholder="Ex.: Você ainda sofre com pele ressecada?"
                      />
                    </label>
                    <label className={label + ' sm:col-span-2'}>
                      Roteiro modelo (opcional)
                      <textarea
                        className={input}
                        rows={4}
                        value={form.tplScript || ''}
                        onChange={set('tplScript')}
                        placeholder={
                          'Use {{produto}}, {{preco}}, {{beneficio}}, {{cta}} e {{link}}.'
                        }
                      />
                    </label>
                    <label className={label + ' sm:col-span-2'}>
                      Chamada para ação (CTA)
                      <input
                        className={input}
                        value={form.tplCta || ''}
                        onChange={set('tplCta')}
                        placeholder="Ex.: Garanta o seu — link na bio."
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-[8px]">
                    <button
                      className={btnPrimary}
                      disabled={busy === 'save-template'}
                      onClick={saveTemplate}
                    >
                      {busy === 'save-template' ? 'Salvando…' : 'Salvar modelo'}
                    </button>
                    {editingTemplateId && (
                      <button
                        className={btnGhost}
                        onClick={() => fillTemplateForm(null)}
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-[12px] content-start">
              <h3 className="text-[16px] font-[700]">Gerar variações</h3>
              <p className="text-[13px] text-[#5c6a60]">
                Cada variação ganha roteiro, legenda e link rastreado próprios
                (utm_content). O vídeo é gerado no estúdio/piloto com sua chave
                — nada é cobrado aqui.
              </p>
              {canEdit && (
                <div className="flex flex-wrap items-end gap-[10px]">
                  <label className={label}>
                    Variações por modelo
                    <select
                      className={input}
                      value={form.countPerTemplate || '1'}
                      onChange={set('countPerTemplate')}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-[8px] text-[14px] min-h-[42px]">
                    <input
                      type="checkbox"
                      checked={form.createDrafts !== 'false'}
                      onChange={(e) =>
                        setForm((c) => ({
                          ...c,
                          createDrafts: String(e.target.checked),
                        }))
                      }
                    />
                    Criar rascunho no calendário
                  </label>
                  <button
                    className={btnPrimary}
                    disabled={busy === 'generate'}
                    onClick={() =>
                      run(
                        'generate',
                        `/products/${selected.id}/generate`,
                        'POST',
                        {
                          countPerTemplate: Number(form.countPerTemplate || 1),
                          createDrafts: form.createDrafts !== 'false',
                        },
                      )
                    }
                  >
                    {busy === 'generate' ? 'Gerando…' : 'Gerar variações'}
                  </button>
                </div>
              )}
              {generations.length === 0 ? (
                <p className="text-[14px] text-[#5c6a60]">
                  Nenhuma variação gerada ainda para este produto.
                </p>
              ) : (
                generations.slice(0, 20).map((generation) => (
                  <article
                    key={generation.id}
                    className="rounded-[12px] border border-[#e3e8e3] p-[12px] grid gap-[8px]"
                  >
                    <span className="flex flex-wrap justify-between gap-[8px]">
                      <strong className="text-[14px] break-all">
                        {generation.variantKey}
                      </strong>
                      <span className={chip + ' bg-[#e6f3e8] text-[#2e7d40]'}>
                        {generation.output?.angleLabel || generation.status}
                      </span>
                    </span>
                    <span className="text-[13px] text-[#5c6a60]">
                      {generation.clicks} cliques • {generation.sales} vendas •{' '}
                      {brl(generation.revenueCents)}
                      {generation.postId ? ' • rascunho no calendário' : ''}
                    </span>
                    {generation.output?.draftError && (
                      <span className="text-[13px] text-[#7a1f1f]">
                        {generation.output.draftError}
                      </span>
                    )}
                    {generation.output?.script && (
                      <details>
                        <summary className="cursor-pointer text-[14px] font-[600] text-[#2e7d40]">
                          Ver roteiro e legenda
                        </summary>
                        <pre className="whitespace-pre-wrap text-[13px] bg-[#f7f9f7] rounded-[10px] p-[10px] mt-[8px]">
                          {generation.output.script}
                          {'\n\n--- Legenda ---\n'}
                          {generation.output.caption}
                        </pre>
                        <span className="flex flex-wrap gap-[8px] mt-[8px]">
                          <button
                            className={btnGhost}
                            onClick={() =>
                              navigator.clipboard?.writeText(
                                generation.output?.script || '',
                              )
                            }
                          >
                            Copiar roteiro
                          </button>
                          <button
                            className={btnGhost}
                            onClick={() =>
                              navigator.clipboard?.writeText(
                                generation.output?.caption || '',
                              )
                            }
                          >
                            Copiar legenda
                          </button>
                        </span>
                      </details>
                    )}
                    {(generation.output?.shortUrl ||
                      generation.output?.trackedUrl) && (
                      <a
                        className="text-[13px] text-[#2e7d40] underline break-all"
                        href={
                          generation.output.shortUrl ||
                          generation.output.trackedUrl ||
                          '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        {generation.output.shortUrl ||
                          generation.output.trackedUrl}
                      </a>
                    )}
                    {!!generation.output?.nextSteps?.length && (
                      <ol className="list-decimal ml-[18px] text-[13px] text-[#5c6a60] grid gap-[2px]">
                        {generation.output.nextSteps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {canEdit && (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-[16px]">
          <div className={card}>
            <h2 className="text-[18px] font-[700]">Importar produtos (CSV)</h2>
            <p className="text-[13px] text-[#5c6a60]">
              Atualiza pelo SKU (ou pelo nome, sem SKU). Benefícios, fotos e
              tags separados por <code>|</code> dentro da célula.
            </p>
            <div className="flex flex-wrap gap-[8px] items-center">
              <button
                className={btnGhost}
                onClick={() =>
                  downloadCsv('modelo-produtos.csv', PRODUCTS_CSV_TEMPLATE)
                }
              >
                Baixar modelo CSV
              </button>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Arquivo CSV de produtos"
                onChange={readFileInto('productsCsv')}
                className="text-[13px] max-w-full"
              />
            </div>
            <label className={label}>
              Marca padrão da importação
              <select
                className={input}
                value={form.importBrandId || ''}
                onChange={set('importBrandId')}
              >
                <option value="">Sem marca</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name || brand.id}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              className={input}
              rows={5}
              value={form.productsCsv || ''}
              onChange={set('productsCsv')}
              placeholder="Cole o CSV aqui ou escolha o arquivo acima."
              aria-label="CSV de produtos"
            />
            <button
              className={btnPrimary}
              disabled={busy === 'import-products' || !form.productsCsv}
              onClick={async () => {
                const payload = await run(
                  'import-products',
                  '/products/import-csv',
                  'POST',
                  {
                    csv: form.productsCsv,
                    brandId: form.importBrandId || null,
                  },
                );
                if (payload?.errors?.length)
                  setNotice(
                    payload.message +
                      ' Erros: ' +
                      payload.errors
                        .slice(0, 5)
                        .map((e: any) => `linha ${e.line}: ${e.message}`)
                        .join(' '),
                  );
              }}
            >
              {busy === 'import-products' ? 'Importando…' : 'Importar produtos'}
            </button>
          </div>

          <div className={card}>
            <h2 className="text-[18px] font-[700]">Importar vendas (CSV)</h2>
            <p className="text-[13px] text-[#5c6a60]">
              Atribui pelo <code>utm_content</code> da variação ou pelo SKU.
              Reimportar o mesmo pedido não conta duas vezes; estorno ajusta os
              números.
            </p>
            <div className="flex flex-wrap gap-[8px] items-center">
              <button
                className={btnGhost}
                onClick={() =>
                  downloadCsv('modelo-vendas.csv', SALES_CSV_TEMPLATE)
                }
              >
                Baixar modelo CSV
              </button>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Arquivo CSV de vendas"
                onChange={readFileInto('salesCsv')}
                className="text-[13px] max-w-full"
              />
            </div>
            <label className={label}>
              Origem (ex.: shopify, hotmart, manual)
              <input
                className={input}
                value={form.salesSource || ''}
                onChange={set('salesSource')}
                placeholder="manual-csv"
              />
            </label>
            <textarea
              className={input}
              rows={5}
              value={form.salesCsv || ''}
              onChange={set('salesCsv')}
              placeholder="Cole o CSV de vendas aqui ou escolha o arquivo acima."
              aria-label="CSV de vendas"
            />
            <button
              className={btnPrimary}
              disabled={busy === 'import-sales' || !form.salesCsv}
              onClick={async () => {
                const payload = await run(
                  'import-sales',
                  '/products/sales/import',
                  'POST',
                  {
                    csv: form.salesCsv,
                    source: form.salesSource || 'manual-csv',
                  },
                );
                if (payload?.errors?.length)
                  setNotice(
                    payload.message +
                      ' Erros: ' +
                      payload.errors
                        .slice(0, 5)
                        .map((e: any) => `linha ${e.line}: ${e.message}`)
                        .join(' '),
                  );
              }}
            >
              {busy === 'import-sales'
                ? 'Importando…'
                : 'Importar e atribuir vendas'}
            </button>
          </div>
        </section>
      )}

      <section className={card} aria-label="Resultados e aprendizado do piloto">
        <h2 className="text-[18px] font-[700]">
          Resultados e aprendizado do piloto
        </h2>
        {!stats || stats.variants.length === 0 ? (
          <p className="text-[14px] text-[#5c6a60]">
            Sem variações ainda. Gere variações, publique com o link rastreado e
            importe as vendas: o ranking mostra o que escalar, testar mais ou
            pausar.
          </p>
        ) : (
          <>
            <div className="grid gap-[8px]">
              {ranking.slice(0, 8).map((variant) => (
                <div key={variant.generationId} className="grid gap-[4px]">
                  <span className="flex flex-wrap justify-between gap-[8px] text-[13px]">
                    <strong className="break-all">{variant.variantKey}</strong>
                    <span className="text-[#5c6a60]">
                      {variant.clicks} cliques • {variant.sales} vendas •{' '}
                      {brl(variant.revenueCents)} • conversão{' '}
                      {pct(variant.conversionRate)} • score {variant.score}
                    </span>
                  </span>
                  <span className="h-[10px] rounded-[999px] bg-[#eef1ee] overflow-hidden">
                    <span
                      className="block h-full bg-[#3d9a50] rounded-[999px]"
                      style={{
                        width: `${Math.max(2, (variant.clicks / maxClicks) * 100)}%`,
                      }}
                    />
                  </span>
                  {variant.recommendation && (
                    <span className="text-[13px] text-[#3c4a40]">
                      <strong>
                        {variant.recommendation === 'ESCALAR'
                          ? 'Escalar'
                          : variant.recommendation === 'PAUSAR'
                            ? 'Pausar'
                            : 'Testar mais'}
                        :
                      </strong>{' '}
                      {variant.reason}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] min-w-[640px]">
                <thead>
                  <tr className="text-left text-[#5c6a60] border-b border-[#e3e8e3]">
                    <th className="py-[8px] pr-[10px]">Produto / modelo</th>
                    <th className="py-[8px] pr-[10px]">Variações</th>
                    <th className="py-[8px] pr-[10px]">Cliques</th>
                    <th className="py-[8px] pr-[10px]">Vendas</th>
                    <th className="py-[8px] pr-[10px]">Receita</th>
                    <th className="py-[8px]">Conversão</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.products.map((row) => (
                    <tr
                      key={row.productId}
                      className="border-b border-[#eef1ee]"
                    >
                      <td className="py-[8px] pr-[10px] font-[600]">
                        {row.name}
                        {row.sku ? (
                          <span className="text-[#5c6a60]"> ({row.sku})</span>
                        ) : null}
                      </td>
                      <td className="py-[8px] pr-[10px]">{row.variants}</td>
                      <td className="py-[8px] pr-[10px]">{row.clicks}</td>
                      <td className="py-[8px] pr-[10px]">{row.sales}</td>
                      <td className="py-[8px] pr-[10px]">
                        {brl(row.revenueCents)}
                      </td>
                      <td className="py-[8px]">{pct(row.conversionRate)}</td>
                    </tr>
                  ))}
                  {stats.templates.map((row) => (
                    <tr
                      key={row.templateId}
                      className="border-b border-[#eef1ee] text-[#3c4a40]"
                    >
                      <td className="py-[8px] pr-[10px]">
                        Modelo: {row.name} (
                        {SCRIPT_TYPES[row.scriptType] || row.scriptType} •{' '}
                        {FORMATS[row.format] || row.format})
                      </td>
                      <td className="py-[8px] pr-[10px]">{row.variants}</td>
                      <td className="py-[8px] pr-[10px]">{row.clicks}</td>
                      <td className="py-[8px] pr-[10px]">{row.sales}</td>
                      <td className="py-[8px] pr-[10px]">
                        {brl(row.revenueCents)}
                      </td>
                      <td className="py-[8px]">{pct(row.conversionRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[12px] text-[#8a978d]">{stats.note}</p>
          </>
        )}
      </section>
    </div>
  );
};

export default ProductsComponent;
