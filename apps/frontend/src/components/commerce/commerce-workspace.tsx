'use client';
import { useDecisionModal } from '@postmill-ai/frontend/components/layout/new-modal';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { useParams } from 'next/navigation';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';
import {
  RenderWindowFooter,
  useRenderWindow,
  Windowed,
} from '@postmill-ai/frontend/components/ui/render-window';
import { parseMoneyCents } from '@postmill-ai/helpers/organicat/money-input';

const card =
  'bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] text-[#17201a] p-[20px] grid gap-[12px]';
const row = 'flex flex-wrap items-center gap-[8px]';
const input =
  'border border-[#e3e8e3] rounded-[10px] px-[12px] py-[8px] bg-white text-[#17201a] outline-hidden focus:border-[#3d9a50] min-w-[160px]';
const brl = (cents: number | null | undefined) =>
  cents === null || cents === undefined
    ? 'sem dados'
    : (cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });
const pct = (value: number | null | undefined) =>
  value === null || value === undefined
    ? 'sem dados'
    : (value * 100).toFixed(1) + '%';
const stages = [
  'NOVO',
  'QUALIFICADO',
  'PROPOSTA',
  'CLIENTE',
  'POS_VENDA',
  'PERDIDO',
];
const stageLabel: Record<string, string> = {
  NOVO: 'Novo',
  QUALIFICADO: 'Qualificado',
  PROPOSTA: 'Proposta',
  CLIENTE: 'Cliente',
  POS_VENDA: 'Pós-venda',
  PERDIDO: 'Perdido',
};
const intentLabel: Record<string, string> = {
  COMPRA: 'Compra',
  PRECO: 'Preço',
  SUPORTE: 'Suporte',
  RECLAMACAO: 'Reclamação',
  AGENDAMENTO: 'Agendamento',
  ELOGIO: 'Elogio',
  SPAM: 'Spam',
  OUTRO: 'Outro',
};

// Workspace payload shapes (frontend low: typed instead of `any`, so a
// contract change fails at compile time instead of at runtime).
interface Panel {
  contacts: number;
  consented: number;
  revenueCents: number | null;
  refundCents: number | null;
  costsCents: number | null;
  netCents: number | null;
  buyers: number | null;
  repeatRate: number | null;
  pageViews: number | null;
  formSubmits: number | null;
  formConversionRate: number | null;
  funnel: Record<string, number>;
  unavailable: string[];
  truncated: Record<string, boolean>;
  retentionByCohort:
    | {
        cohort: string;
        retained: number;
        buyers: number;
        rate: number | null;
      }[]
    | null;
  experiments: { running: number; total: number };
}
interface Contact {
  optInConfirmedAt?: string | null;
  socialLinked?: boolean;
  id: string;
  name: string;
  email: string | null;
  origin: string;
  consentStatus: string;
  ownerId: string | null;
  stage: string;
  tags: string[];
  revision: number;
  data?: { humanFlag?: unknown; automationNotes?: { note: string }[] } | null;
}
interface Interaction {
  id: string;
  occurredAt: string;
  source: string;
  author: string | null;
  content: string;
  intent: string;
  confidence: number;
  route: string;
  status: string;
  revision?: number;
  aiState?: string | null;
  replyState?: string | null;
  data?: { autoReplyAllowed?: boolean; socialCommentId?: string } | null;
}
interface SalesPageRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  revision: number;
  publicPath: string;
  data?: { utm?: Record<string, string> };
}
interface ExperimentRow {
  id: string;
  name: string;
  status: string;
  revision: number;
  results: {
    variants: {
      label: string;
      conversions: number;
      views: number;
      rate: number | null;
    }[];
    note: string;
    winner: string | null;
  } | null;
}
interface SaleRow {
  id: string;
  source: string;
  externalId: string;
  status: string;
  amountCents: number;
  occurredAt: string;
  contactId: string | null;
}
interface RuleRow {
  id: string;
  priority: number;
  name: string;
  enabled: boolean;
  revision: number;
  data: { trigger: string; action: { type: string; note?: string }; conditions?: { intent?: string; keyword?: string } };
}
interface PortalLinkRow {
  id: string;
  label: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt?: string | null;
  revision?: number;
}
interface WorkspaceData {
  contacts: Contact[];
  interactions: Interaction[];
  pages: SalesPageRow[];
  experiments: ExperimentRow[];
  sales: SaleRow[];
  rules: RuleRow[];
  portalLinks: PortalLinkRow[];
  totals: Record<string, number>;
  truncated: Record<string, boolean>;
  panel: Panel;
  personalization: {
    revision: number;
    data: {
      displayName: string;
      primaryColor: string;
      accentColor: string;
      logoUrl: string;
      portalWelcome: string;
    };
  };
}
interface AgencyData {
  clients: {
    brandId: string;
    name: string;
    contactCount: number;
    openInteractions: number;
    revenueCents: number | null;
    repeatRate: number | null;
  }[];
  totalBrands: number;
  truncatedBrands: boolean;
}
type ListKey =
  | 'contacts'
  | 'interactions'
  | 'pages'
  | 'experiments'
  | 'sales'
  | 'rules'
  | 'portalLinks';

export function CommerceWorkspace() {
  const decision = useDecisionModal();
  const fetch = useFetch(),
    permissions = usePermissions(),
    user = useUser();
  // F8 plan gate (Agência+): consolidated multi-client overview + portal-link
  // creation. Commerce core below (CRM, pages, experiments, sales, rules,
  // personalization) stays on lower tiers; existing portal links stay listed
  // and revocable on any tier. Backend enforces; this only hides/fetches.
  const canAgency = !!user?.tier?.agency;
  const canPortalLink = !!user?.tier?.external_link;
  const { id } = useParams<{ id: string }>();
  const base = '/commerce/brands/' + id;
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const secao = new URLSearchParams(window.location.search).get('secao');
    if (secao) document.getElementById(`secao-${secao}`)?.scrollIntoView({ behavior: 'smooth' });
  }, []);
  // Busy is per action path (frontend low): one mutation no longer
  // disables every button on the page.
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);
  const setBusyKey = (key: string, on: boolean) =>
    setBusyKeys((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  const [qr, setQr] = useState<Record<string, string>>({});
  const [portalUrl, setPortalUrl] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const set =
    (key: string) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setForm((current) => ({ ...current, [key]: e.target.value }));
  const canRead =
    permissions.isResolved && permissions.hasPermission('brands', 'read');
  const canEdit = permissions.hasPermission('brands', 'update');
  const canReadComments = canEdit && permissions.hasPermission('comments', 'read');
  const canReply = canReadComments && permissions.hasPermission('comments', 'create');
  const load = useCallback(
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw Error('commerce');
      return response.json();
    },
    [fetch],
  );
  const { data, error, isLoading, mutate } = useSWR<WorkspaceData>(
    canRead ? base : null,
    load,
    { revalidateOnFocus: false },
  );
  const { data: agency } = useSWR<AgencyData>(
    canRead && canAgency ? '/commerce/agency' : null,
    load,
    { revalidateOnFocus: false },
  );

  // Auditoria M2: mutação de um item só atualiza a fatia no cache SWR
  // (sem refetch do agregado inteiro); criações/importações seguem com
  // mutate() completo porque mudam vários agregados do painel.
  // Fields cleared after a successful create, so typed values from one
  // section do not persist invisibly in the shared form record.
  const clearOnSuccess: Record<string, string[]> = {
    '/interactions': ['author', 'content'],
    '/contacts': ['contactName', 'contactEmail', 'contactOrigin'],
    '/pages': [
      'pageTitle',
      'pageHeadline',
      'productName',
      'productPrice',
      'utmSource',
      'utmMedium',
      'utmCampaign',
    ],
    '/experiments': ['expName', 'headlineA', 'headlineB'],
    '/sales/import': ['salesCsv'],
    '/rules': ['ruleName'],
    '/portal-links': ['portalLabel'],
  };
  const run = async (
    path: string,
    method = 'POST',
    body?: unknown,
    patch?: (
      current: WorkspaceData,
      payload: Record<string, unknown>,
    ) => WorkspaceData,
  ) => {
    setBusyKey(path, true);
    setNotice('');
    try {
      const response = await fetch(base + path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw Error(
          typeof payload.message === 'string' && payload.message.length <= 500
            ? payload.message
            : 'Não foi possível concluir. Confira os campos e tente de novo.',
        );
      if (patch)
        await mutate(
          (current) => (current ? patch(current, payload) : current),
          { revalidate: false },
        );
      else await mutate();
      const clear = clearOnSuccess[path];
      if (clear)
        setForm((current) => {
          const next = { ...current };
          for (const key of clear) delete next[key];
          return next;
        });
      return payload;
    } catch (e) {
      setNotice((e as Error).message);
      return null;
    } finally {
      setBusyKey(path, false);
    }
  };
  const patchItem =
    <K extends ListKey>(
      key: K,
      id: string,
      changes: (
        item: WorkspaceData[K][number],
      ) => Partial<WorkspaceData[K][number]>,
      panel?: (panel: Panel) => Panel,
    ) =>
    (
      current: WorkspaceData,
      payload: Record<string, unknown>,
    ): WorkspaceData => ({
      ...current,
      [key]: (current[key] as { id: string; revision?: number }[]).map(
        (item) =>
          item.id === id
            ? {
                ...item,
                ...changes(item as WorkspaceData[K][number]),
                revision:
                  typeof payload?.revision === 'number'
                    ? payload.revision
                    : (item.revision ?? 0) + 1,
              }
            : item,
      ),
      ...(panel ? { panel: panel(current.panel) } : {}),
    });
  // Report via authenticated fetch + blob (audit M12): plain anchors hit
  // the frontend origin and 404; useFetch prepends the backend URL.
  const openReport = async (path: string) => {
    setBusyKey(path, true);
    setNotice('');
    try {
      const response = await fetch(base + path);
      if (!response.ok) throw Error('Não foi possível gerar o relatório.');
      const url = URL.createObjectURL(await response.blob());
      window.open(url, '_blank', 'noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusyKey(path, false);
    }
  };
  const exportContact = async (contact: Contact) => {
    const response = await fetch(base + '/contacts/' + contact.id + '/export');
    if (!response.ok) {
      setNotice('Não foi possível exportar o contato.');
      return;
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(await response.json(), null, 2)], {
        type: 'application/json',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'contato-' + contact.id + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // Janelas de renderização (M1): DOM recebe 30 por lista, não 500/100.
  const interactionsWindow = useRenderWindow<Interaction>(
    data?.interactions || [],
  );
  const contactsWindow = useRenderWindow<Contact>(data?.contacts || []);
  const pagesWindow = useRenderWindow<SalesPageRow>(data?.pages || []);
  const salesWindow = useRenderWindow<SaleRow>(data?.sales || [], 20);

  // QR memoizado por URL (M2): mutação que não muda páginas não regenera
  // nada; gera só para as páginas visíveis na janela, em paralelo.
  const qrCache = useRef(new Map<string, string>());
  const visiblePages = pagesWindow.visible;
  useEffect(() => {
    if (!visiblePages.length || typeof window === 'undefined') return;
    let cancelled = false;
    (async () => {
      const wanted = visiblePages.map((page) => {
        const utm = page.data?.utm || {};
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(utm))
          if (value) params.set('utm_' + key, String(value));
        return {
          id: page.id,
          url:
            window.location.origin +
            page.publicPath +
            (params.toString() ? '?' + params.toString() : ''),
        };
      });
      const missing = wanted.filter((w) => !qrCache.current.has(w.url));
      if (missing.length) {
        const QRCode = (await import('qrcode')).default;
        await Promise.all(
          missing.map(async (w) => {
            qrCache.current.set(
              w.url,
              await QRCode.toDataURL(w.url, { width: 180, margin: 1 }),
            );
          }),
        );
      }
      if (cancelled) return;
      setQr((current) => {
        const next = { ...current };
        let changed = false;
        for (const w of wanted) {
          const image = qrCache.current.get(w.url);
          if (image && next[w.id] !== image) {
            next[w.id] = image;
            changed = true;
          }
          if (next[w.id + ':url'] !== w.url) {
            next[w.id + ':url'] = w.url;
            changed = true;
          }
        }
        return changed ? next : current;
      });
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visiblePages]);

  if (!permissions.isResolved || isLoading) return <LoadingRows />;
  if (!canRead)
    return (
      <p role="alert">
        Você não tem permissão para ver comunidade, vendas e agência desta
        marca.
      </p>
    );
  if (error || !data)
    return (
      <div role="alert">
        <p>Não foi possível carregar. Tente novamente.</p>
        <Button onClick={() => mutate()}>Recarregar</Button>
      </div>
    );

  const panel = data.panel;
  const personalization = data.personalization.data;

  return (
    <div className="grid gap-[16px]">
      <div>
        <h2 className="text-[20px]">Comunidade, vendas e agência</h2>
        <p className="text-[13px] text-[#5c6a60]">
          Interações permitidas com intenção classificada, CRM com
          origem/consentimento/responsável/etapa, páginas com
          catálogo/formulário/QR/UTM, testes A/B, vendas importadas manualmente
          e portal do cliente. A classificação local é gratuita. O refinamento com IA usa a chave e o orçamento da organização.
        </p>
      </div>
      {notice && (
        <p role="alert" className="text-dangerText">
          {notice}
        </p>
      )}

      <section className={card} aria-label="Painel consolidado">
        <h3 className="font-semibold">Painel consolidado</h3>
        <div className={row}>
          <span>
            Contatos: {panel.contacts} ({panel.consented} com consentimento)
          </span>
          <span>Receita: {brl(panel.revenueCents)}</span>
          <span>Reembolsos: {brl(panel.refundCents)}</span>
          <span>Custos confirmados: {brl(panel.costsCents)}</span>
          <span>Resultado: {brl(panel.netCents)}</span>
          <span>Compradores: {panel.buyers ?? 'sem dados'}</span>
          <span>Recompra (retenção): {pct(panel.repeatRate)}</span>
          <span>Visitas: {panel.pageViews ?? 'sem dados'}</span>
          <span>
            Formulários: {panel.formSubmits ?? 'sem dados'} (
            {pct(panel.formConversionRate)})
          </span>
          <span>
            Experimentos rodando: {panel.experiments.running}/
            {panel.experiments.total}
          </span>
        </div>
        <div className={row}>
          {stages.map((s) => (
            <span key={s}>
              {stageLabel[s]}: {panel.funnel[s]}
            </span>
          ))}
        </div>
        {!!panel.unavailable.length && (
          <p className="text-[13px]">
            Sem dados (nunca zero): {panel.unavailable.join(', ')}.
          </p>
        )}
        {panel.truncated && Object.values(panel.truncated).some(Boolean) && (
          <p role="alert" className="text-[13px]">
            Amostra parcial: parte dos dados excedeu o limite de leitura; os
            números do painel não são totais.
          </p>
        )}
        {data.truncated && Object.values(data.truncated).some(Boolean) && (
          <p className="text-[13px]">
            Listas parciais (mostrando os mais recentes):{' '}
            {Object.entries(data.truncated)
              .filter(([, v]) => v)
              .map(([k]) => k + ' ' + (data.totals?.[k] ?? ''))
              .join(', ')}{' '}
            no total.
          </p>
        )}
        {!!panel.retentionByCohort?.length && (
          <ul>
            {panel.retentionByCohort.map((c) => (
              <li key={c.cohort}>
                Coorte {c.cohort}: {c.retained}/{c.buyers} retidos (
                {pct(c.rate)})
              </li>
            ))}
          </ul>
        )}
        <div className={row}>
          <Button
            secondary
            disabled={isBusy('/report.html')}
            onClick={() => openReport('/report.html')}
          >
            Relatório imprimível (HTML)
          </Button>
          <Button
            secondary
            disabled={isBusy('/report.pdf')}
            onClick={() => openReport('/report.pdf')}
          >
            Relatório PDF (plano Agência+)
          </Button>
        </div>
      </section>

      <section className={card} aria-label="Caixa unificada">
        <h3 className="font-semibold">Caixa unificada e intenção</h3>
        {canReadComments && (
          <details>
            <summary className="cursor-pointer">Refinamento opcional com IA</summary>
            <p className="text-[#5c6a60]">Confira o texto antes de enviá-lo ao provedor da organização. Cada refinamento pode gerar uma cobrança. A IA não autoriza respostas.</p>
            <div className={row}>
              <input className={input} aria-label="Provedor de IA" placeholder="Provedor configurado" value={form.provider || ''} onChange={set('provider')} />
              <input className={input} aria-label="Versão do provedor" placeholder="Versão" value={form.version ?? 'v1'} onChange={set('version')} />
              <input className={input} aria-label="Modelo de IA" placeholder="Modelo" value={form.model || ''} onChange={set('model')} />
            </div>
          </details>
        )}
        {canEdit && (
          <>
            <div className={row}>
              <Button
                secondary
                disabled={!canReadComments || isBusy('/interactions/sync-social')}
                onClick={() => run('/interactions/sync-social')}
              >
                Unificar comentários das campanhas desta marca
              </Button>
            </div>
            <div className={row}>
              <input
                className={input}
                aria-label="Origem (ex.: instagram)"
                placeholder="Origem (ex.: instagram)"
                value={form.source || ''}
                onChange={set('source')}
              />
              <input
                className={input}
                aria-label="Autor"
                placeholder="Autor"
                value={form.author || ''}
                onChange={set('author')}
              />
              <input
                className={input}
                aria-label="Mensagem permitida"
                placeholder="Mensagem permitida"
                value={form.content || ''}
                onChange={set('content')}
              />
              <label>
                <input
                  type="checkbox"
                  checked={form.permitted === '1'}
                  onChange={(e) =>
                    setForm((c) => ({
                      ...c,
                      permitted: e.target.checked ? '1' : '',
                    }))
                  }
                />{' '}
                Canal permite resposta
              </label>
              <Button
                disabled={isBusy('/interactions') || !form.content}
                onClick={() =>
                  run('/interactions', 'POST', {
                    data: {
                      source: form.source || 'manual',
                      author: form.author || '',
                      content: form.content,
                      permitted: form.permitted === '1',
                      contactId: null,
                      campaignId: null,
                    },
                  })
                }
              >
                Registrar e classificar
              </Button>
            </div>
          </>
        )}
        <ul className="grid gap-[8px]">
          {interactionsWindow.visible.map((item) => (
            <li key={item.id} className={row}>
              <span>
                {new Date(item.occurredAt).toLocaleString('pt-BR')} ·{' '}
                {item.source} · {item.author || 'sem autor'}: “{item.content}”
              </span>
              <span>
                Intenção: {intentLabel[item.intent] || item.intent} ({item.aiState === 'DONE' ? 'IA' : 'sinal heurístico'}) · rota {item.route} · {item.status}
              </span>
              {item.replyState && <span role="status">{item.replyState === 'SENT' ? 'Resposta enviada' : item.replyState === 'SENDING' ? 'Enviando resposta' : 'Envio incerto. Confira na rede antes de responder.'}</span>}
              {item.aiState === 'UNKNOWN' && <span>Resultado de IA incerto. Confira o provedor.</span>}
              {item.aiState === 'REQUESTED' && <span>IA solicitada. Confira o resultado antes de outra ação.</span>}
              {canReadComments && form.provider && form.model && !item.aiState && !item.replyState &&
               item.status === 'OPEN' && !['SUPORTE','SPAM','RECLAMACAO'].includes(item.intent) && (
                <Button secondary disabled={isBusy('/interactions/' + item.id + '/refine')}
                  onClick={() => run('/interactions/' + item.id + '/refine', 'POST', {
                    provider: form.provider, version: form.version ?? 'v1', model: form.model, authorizeCost: true,
                  })}>Autorizar custo e refinar com IA</Button>
              )}
              {canReply && item.data?.socialCommentId && (
                <details>
                  <summary className="cursor-pointer">Vincular autor a contato confirmado</summary>
                  <p>Confira se o perfil pertence ao contato e se ele autorizou respostas públicas. O vínculo substitui o anterior e vale para novos comentários neste canal.</p>
                  <select className={input} aria-label="Contato com duplo consentimento" value={form['contact-' + item.id] || ''} onChange={set('contact-' + item.id)}>
                    <option value="">Escolha o contato confirmado</option>
                    {data.contacts.filter(c => c.optInConfirmedAt && c.consentStatus === 'GRANTED').map(c =>
                      <option key={c.id} value={c.id}>{c.name} · {c.email}</option>)}
                  </select>
                  <Button secondary disabled={!form['contact-' + item.id] || isBusy('/interactions/' + item.id + '/social-consent')}
                    onClick={() => run('/interactions/' + item.id + '/social-consent', 'POST', {
                      identityVerified: true, contactId: form['contact-' + item.id],
                    })}>Confirmei identidade e autorização</Button>
                </details>
              )}
              {canEdit && item.status === 'OPEN' && (
                <Button
                  secondary
                  disabled={isBusy('/interactions/' + item.id + '/status')}
                  onClick={() =>
                    run(
                      '/interactions/' + item.id + '/status',
                      'PUT',
                      { status: 'DONE' },
                      patchItem('interactions', item.id, () => ({
                        status: 'DONE',
                      })),
                    )
                  }
                >
                  Concluir
                </Button>
              )}
            </li>
          ))}
          {!data.interactions.length && <li>Nenhuma interação ainda.</li>}
        </ul>
        <RenderWindowFooter
          shown={interactionsWindow.shown}
          total={interactionsWindow.total}
          hasMore={interactionsWindow.hasMore}
          expanded={interactionsWindow.expanded}
          onMore={interactionsWindow.showMore}
          onLess={interactionsWindow.showLess}
        />
      </section>

      <section className={card} aria-label="CRM">
        <h3 className="font-semibold">
          CRM — origem, consentimento, responsável e etapa
        </h3>
        {canEdit && (
          <div className={row}>
            <input
              className={input}
              aria-label="Nome"
              placeholder="Nome"
              value={form.contactName || ''}
              onChange={set('contactName')}
            />
            <input
              className={input}
              aria-label="E-mail"
              placeholder="E-mail"
              value={form.contactEmail || ''}
              onChange={set('contactEmail')}
            />
            <input
              className={input}
              aria-label="Origem"
              placeholder="Origem"
              value={form.contactOrigin || ''}
              onChange={set('contactOrigin')}
            />
            <select
              aria-label="Consentimento do contato"
              className={input}
              value={form.contactConsent || 'UNKNOWN'}
              onChange={set('contactConsent')}
            >
              <option value="UNKNOWN">Consentimento desconhecido</option>
              <option value="GRANTED">Consentimento concedido</option>
              <option value="REVOKED">Consentimento revogado</option>
            </select>
            <Button
              disabled={isBusy('/contacts') || !form.contactName}
              onClick={() =>
                run('/contacts', 'POST', {
                  data: {
                    name: form.contactName,
                    email: form.contactEmail || '',
                    origin: form.contactOrigin || 'MANUAL',
                    consentStatus: form.contactConsent || 'UNKNOWN',
                    ownerId: null,
                    stage: 'NOVO',
                    tags: [],
                  },
                })
              }
            >
              Criar contato
            </Button>
          </div>
        )}
        <ul className="grid gap-[8px]">
          {contactsWindow.visible.map((contact) => (
            <li key={contact.id} className={row}>
              {canReadComments && contact.socialLinked && (
                <Button secondary disabled={isBusy('/contacts/' + contact.id + '/unlink-social')}
                  onClick={() => run('/contacts/' + contact.id + '/unlink-social')}>Desvincular perfil social</Button>
              )}
              <span>
                {contact.name} {contact.email ? '· ' + contact.email : ''} ·
                origem {contact.origin} · consentimento {contact.consentStatus}{' '}
                · responsável {contact.ownerId || '—'}
                {contact.tags?.length ? ' · ' + contact.tags.join(', ') : ''}
                {contact.data?.humanFlag ? ' · ⚑ atendimento humano' : ''}
                {contact.data?.automationNotes?.length
                  ? ' · nota: ' +
                    contact.data.automationNotes[
                      contact.data.automationNotes.length - 1
                    ].note
                  : ''}
              </span>
              {canEdit && (
                <>
                  <select
                    aria-label={'Etapa de ' + contact.name}
                    className={input}
                    value={contact.stage}
                    onChange={(e) => {
                      const stage = e.target.value;
                      run(
                        '/contacts/' + contact.id,
                        'PUT',
                        { revision: contact.revision, data: { stage } },
                        patchItem(
                          'contacts',
                          contact.id,
                          () => ({ stage }),
                          (panel) => ({
                            ...panel,
                            funnel: {
                              ...panel.funnel,
                              [contact.stage]: Math.max(
                                0,
                                (panel.funnel[contact.stage] || 0) - 1,
                              ),
                              [stage]: (panel.funnel[stage] || 0) + 1,
                            },
                          }),
                        ),
                      );
                    }}
                  >
                    {stages.map((s) => (
                      <option key={s} value={s}>
                        {stageLabel[s]}
                      </option>
                    ))}
                  </select>
                  {contact.consentStatus !== 'REVOKED' ? (
                    <Button
                      secondary
                      disabled={isBusy('/contacts/' + contact.id)}
                      onClick={() =>
                        run(
                          '/contacts/' + contact.id,
                          'PUT',
                          {
                            revision: contact.revision,
                            data: { consentStatus: 'REVOKED' },
                          },
                          patchItem(
                            'contacts',
                            contact.id,
                            () => ({ consentStatus: 'REVOKED' }),
                            (panel) => ({
                              ...panel,
                              consented: Math.max(
                                0,
                                panel.consented -
                                  (contact.consentStatus === 'GRANTED' ? 1 : 0),
                              ),
                            }),
                          ),
                        )
                      }
                    >
                      Revogar consentimento
                    </Button>
                  ) : (
                    <Button
                      secondary
                      disabled={isBusy('/contacts/' + contact.id)}
                      onClick={() =>
                        run(
                          '/contacts/' + contact.id,
                          'PUT',
                          {
                            revision: contact.revision,
                            data: { consentStatus: 'GRANTED' },
                          },
                          patchItem(
                            'contacts',
                            contact.id,
                            () => ({ consentStatus: 'GRANTED' }),
                            (panel) => ({
                              ...panel,
                              consented: panel.consented + 1,
                            }),
                          ),
                        )
                      }
                    >
                      Registrar novo consentimento
                    </Button>
                  )}
                  <Button
                    secondary
                    disabled={isBusy('/contacts/' + contact.id + '/export')}
                    onClick={() => exportContact(contact)}
                  >
                    Exportar dados
                  </Button>
                  <Button
                    secondary
                    disabled={isBusy('/contacts/' + contact.id)}
                    onClick={async () => {
                      if (await decision.open({
                        title: 'Excluir contato',
                        description: 'Excluir este contato e seus dados pessoais? Vendas/interações ficam apenas como agregados sem vínculo.',
                        approveDanger: true,
                      }))
                        run('/contacts/' + contact.id, 'DELETE');
                    }}
                  >
                    Excluir contato
                  </Button>
                </>
              )}
            </li>
          ))}
          {!data.contacts.length && <li>Nenhum contato ainda.</li>}
        </ul>
        <RenderWindowFooter
          shown={contactsWindow.shown}
          total={contactsWindow.total}
          hasMore={contactsWindow.hasMore}
          expanded={contactsWindow.expanded}
          onMore={contactsWindow.showMore}
          onLess={contactsWindow.showLess}
        />
      </section>

      <section className={card} aria-label="Páginas e catálogo">
        <h3 className="font-semibold">
          Páginas, catálogo, formulário, QR e UTM
        </h3>
        {canEdit && (
          <div className={row}>
            <input
              className={input}
              aria-label="Título da página"
              placeholder="Título da página"
              value={form.pageTitle || ''}
              onChange={set('pageTitle')}
            />
            <input
              className={input}
              aria-label="Chamada principal"
              placeholder="Chamada principal"
              value={form.pageHeadline || ''}
              onChange={set('pageHeadline')}
            />
            <input
              className={input}
              aria-label="Produto do catálogo"
              placeholder="Produto do catálogo"
              value={form.productName || ''}
              onChange={set('productName')}
            />
            <input
              className={input}
              aria-label="Preço (R$)"
              placeholder="Preço (R$)"
              inputMode="decimal"
              value={form.productPrice || ''}
              onChange={set('productPrice')}
            />
            <input
              className={input}
              aria-label="UTM source"
              placeholder="UTM source"
              value={form.utmSource || ''}
              onChange={set('utmSource')}
            />
            <input
              className={input}
              aria-label="UTM medium"
              placeholder="UTM medium"
              value={form.utmMedium || ''}
              onChange={set('utmMedium')}
            />
            <input
              className={input}
              aria-label="UTM campaign"
              placeholder="UTM campaign"
              value={form.utmCampaign || ''}
              onChange={set('utmCampaign')}
            />
            <Button
              disabled={isBusy('/pages') || !form.pageTitle}
              onClick={() => {
                try {
                  return run('/pages', 'POST', {
                    data: {
                      slug: '',
                      data: {
                        title: form.pageTitle,
                        headline: form.pageHeadline || '',
                        description: '',
                        catalog: form.productName
                          ? [
                              {
                                id: 'produto-1',
                                name: form.productName,
                                priceCents: parseMoneyCents(
                                  form.productPrice || '',
                                ),
                                url: '',
                                description: '',
                              },
                            ]
                          : [],
                        formFields: [
                          {
                            key: 'nome',
                            label: 'Nome',
                            type: 'text',
                            required: true,
                          },
                          {
                            key: 'email',
                            label: 'E-mail',
                            type: 'email',
                            required: true,
                          },
                        ],
                        collectConsent: true,
                        utm: {
                          ...(form.utmSource ? { source: form.utmSource } : {}),
                          ...(form.utmMedium ? { medium: form.utmMedium } : {}),
                          ...(form.utmCampaign
                            ? { campaign: form.utmCampaign }
                            : {}),
                        },
                      },
                    },
                  });
                } catch (e) {
                  setNotice((e as Error).message);
                }
              }}
            >
              Criar página (rascunho)
            </Button>
          </div>
        )}
        <ul className="grid gap-[12px]">
          {pagesWindow.visible.map((page) => (
            <li key={page.id} className="grid gap-[8px]">
              <div className={row}>
                <span>
                  {page.title} · /{page.slug} · {page.status}
                </span>
                {canEdit &&
                  (page.status !== 'PUBLISHED' ? (
                    <Button
                      secondary
                      disabled={isBusy('/pages/' + page.id + '/status')}
                      onClick={() =>
                        run(
                          '/pages/' + page.id + '/status',
                          'PUT',
                          { status: 'PUBLISHED', revision: page.revision },
                          patchItem('pages', page.id, () => ({
                            status: 'PUBLISHED',
                          })),
                        )
                      }
                    >
                      Publicar
                    </Button>
                  ) : (
                    <Button
                      secondary
                      disabled={isBusy('/pages/' + page.id + '/status')}
                      onClick={() =>
                        run(
                          '/pages/' + page.id + '/status',
                          'PUT',
                          { status: 'ARCHIVED', revision: page.revision },
                          patchItem('pages', page.id, () => ({
                            status: 'ARCHIVED',
                          })),
                        )
                      }
                    >
                      Arquivar
                    </Button>
                  ))}
              </div>
              {qr[page.id + ':url'] && (
                <span className="break-all">{qr[page.id + ':url']}</span>
              )}
              {qr[page.id] && (
                <img
                  src={qr[page.id]}
                  alt={'QR da página ' + page.title}
                  width={180}
                  height={180}
                />
              )}
            </li>
          ))}
          {!data.pages.length && <li>Nenhuma página ainda.</li>}
        </ul>
        <RenderWindowFooter
          shown={pagesWindow.shown}
          total={pagesWindow.total}
          hasMore={pagesWindow.hasMore}
          expanded={pagesWindow.expanded}
          onMore={pagesWindow.showMore}
          onLess={pagesWindow.showLess}
        />
      </section>

      <section className={card} aria-label="Testes A/B">
        <h3 className="font-semibold">Testes A/B</h3>
        {canEdit && (
          <div className={row}>
            <input
              className={input}
              aria-label="Nome do teste"
              placeholder="Nome do teste"
              value={form.expName || ''}
              onChange={set('expName')}
            />
            <select
              aria-label="Página do teste"
              className={input}
              value={form.expPage || ''}
              onChange={set('expPage')}
            >
              <option value="">Sem página</option>
              {data.pages.map((page) => (
                <option key={page.id} value={page.id}>
                  {page.title}
                </option>
              ))}
            </select>
            <input
              className={input}
              aria-label="Chamada A"
              placeholder="Chamada A"
              value={form.headlineA || ''}
              onChange={set('headlineA')}
            />
            <input
              className={input}
              aria-label="Chamada B"
              placeholder="Chamada B"
              value={form.headlineB || ''}
              onChange={set('headlineB')}
            />
            <Button
              disabled={isBusy('/experiments') || !form.expName}
              onClick={() =>
                run('/experiments', 'POST', {
                  data: {
                    name: form.expName,
                    pageId: form.expPage || null,
                    data: {
                      hypothesis: '',
                      variants: [
                        {
                          key: 'a',
                          label: 'A',
                          weight: 50,
                          headline: form.headlineA || '',
                        },
                        {
                          key: 'b',
                          label: 'B',
                          weight: 50,
                          headline: form.headlineB || '',
                        },
                      ],
                    },
                  },
                })
              }
            >
              Criar teste
            </Button>
          </div>
        )}
        <Windowed items={data.experiments}>
          {(visible) => (
            <ul className="grid gap-[8px]">
              {visible.map((exp) => (
                <li key={exp.id} className="grid gap-[4px]">
                  <div className={row}>
                    <span>
                      {exp.name} · {exp.status}
                    </span>
                    {canEdit && exp.status !== 'RUNNING' && (
                      <Button
                        secondary
                        disabled={isBusy('/experiments/' + exp.id + '/status')}
                        onClick={() =>
                          run(
                            '/experiments/' + exp.id + '/status',
                            'PUT',
                            { status: 'RUNNING', revision: exp.revision },
                            patchItem(
                              'experiments',
                              exp.id,
                              () => ({ status: 'RUNNING' }),
                              (panel) => ({
                                ...panel,
                                experiments: {
                                  ...panel.experiments,
                                  running: panel.experiments.running + 1,
                                },
                              }),
                            ),
                          )
                        }
                      >
                        Iniciar
                      </Button>
                    )}
                    {canEdit && exp.status === 'RUNNING' && (
                      <Button
                        secondary
                        disabled={isBusy('/experiments/' + exp.id + '/status')}
                        onClick={() =>
                          run(
                            '/experiments/' + exp.id + '/status',
                            'PUT',
                            { status: 'DONE', revision: exp.revision },
                            patchItem(
                              'experiments',
                              exp.id,
                              () => ({ status: 'DONE' }),
                              (panel) => ({
                                ...panel,
                                experiments: {
                                  ...panel.experiments,
                                  running: Math.max(
                                    0,
                                    panel.experiments.running - 1,
                                  ),
                                },
                              }),
                            ),
                          )
                        }
                      >
                        Encerrar
                      </Button>
                    )}
                  </div>
                  {exp.results ? (
                    <>
                      <span>
                        {exp.results.variants
                          .map(
                            (v) =>
                              v.label +
                              ': ' +
                              v.conversions +
                              '/' +
                              v.views +
                              ' (' +
                              pct(v.rate) +
                              ')',
                          )
                          .join(' · ')}
                      </span>
                      <span>
                        {exp.results.note}
                        {exp.results.winner
                          ? ' Variante à frente: ' +
                            exp.results.winner.toUpperCase() +
                            '.'
                          : ''}
                      </span>
                    </>
                  ) : (
                    <span>
                      Resultados indisponíveis (dados do teste ilegíveis).
                    </span>
                  )}
                </li>
              ))}
              {!data.experiments.length && <li>Nenhum teste ainda.</li>}
            </ul>
          )}
        </Windowed>
      </section>

      <section id="secao-vendas" className={card} aria-label="Vendas e automação">
        <h3 className="font-semibold">
          Vendas (importação manual) e automação por prioridade
        </h3>
        <p className="text-[13px]">
          CSV com colunas
          externalId,amount,status,occurredAt,email,utm_source,utm_medium,utm_campaign.
          Duplicados por fonte+pedido são ignorados; reembolso usa status
          REFUNDED. Nenhum conector externo é chamado.
        </p>
        {canEdit && (
          <>
            <div className={row}>
              <input
                className={input}
                aria-label="Fonte (ex.: loja-propria)"
                placeholder="Fonte (ex.: loja-propria)"
                value={form.saleSource || ''}
                onChange={set('saleSource')}
              />
              <Button
                disabled={isBusy('/sales/import') || !form.salesCsv}
                onClick={async () => {
                  const result = await run('/sales/import', 'POST', {
                    source: form.saleSource || 'manual',
                    format: 'csv',
                    csv: form.salesCsv,
                  });
                  if (result)
                    setNotice(
                      'Importação: ' +
                        result.created +
                        ' novas, ' +
                        (result.updated || 0) +
                        ' atualizadas, ' +
                        result.duplicates +
                        ' duplicadas, ' +
                        result.invalid +
                        ' inválidas' +
                        (result.truncated
                          ? ', ' + result.truncated + ' além do limite de 5.000'
                          : '') +
                        ', ' +
                        result.unattributed +
                        ' sem vínculo.',
                    );
                }}
              >
                Importar CSV
              </Button>
            </div>
            <textarea
              className={input + ' w-full min-h-[100px]'}
              aria-label="CSV de vendas"
              maxLength={2000000}
              placeholder={
                'externalId,amount,status,occurredAt,email\npedido-1,149.90,PAID,2026-12-28,cliente@exemplo.com'
              }
              value={form.salesCsv || ''}
              onChange={set('salesCsv')}
            />
            <div className={row}>
              <input
                className={input}
                aria-label="Nome da regra"
                placeholder="Nome da regra"
                value={form.ruleName || ''}
                onChange={set('ruleName')}
              />
              <input
                className={input}
                aria-label="Prioridade (menor primeiro)"
                placeholder="Prioridade (menor primeiro)"
                type="number"
                value={form.rulePriority || '10'}
                onChange={set('rulePriority')}
              />
              <select
                aria-label="Modelo de regra"
                className={input}
                value={form.rulePreset || 'compra-qualifica'}
                onChange={set('rulePreset')}
              >
                {canReadComments && <option value="lead">Palavra-chave em comentário → criar lead sem consentimento</option>}
                {canReply && <option value="reply">Comentário autorizado → responder na rede</option>}
                <option value="compra-qualifica">
                  Intenção de compra → qualificar contato
                </option>
                <option value="reclamacao-humano">
                  Reclamação → atendimento humano
                </option>
                <option value="venda-cliente">
                  Venda → marcar como cliente
                </option>
                <option value="form-tag">
                  Formulário → etiquetar lead-pagina
                </option>
              </select>
              {form.rulePreset === 'lead' && (
                <input className={input} aria-label="Palavra-chave do comentário" placeholder="Palavra-chave" maxLength={120} value={form.keyword || ''} onChange={set('keyword')} />
              )}
              {form.rulePreset === 'reply' && (
                <div className="grid gap-[8px]">
                  <select aria-label="Intenção autorizada" className={input} value={form.replyIntent || 'ELOGIO'} onChange={set('replyIntent')}>
                    <option value="ELOGIO">Elogio</option><option value="PRECO">Preço</option><option value="AGENDAMENTO">Agendamento</option>
                  </select>
                  <textarea className={input} aria-label="Resposta pública aprovada" placeholder="Texto exato da resposta pública" maxLength={500} value={form.reply || ''} onChange={set('reply')} />
                  <p>Ao ativar, o executor poderá responder publicamente a novos comentários sincronizados das campanhas desta marca. Exige perfil vinculado, duplo consentimento e permissão do canal. Confira a prioridade das regras.</p>
                </div>
              )}
              <Button
                disabled={isBusy('/rules') || !form.ruleName || (form.rulePreset === 'reply' && !form.reply?.trim()) || (form.rulePreset === 'lead' && !form.keyword?.trim())}
                onClick={() => {
                  const presets: Record<string, unknown> = {
                    lead: { trigger: 'INTERACTION', conditions: { keyword: form.keyword }, action: { type: 'CREATE_LEAD' }, stopOnMatch: true },
                    reply: { trigger: 'INTERACTION', conditions: { intent: form.replyIntent || 'ELOGIO', consent: 'GRANTED' }, action: { type: 'REPLY_COMMENT', note: form.reply }, stopOnMatch: true },
                    'compra-qualifica': {
                      trigger: 'INTERACTION',
                      conditions: { intent: 'COMPRA' },
                      action: { type: 'SET_STAGE', stage: 'QUALIFICADO' },
                      stopOnMatch: true,
                    },
                    'reclamacao-humano': {
                      trigger: 'INTERACTION',
                      conditions: { intent: 'RECLAMACAO' },
                      action: { type: 'FLAG_HUMAN' },
                      stopOnMatch: true,
                    },
                    'venda-cliente': {
                      trigger: 'SALE',
                      conditions: {},
                      action: { type: 'SET_STAGE', stage: 'CLIENTE' },
                      stopOnMatch: true,
                    },
                    'form-tag': {
                      trigger: 'FORM_SUBMIT',
                      conditions: {},
                      action: { type: 'ADD_TAG', tag: 'lead-pagina' },
                      stopOnMatch: true,
                    },
                  };
                  return run('/rules', 'POST', {
                    data: {
                      name: form.ruleName,
                      priority: Number(form.rulePriority || 10),
                      enabled: true,
                      data: presets[form.rulePreset || 'compra-qualifica'],
                    },
                  });
                }}
              >
                {form.rulePreset === 'reply' ? 'Aprovar texto e ativar respostas públicas' : 'Criar regra ativa'}
              </Button>
            </div>
          </>
        )}
        <ul className="grid gap-[4px]">
          {salesWindow.visible.map((sale) => (
            <li key={sale.id}>
              {sale.source} · {sale.externalId} · {sale.status} ·{' '}
              {brl(sale.amountCents)} ·{' '}
              {new Date(sale.occurredAt).toLocaleDateString('pt-BR')}
              {sale.contactId ? ' · vinculado' : ' · sem vínculo'}
            </li>
          ))}
          {!data.sales.length && <li>Nenhuma venda importada.</li>}
        </ul>
        <RenderWindowFooter
          shown={salesWindow.shown}
          total={salesWindow.total}
          hasMore={salesWindow.hasMore}
          expanded={salesWindow.expanded}
          onMore={salesWindow.showMore}
          onLess={salesWindow.showLess}
        />
        <Windowed items={data.rules}>
          {(visible) => (
            <ul className="grid gap-[4px]">
              {visible.map((rule) => (
                <li key={rule.id} className={row}>
                  <span>
                    #{rule.priority} {rule.name} ·{' '}
                    {rule.enabled ? 'ativa' : 'pausada'} · {rule.data.trigger} →{' '}
                    {rule.data.action.type === 'REPLY_COMMENT' ? 'Resposta pública · ' + rule.data.conditions?.intent + ' · ' + rule.data.action.note
                      : rule.data.action.type === 'CREATE_LEAD' ? 'Criar lead · ' + rule.data.conditions?.keyword : rule.data.action.type}
                  </span>
                  {canEdit && (
                    <Button
                      secondary
                      disabled={isBusy('/rules/' + rule.id)}
                      onClick={() =>
                        run(
                          '/rules/' + rule.id,
                          'PUT',
                          {
                            revision: rule.revision,
                            data: {
                              name: rule.name,
                              priority: rule.priority,
                              enabled: !rule.enabled,
                              data: rule.data,
                            },
                          },
                          patchItem('rules', rule.id, () => ({
                            enabled: !rule.enabled,
                          })),
                        )
                      }
                    >
                      {rule.enabled ? 'Pausar' : 'Ativar'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Windowed>
      </section>

      <section id="secao-agencia" className={card} aria-label="Agência e personalização">
        <h3 className="font-semibold">
          {canAgency
            ? 'Agência — clientes, portal e personalização'
            : 'Personalização e portal'}
        </h3>
        {canAgency && (
        <>
        <Windowed items={agency?.clients || []}>
          {(visible) => (
            <ul className="grid gap-[4px]">
              {visible.map((client) => (
                <li key={client.brandId}>
                  {client.name}: {client.contactCount} contatos ·{' '}
                  {client.openInteractions} interações abertas · receita{' '}
                  {brl(client.revenueCents)} · recompra {pct(client.repeatRate)}
                </li>
              ))}
            </ul>
          )}
        </Windowed>
        {agency?.truncatedBrands && (
          <p className="text-[13px]">
            Mostrando os primeiros {agency.clients.length} de{' '}
            {agency.totalBrands} clientes.
          </p>
        )}
        </>
        )}
        {canEdit && (
          <>
            <div className={row}>
              <input
                className={input}
                aria-label="Nome exibido no portal/página"
                placeholder="Nome exibido no portal/página"
                maxLength={120}
                value={form.brandName ?? personalization.displayName}
                onChange={set('brandName')}
              />
              <label>
                Cor principal{' '}
                <input
                  type="color"
                  value={form.primaryColor || personalization.primaryColor}
                  onChange={set('primaryColor')}
                />
              </label>
              <label>
                Destaque{' '}
                <input
                  type="color"
                  value={form.accentColor || personalization.accentColor}
                  onChange={set('accentColor')}
                />
              </label>
              <input
                className={input}
                aria-label="URL HTTPS do logo"
                placeholder="URL HTTPS do logo"
                value={form.logoUrl ?? personalization.logoUrl}
                onChange={set('logoUrl')}
              />
              <Button
                disabled={isBusy('/personalization')}
                onClick={() =>
                  run('/personalization', 'PUT', {
                    revision: data.personalization.revision,
                    data: {
                      displayName:
                        form.brandName ?? personalization.displayName,
                      primaryColor:
                        form.primaryColor || personalization.primaryColor,
                      accentColor:
                        form.accentColor || personalization.accentColor,
                      logoUrl: form.logoUrl ?? personalization.logoUrl,
                      portalWelcome: personalization.portalWelcome || '',
                    },
                  })
                }
              >
                Salvar personalização
              </Button>
            </div>
            {canPortalLink && (
            <>
            <div className={row}>
              <input
                className={input}
                aria-label="Rótulo do link do portal"
                placeholder="Rótulo do link do portal"
                value={form.portalLabel || ''}
                onChange={set('portalLabel')}
              />
              <Button
                disabled={isBusy('/portal-links')}
                onClick={async () => {
                  const result = await run('/portal-links', 'POST', {
                    label: form.portalLabel || 'Portal do cliente',
                    expiresInDays: 30,
                  });
                  if (result)
                    setPortalUrl(window.location.origin + result.portalPath);
                }}
              >
                Criar link do portal (30 dias)
              </Button>
            </div>
            {portalUrl && (
              <p className="break-all">
                Link do portal (mostrado uma vez): {portalUrl}
              </p>
            )}
            </>
            )}
          </>
        )}
        <Windowed items={data.portalLinks}>
          {(visible) => (
            <ul className="grid gap-[4px]">
              {visible.map((link) => (
                <li key={link.id} className={row}>
                  <span>
                    {link.label} · expira{' '}
                    {new Date(link.expiresAt).toLocaleDateString('pt-BR')}
                    {link.lastUsedAt
                      ? ' · último acesso ' +
                        new Date(link.lastUsedAt).toLocaleString('pt-BR')
                      : ' · nunca acessado'}
                    {link.revokedAt ? ' · revogado' : ''}
                  </span>
                  {canEdit && !link.revokedAt && (
                    <Button
                      secondary
                      disabled={isBusy('/portal-links/' + link.id + '/revoke')}
                      onClick={() =>
                        run(
                          '/portal-links/' + link.id + '/revoke',
                          'POST',
                          undefined,
                          patchItem('portalLinks', link.id, () => ({
                            revokedAt: new Date().toISOString(),
                          })),
                        )
                      }
                    >
                      Revogar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Windowed>
      </section>
    </div>
  );
}
