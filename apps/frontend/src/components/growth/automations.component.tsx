'use client';

import React, { useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { modeloBCard } from '@postmill-ai/frontend/components/organicat/modelo-b/theme';

/**
 * Automações estilo ManyChat — Modelo B, pt-BR.
 * Lista de fluxos + construtor visual (cartões de nós com adicionar/remover/
 * reordenar e lista de conexões) + simulação (dry-run) + estatísticas.
 * Sem conexão desenhada, o fluxo segue a ordem dos cartões.
 */

type NodeType =
  | 'message'
  | 'buttons'
  | 'condition'
  | 'lead_capture'
  | 'human_handoff'
  | 'ai_reply';

interface FlowButton {
  id: string;
  title: string;
  payload?: string;
}
interface FlowNode {
  id: string;
  type: NodeType;
  text?: string;
  buttons?: FlowButton[];
  field?: 'name' | 'email' | 'phone' | 'consent';
  condition?: { field?: string; operator?: string; value?: string };
  prompt?: string;
  fallbackText?: string;
  next?: string;
}
interface FlowEdge {
  id: string;
  from: string;
  to: string;
  when?: string;
}
interface Flow {
  id: string;
  name: string;
  channel: 'INSTAGRAM' | 'FACEBOOK';
  triggerType: 'COMMENT_KEYWORD' | 'DM_KEYWORD' | 'WELCOME';
  keywords: string[];
  brandId: string | null;
  integrationId: string | null;
  productId: string | null;
  trackedLinkId: string | null;
  enabled: boolean;
  nodes: FlowNode[];
  edges: FlowEdge[];
  stats: Record<string, number | string | null>;
  data: Record<string, unknown>;
  updatedAt: string;
}
interface Channel {
  id: string;
  name: string;
  identifier: string;
  disabled?: boolean;
}
interface Brand {
  id: string;
  name?: string;
}

const card = `${modeloBCard} p-[20px] grid gap-[12px] content-start`;
const input =
  'border border-[#e3e8e3] rounded-[10px] px-[12px] py-[8px] bg-white text-[#17201a] outline-hidden focus:border-[#3d9a50] w-full text-[14px]';
const label = 'grid gap-[4px] text-[13px] font-medium text-[#3c4a40]';
const btnPrimary =
  'bg-[#3d9a50] hover:bg-[#2e7d40] text-white rounded-full px-[16px] py-[8px] text-[14px] font-semibold disabled:opacity-50';
const btnGhost =
  'border border-[#e3e8e3] bg-white hover:bg-[#eef1ee] text-[#17201a] rounded-full px-[14px] py-[7px] text-[13px] font-medium disabled:opacity-50';
const chip =
  'inline-flex items-center rounded-full px-[10px] py-[2px] text-[12px] font-semibold';

const nodeLabel: Record<NodeType, string> = {
  message: 'Mensagem',
  buttons: 'Mensagem com botões',
  condition: 'Condição (se… então…)',
  lead_capture: 'Capturar dado / consentimento',
  human_handoff: 'Passar para uma pessoa',
  ai_reply: 'Resposta com IA (sua chave)',
};
const triggerLabel: Record<Flow['triggerType'], string> = {
  COMMENT_KEYWORD: 'Comentário com palavra-chave',
  DM_KEYWORD: 'DM com palavra-chave',
  WELCOME: 'Boas-vindas (primeira DM)',
};
const statusLabel: Record<string, string> = {
  COMPLETED: 'Concluída',
  WAITING_REPLY: 'Esperando resposta',
  WAITING_WINDOW: 'Esperando janela de 24h',
  HANDOFF: 'Com uma pessoa',
  FAILED: 'Falhou',
  RUNNING: 'Executando',
};

let seq = 0;
const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(seq += 1)}`;

function starterFlow(): Omit<Flow, 'id' | 'stats' | 'updatedAt'> {
  return {
    name: 'Nova automação',
    channel: 'INSTAGRAM',
    triggerType: 'COMMENT_KEYWORD',
    keywords: ['quero'],
    brandId: null,
    integrationId: null,
    productId: null,
    trackedLinkId: null,
    enabled: false,
    nodes: [
      {
        id: 'boas-vindas',
        type: 'message',
        text: 'Oi! Vi seu comentário 💚 Te mando os detalhes por aqui.',
      },
      {
        id: 'pergunta',
        type: 'buttons',
        text: 'Quer que eu te envie o link com a oferta?',
        buttons: [
          { id: 'sim', title: 'Quero o link' },
          { id: 'nao', title: 'Agora não' },
        ],
      },
      { id: 'email', type: 'lead_capture', field: 'email', text: 'Qual é o seu melhor e-mail?' },
      { id: 'consentimento', type: 'lead_capture', field: 'consent' },
      {
        id: 'entrega',
        type: 'message',
        text: 'Pronto! Aqui está: {{link}} Qualquer dúvida, me chama por aqui.',
      },
      { id: 'despedida', type: 'message', text: 'Sem problema! Se mudar de ideia, é só comentar QUERO de novo.' },
    ],
    edges: [
      { id: 'e1', from: 'boas-vindas', to: 'pergunta' },
      { id: 'e2', from: 'pergunta', to: 'email', when: 'sim' },
      { id: 'e3', from: 'pergunta', to: 'despedida', when: 'nao' },
      { id: 'e4', from: 'email', to: 'consentimento' },
      { id: 'e5', from: 'consentimento', to: 'entrega', when: 'yes' },
      { id: 'e6', from: 'consentimento', to: 'despedida', when: 'no' },
    ],
    data: {},
  };
}

export function AutomationsComponent() {
  const fetch = useFetch();
  const load = useCallback(
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(url);
      return response.json();
    },
    [fetch],
  );
  const flowsSWR = useSWR<Flow[]>('/automations', load, {
    revalidateOnFocus: false,
  });
  const statsSWR = useSWR<any>('/automations/stats', load, {
    revalidateOnFocus: false,
  });
  const runsSWR = useSWR<any[]>('/automations/runs', load, {
    revalidateOnFocus: false,
  });
  const channelsSWR = useSWR<{ integrations: Channel[] }>(
    '/integrations/list',
    load,
    { revalidateOnFocus: false },
  );
  const brandsSWR = useSWR<Brand[]>('/brands', load, {
    revalidateOnFocus: false,
  });

  const [draft, setDraft] = useState<Omit<Flow, 'stats' | 'updatedAt'> | null>(
    null,
  );
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [simText, setSimText] = useState('quero');
  const [simReplies, setSimReplies] = useState('sim\nana@exemplo.com\nsim');
  const [simResult, setSimResult] = useState<any>(null);

  const flows = flowsSWR.data || [];
  const channels = (channelsSWR.data?.integrations || []).filter(
    (c) =>
      !c.disabled &&
      (draft?.channel === 'FACEBOOK'
        ? c.identifier === 'facebook'
        : ['instagram', 'instagram-standalone'].includes(c.identifier)),
  );
  const brands = Array.isArray(brandsSWR.data) ? brandsSWR.data : [];

  const totals = useMemo(() => {
    const per = statsSWR.data?.perFlow || [];
    const sum = (key: string) =>
      per.reduce((acc: number, f: any) => acc + (Number(f.stats?.[key]) || 0), 0);
    return {
      runs: sum('runs'),
      completed: sum('completed'),
      leads: sum('leads'),
      consents: sum('consents'),
      handoffs: sum('handoffs'),
    };
  }, [statsSWR.data]);

  const call = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload?.message === 'string'
            ? payload.message
            : 'Não foi possível concluir. Confira os campos e tente de novo.',
        );
      }
      return payload;
    } catch (error) {
      setNotice((error as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    await Promise.all([flowsSWR.mutate(), statsSWR.mutate(), runsSWR.mutate()]);
  };

  const save = async () => {
    if (!draft) return;
    const body = {
      name: draft.name,
      channel: draft.channel,
      triggerType: draft.triggerType,
      keywords: draft.keywords,
      brandId: draft.brandId || null,
      integrationId: draft.integrationId || null,
      productId: draft.productId || null,
      trackedLinkId: draft.trackedLinkId || null,
      enabled: draft.enabled,
      nodes: draft.nodes,
      edges: draft.edges,
      data: draft.data || {},
    };
    const saved = draft.id
      ? await call(`/automations/${draft.id}`, 'PUT', body)
      : await call('/automations', 'POST', body);
    if (saved) {
      setDraft(saved);
      setNotice(
        saved.enabled
          ? 'Automação salva e ligada. Ela responde quando o gatilho acontecer.'
          : 'Automação salva (desligada). Ligue quando estiver pronta.',
      );
      await refresh();
    }
  };

  const simulate = async () => {
    if (!draft?.id) {
      setNotice('Salve a automação antes de simular.');
      return;
    }
    const result = await call(`/automations/${draft.id}/simulate`, 'POST', {
      text: simText,
      replies: simReplies
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    });
    if (result) setSimResult(result);
  };

  const patchNode = (index: number, patch: Partial<FlowNode>) => {
    if (!draft) return;
    const nodes = draft.nodes.map((node, i) =>
      i === index ? { ...node, ...patch } : node,
    );
    setDraft({ ...draft, nodes });
  };

  const moveNode = (index: number, direction: -1 | 1) => {
    if (!draft) return;
    const target = index + direction;
    if (target < 0 || target >= draft.nodes.length) return;
    const nodes = [...draft.nodes];
    [nodes[index], nodes[target]] = [nodes[target], nodes[index]];
    setDraft({ ...draft, nodes });
  };

  const removeNode = (index: number) => {
    if (!draft) return;
    const removed = draft.nodes[index];
    setDraft({
      ...draft,
      nodes: draft.nodes.filter((_, i) => i !== index),
      edges: draft.edges.filter(
        (e) => e.from !== removed.id && e.to !== removed.id,
      ),
    });
  };

  const addNode = (type: NodeType) => {
    if (!draft) return;
    const node: FlowNode = {
      id: uid(type),
      type,
      text:
        type === 'message'
          ? 'Escreva a mensagem… Use {{nome}} e {{link}} se quiser.'
          : type === 'buttons'
            ? 'O que você prefere?'
            : type === 'human_handoff'
              ? 'Vou te passar para uma pessoa da nossa equipe, tá?'
              : undefined,
      buttons:
        type === 'buttons'
          ? [
              { id: 'sim', title: 'Sim' },
              { id: 'nao', title: 'Não' },
            ]
          : undefined,
      field: type === 'lead_capture' ? 'email' : undefined,
      condition:
        type === 'condition'
          ? { field: 'text', operator: 'contains', value: '' }
          : undefined,
      fallbackText:
        type === 'ai_reply'
          ? 'Recebi sua mensagem! Já te respondo com mais detalhes por aqui.'
          : undefined,
    };
    setDraft({ ...draft, nodes: [...draft.nodes, node] });
  };

  if (flowsSWR.isLoading) {
    return (
      <div className="grid gap-[16px]" aria-busy="true">
        {[1, 2, 3].map((i) => (
          <div key={i} className={`${card} animate-pulse h-[110px]`} />
        ))}
        <p className="text-[#5c6a60] text-[14px]">Carregando automações…</p>
      </div>
    );
  }

  if (flowsSWR.error) {
    return (
      <div className={card} role="alert">
        <h2 className="text-[18px] font-bold">Não consegui carregar as automações</h2>
        <p className="text-[14px] text-[#5c6a60]">
          Pode ser que os modelos de automação ainda não estejam migrados no
          banco, ou que sua permissão de marcas não inclua leitura. Tente de
          novo em instantes.
        </p>
        <div>
          <button className={btnPrimary} onClick={() => flowsSWR.mutate()}>
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  const webhook = statsSWR.data?.webhook;

  return (
    <div className="grid gap-[16px]">
      <header className="flex flex-wrap items-end justify-between gap-[12px]">
        <div>
          <h1 className="text-[24px] font-bold leading-tight">Automações</h1>
          <p className="text-[14px] text-[#5c6a60] max-w-[640px]">
            Responda comentários e DMs do Instagram e do Facebook
            automaticamente: palavra-chave, botões, captura de lead com
            consentimento e passagem para uma pessoa quando precisar.
          </p>
        </div>
        <button
          className={btnPrimary}
          onClick={() => {
            setDraft({ id: '', ...starterFlow() });
            setSimResult(null);
          }}
        >
          Nova automação
        </button>
      </header>

      {webhook && (!webhook.verifyTokenConfigured || !webhook.appSecretConfigured) && (
        <div className={`${card} border-[#f3d9a4] bg-[#fffaf0]`} role="status">
          <p className="text-[14px]">
            <strong>Webhook da Meta ainda não configurado no servidor</strong>{' '}
            (faltam{' '}
            {[
              !webhook.verifyTokenConfigured && 'META_WEBHOOK_VERIFY_TOKEN',
              !webhook.appSecretConfigured && 'META_APP_SECRET',
            ]
              .filter(Boolean)
              .join(' e ')}
            ). Você já pode montar e simular os fluxos; as respostas reais
            começam quando o webhook {webhook.path} estiver ligado no app da
            Meta.
          </p>
        </div>
      )}

      <section className="grid grid-cols-2 md:grid-cols-5 gap-[12px]" aria-label="Resumo">
        {[
          ['Execuções', totals.runs],
          ['Concluídas', totals.completed],
          ['Leads salvos', totals.leads],
          ['Consentimentos', totals.consents],
          ['Passadas p/ pessoa', totals.handoffs],
        ].map(([title, value]) => (
          <div key={title as string} className={card}>
            <span className="text-[12px] uppercase tracking-wide text-[#8a978d] font-semibold">
              {title}
            </span>
            <span className="text-[26px] font-bold leading-none">{value as number}</span>
          </div>
        ))}
      </section>

      {notice && (
        <div className={`${card} bg-[#e6f3e8]`} role="status">
          <p className="text-[14px]">{notice}</p>
        </div>
      )}

      <div className="grid gap-[16px] lg:grid-cols-[360px_1fr] items-start">
        {/* ------------------------------------------------ lista */}
        <section className={card} aria-label="Suas automações">
          <h2 className="text-[16px] font-bold">Suas automações</h2>
          {flows.length === 0 && (
            <div className="grid gap-[8px]">
              <p className="text-[14px] text-[#5c6a60]">
                Nenhuma automação ainda. Comece pelo modelo “comente QUERO e
                receba o link na DM” — é o que mais converte.
              </p>
              <button
                className={btnPrimary}
                onClick={() => setDraft({ id: '', ...starterFlow() })}
              >
                Criar a partir do modelo
              </button>
            </div>
          )}
          {flows.map((flow) => (
            <article
              key={flow.id}
              className={`border rounded-[14px] p-[14px] grid gap-[8px] ${
                draft?.id === flow.id
                  ? 'border-[#3d9a50] bg-[#f2f8f3]'
                  : 'border-[#e3e8e3] bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-[8px]">
                <strong className="text-[15px]">{flow.name}</strong>
                <span
                  className={`${chip} ${
                    flow.enabled
                      ? 'bg-[#e6f3e8] text-[#2e7d40]'
                      : 'bg-[#eef1ee] text-[#5c6a60]'
                  }`}
                >
                  {flow.enabled ? 'Ligada' : 'Desligada'}
                </span>
              </div>
              <p className="text-[13px] text-[#5c6a60]">
                {flow.channel === 'INSTAGRAM' ? 'Instagram' : 'Facebook'} ·{' '}
                {triggerLabel[flow.triggerType]}
                {flow.keywords.length > 0 &&
                  ` · ${flow.keywords.map((k) => `“${k}”`).join(', ')}`}
              </p>
              <p className="text-[12px] text-[#8a978d]">
                {Number(flow.stats?.runs || 0)} execuções ·{' '}
                {Number(flow.stats?.leads || 0)} leads ·{' '}
                {Number(flow.stats?.consents || 0)} consentimentos
              </p>
              <div className="flex flex-wrap gap-[8px]">
                <button
                  className={btnGhost}
                  onClick={() => {
                    setDraft({ ...flow });
                    setSimResult(null);
                  }}
                >
                  Editar
                </button>
                <button
                  className={btnGhost}
                  disabled={busy}
                  onClick={async () => {
                    const saved = await call(`/automations/${flow.id}`, 'PUT', {
                      name: flow.name,
                      channel: flow.channel,
                      triggerType: flow.triggerType,
                      keywords: flow.keywords,
                      brandId: flow.brandId,
                      integrationId: flow.integrationId,
                      productId: flow.productId,
                      trackedLinkId: flow.trackedLinkId,
                      enabled: !flow.enabled,
                      nodes: flow.nodes,
                      edges: flow.edges,
                      data: flow.data,
                    });
                    if (saved) await refresh();
                  }}
                >
                  {flow.enabled ? 'Desligar' : 'Ligar'}
                </button>
                <button
                  className={btnGhost}
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`Excluir “${flow.name}”?`)) return;
                    const done = await call(`/automations/${flow.id}`, 'DELETE');
                    if (done) {
                      if (draft?.id === flow.id) setDraft(null);
                      await refresh();
                    }
                  }}
                >
                  Excluir
                </button>
              </div>
            </article>
          ))}

          <h3 className="text-[14px] font-bold mt-[8px]">Execuções recentes</h3>
          {(runsSWR.data || []).length === 0 && (
            <p className="text-[13px] text-[#5c6a60]">
              Nenhuma execução ainda. Simule um fluxo ou aguarde o primeiro
              comentário/DM com a palavra-chave.
            </p>
          )}
          {(runsSWR.data || []).slice(0, 8).map((run: any) => (
            <div
              key={run.id}
              className="border border-[#e3e8e3] rounded-[12px] p-[10px] text-[13px] grid gap-[2px]"
            >
              <span>
                <strong>{statusLabel[run.status] || run.status}</strong>
                {run.context?.username && ` · @${run.context.username}`}
              </span>
              {run.context?.lastText && (
                <span className="text-[#5c6a60]">“{run.context.lastText}”</span>
              )}
              {run.error && <span className="text-[#b3261e]">{run.error}</span>}
              <span className="text-[#8a978d] text-[12px]">
                {new Date(run.createdAt).toLocaleString('pt-BR')}
              </span>
            </div>
          ))}
        </section>

        {/* ------------------------------------------------ editor */}
        {!draft ? (
          <section className={card}>
            <h2 className="text-[16px] font-bold">Escolha uma automação</h2>
            <p className="text-[14px] text-[#5c6a60]">
              Selecione “Editar” numa automação ou crie uma nova. O construtor
              mostra cada passo como um cartão: mensagem, botões, captura de
              e-mail/WhatsApp, consentimento LGPD, IA e passagem para uma
              pessoa.
            </p>
            <p className="text-[13px] text-[#5c6a60]">
              Regras da Meta que já respeitamos por você: resposta privada em
              comentário uma única vez (até 7 dias) e DM só dentro de 24h após
              a pessoa escrever — fora disso a automação espera, sem enviar.
            </p>
          </section>
        ) : (
          <section className={card} aria-label="Editor da automação">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <h2 className="text-[16px] font-bold">
                {draft.id ? 'Editar automação' : 'Nova automação'}
              </h2>
              <label className="flex items-center gap-[8px] text-[14px] font-medium">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft({ ...draft, enabled: e.target.checked })
                  }
                />
                Ligada
              </label>
            </div>

            <div className="grid gap-[12px] md:grid-cols-2">
              <label className={label}>
                Nome
                <input
                  className={input}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label className={label}>
                Canal
                <select
                  className={input}
                  value={draft.channel}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      channel: e.target.value as Flow['channel'],
                      integrationId: null,
                    })
                  }
                >
                  <option value="INSTAGRAM">Instagram</option>
                  <option value="FACEBOOK">Facebook</option>
                </select>
              </label>
              <label className={label}>
                Gatilho
                <select
                  className={input}
                  value={draft.triggerType}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      triggerType: e.target.value as Flow['triggerType'],
                    })
                  }
                >
                  {Object.entries(triggerLabel).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Palavras-chave (separadas por vírgula)
                <input
                  className={input}
                  value={draft.keywords.join(', ')}
                  disabled={draft.triggerType === 'WELCOME'}
                  placeholder="quero, manda o link, preço"
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      keywords: e.target.value
                        .split(',')
                        .map((k) => k.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label className={label}>
                Conta conectada
                <select
                  className={input}
                  value={draft.integrationId || ''}
                  onChange={(e) =>
                    setDraft({ ...draft, integrationId: e.target.value || null })
                  }
                >
                  <option value="">Qualquer conta deste canal</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.name}
                    </option>
                  ))}
                </select>
                {channels.length === 0 && (
                  <span className="text-[12px] text-[#8a978d] font-normal">
                    Nenhuma conta de{' '}
                    {draft.channel === 'INSTAGRAM' ? 'Instagram' : 'Facebook'}{' '}
                    conectada ainda — conecte em Canais para responder de
                    verdade.
                  </span>
                )}
              </label>
              <label className={label}>
                Marca (onde o lead é salvo no CRM)
                <select
                  className={input}
                  value={draft.brandId || ''}
                  onChange={(e) =>
                    setDraft({ ...draft, brandId: e.target.value || null })
                  }
                >
                  <option value="">Sem marca (lead não é salvo)</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name || brand.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Link da oferta {'({{link}} nas mensagens)'}
                <input
                  className={input}
                  placeholder="https://…"
                  value={String(draft.data?.trackedUrl || '')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      data: { ...draft.data, trackedUrl: e.target.value },
                    })
                  }
                />
              </label>
              <label className={label}>
                Link do produto {'({{produto}})'}
                <input
                  className={input}
                  placeholder="https://…"
                  value={String(draft.data?.productUrl || '')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      data: { ...draft.data, productUrl: e.target.value },
                    })
                  }
                />
              </label>
              <label className={label}>
                ID do produto (opcional)
                <input
                  className={input}
                  value={draft.productId || ''}
                  onChange={(e) =>
                    setDraft({ ...draft, productId: e.target.value || null })
                  }
                />
              </label>
              <label className={label}>
                ID do link rastreado (opcional)
                <input
                  className={input}
                  value={draft.trackedLinkId || ''}
                  onChange={(e) =>
                    setDraft({ ...draft, trackedLinkId: e.target.value || null })
                  }
                />
              </label>
            </div>

            {/* ------------------------------------------ construtor */}
            <h3 className="text-[15px] font-bold mt-[6px]">Passos da conversa</h3>
            <p className="text-[13px] text-[#5c6a60]">
              Sem conexão desenhada, o fluxo segue a ordem dos cartões. Use as
              conexões para desviar por botão, condição ou consentimento
              (sim/não).
            </p>
            <div className="grid gap-[12px]">
              {draft.nodes.map((node, index) => (
                <article
                  key={node.id}
                  className="border border-[#e3e8e3] rounded-[14px] p-[14px] grid gap-[10px] bg-[#fbfcfb]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-[8px]">
                    <span className="flex items-center gap-[8px]">
                      <span className="w-[24px] h-[24px] rounded-full bg-[#3d9a50] text-white text-[12px] font-bold grid place-items-center">
                        {index + 1}
                      </span>
                      <strong className="text-[14px]">{nodeLabel[node.type]}</strong>
                      <code className="text-[11px] text-[#8a978d]">{node.id}</code>
                    </span>
                    <span className="flex gap-[6px]">
                      <button className={btnGhost} onClick={() => moveNode(index, -1)} aria-label="Subir passo">
                        ↑
                      </button>
                      <button className={btnGhost} onClick={() => moveNode(index, 1)} aria-label="Descer passo">
                        ↓
                      </button>
                      <button className={btnGhost} onClick={() => removeNode(index)}>
                        Remover
                      </button>
                    </span>
                  </div>

                  {(node.type === 'message' ||
                    node.type === 'buttons' ||
                    node.type === 'human_handoff') && (
                    <label className={label}>
                      Texto
                      <textarea
                        className={input}
                        rows={3}
                        value={node.text || ''}
                        onChange={(e) => patchNode(index, { text: e.target.value })}
                      />
                    </label>
                  )}

                  {node.type === 'buttons' && (
                    <div className="grid gap-[8px]">
                      {(node.buttons || []).map((button, buttonIndex) => (
                        <div key={button.id} className="flex gap-[8px]">
                          <input
                            className={input}
                            value={button.title}
                            maxLength={40}
                            aria-label={`Texto do botão ${buttonIndex + 1}`}
                            onChange={(e) => {
                              const buttons = (node.buttons || []).map((b, i) =>
                                i === buttonIndex
                                  ? { ...b, title: e.target.value }
                                  : b,
                              );
                              patchNode(index, { buttons });
                            }}
                          />
                          <code className="self-center text-[11px] text-[#8a978d]">
                            {button.id}
                          </code>
                          <button
                            className={btnGhost}
                            onClick={() =>
                              patchNode(index, {
                                buttons: (node.buttons || []).filter(
                                  (_, i) => i !== buttonIndex,
                                ),
                              })
                            }
                          >
                            Tirar
                          </button>
                        </div>
                      ))}
                      <div>
                        <button
                          className={btnGhost}
                          onClick={() =>
                            patchNode(index, {
                              buttons: [
                                ...(node.buttons || []),
                                { id: uid('botao'), title: 'Nova opção' },
                              ],
                            })
                          }
                        >
                          Adicionar botão
                        </button>
                      </div>
                    </div>
                  )}

                  {node.type === 'lead_capture' && (
                    <div className="grid gap-[10px] md:grid-cols-2">
                      <label className={label}>
                        Dado a pedir
                        <select
                          className={input}
                          value={node.field || 'email'}
                          onChange={(e) =>
                            patchNode(index, {
                              field: e.target.value as FlowNode['field'],
                            })
                          }
                        >
                          <option value="name">Nome</option>
                          <option value="email">E-mail</option>
                          <option value="phone">WhatsApp/telefone</option>
                          <option value="consent">
                            Consentimento LGPD (sim/aceito)
                          </option>
                        </select>
                      </label>
                      <label className={label}>
                        Pergunta (vazio = texto padrão)
                        <input
                          className={input}
                          value={node.text || ''}
                          onChange={(e) =>
                            patchNode(index, { text: e.target.value })
                          }
                        />
                      </label>
                      {node.field === 'consent' && (
                        <p className="text-[12px] text-[#5c6a60] md:col-span-2">
                          O lead só vira “consentido” no CRM se responder SIM ou
                          ACEITO. Sem isso, fica sem consentimento — e e-mail
                          ainda passa pelo duplo opt-in antes de campanha.
                        </p>
                      )}
                    </div>
                  )}

                  {node.type === 'condition' && (
                    <div className="grid gap-[10px] md:grid-cols-3">
                      <label className={label}>
                        Comparar
                        <select
                          className={input}
                          value={node.condition?.operator || 'contains'}
                          onChange={(e) =>
                            patchNode(index, {
                              condition: {
                                ...node.condition,
                                operator: e.target.value,
                              },
                            })
                          }
                        >
                          <option value="contains">mensagem contém</option>
                          <option value="not_contains">mensagem não contém</option>
                          <option value="equals">mensagem é igual a</option>
                          <option value="exists">dado já capturado existe</option>
                        </select>
                      </label>
                      <label className={label}>
                        Valor
                        <input
                          className={input}
                          value={node.condition?.value || ''}
                          onChange={(e) =>
                            patchNode(index, {
                              condition: {
                                ...node.condition,
                                value: e.target.value,
                              },
                            })
                          }
                        />
                      </label>
                      <p className="text-[12px] text-[#5c6a60] self-end">
                        Desvie com conexões “yes” (verdadeiro) e “no” (falso).
                      </p>
                    </div>
                  )}

                  {node.type === 'ai_reply' && (
                    <div className="grid gap-[10px]">
                      <label className={label}>
                        Instrução para a IA (opcional)
                        <textarea
                          className={input}
                          rows={2}
                          placeholder="Ex.: responda dúvidas sobre entrega e troca; nunca invente preço."
                          value={node.prompt || ''}
                          onChange={(e) =>
                            patchNode(index, { prompt: e.target.value })
                          }
                        />
                      </label>
                      <label className={label}>
                        Texto se a IA não estiver configurada
                        <textarea
                          className={input}
                          rows={2}
                          value={node.fallbackText || ''}
                          onChange={(e) =>
                            patchNode(index, { fallbackText: e.target.value })
                          }
                        />
                      </label>
                      <p className="text-[12px] text-[#5c6a60]">
                        Usa o provedor de IA da sua organização (sua chave). Sem
                        provedor, envia o texto acima — nunca trava a conversa.
                      </p>
                    </div>
                  )}
                </article>
              ))}
            </div>

            <div className="flex flex-wrap gap-[8px]">
              {(Object.keys(nodeLabel) as NodeType[]).map((type) => (
                <button key={type} className={btnGhost} onClick={() => addNode(type)}>
                  + {nodeLabel[type]}
                </button>
              ))}
            </div>

            {/* ------------------------------------------ conexões */}
            <h3 className="text-[15px] font-bold mt-[6px]">Conexões</h3>
            <div className="grid gap-[8px]">
              {draft.edges.map((edge, index) => (
                <div
                  key={edge.id}
                  className="grid gap-[8px] md:grid-cols-[1fr_140px_1fr_auto] items-end"
                >
                  <label className={label}>
                    De
                    <select
                      className={input}
                      value={edge.from}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          edges: draft.edges.map((item, i) =>
                            i === index ? { ...item, from: e.target.value } : item,
                          ),
                        })
                      }
                    >
                      {draft.nodes.map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.id} · {nodeLabel[node.type]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={label}>
                    Quando
                    <input
                      className={input}
                      placeholder="yes / no / id do botão"
                      value={edge.when || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          edges: draft.edges.map((item, i) =>
                            i === index
                              ? { ...item, when: e.target.value || undefined }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className={label}>
                    Para
                    <select
                      className={input}
                      value={edge.to}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          edges: draft.edges.map((item, i) =>
                            i === index ? { ...item, to: e.target.value } : item,
                          ),
                        })
                      }
                    >
                      {draft.nodes.map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.id} · {nodeLabel[node.type]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className={btnGhost}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        edges: draft.edges.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remover
                  </button>
                </div>
              ))}
              <div>
                <button
                  className={btnGhost}
                  disabled={draft.nodes.length < 2}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      edges: [
                        ...draft.edges,
                        {
                          id: uid('conexao'),
                          from: draft.nodes[0].id,
                          to: draft.nodes[1].id,
                        },
                      ],
                    })
                  }
                >
                  Adicionar conexão
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-[8px] mt-[6px]">
              <button className={btnPrimary} disabled={busy} onClick={save}>
                {busy ? 'Salvando…' : 'Salvar automação'}
              </button>
              <button className={btnGhost} onClick={() => setDraft(null)}>
                Fechar editor
              </button>
            </div>

            {/* ------------------------------------------ simulação */}
            <div className="border-t border-[#e3e8e3] pt-[14px] grid gap-[10px]">
              <h3 className="text-[15px] font-bold">Simular conversa</h3>
              <p className="text-[13px] text-[#5c6a60]">
                Dry-run: nada é enviado e nenhum lead é salvo. Escreva o
                comentário/DM inicial e, uma por linha, as respostas da pessoa
                (botão, e-mail, sim…).
              </p>
              <div className="grid gap-[10px] md:grid-cols-2">
                <label className={label}>
                  Mensagem inicial
                  <input
                    className={input}
                    value={simText}
                    onChange={(e) => setSimText(e.target.value)}
                  />
                </label>
                <label className={label}>
                  Respostas simuladas (uma por linha)
                  <textarea
                    className={input}
                    rows={3}
                    value={simReplies}
                    onChange={(e) => setSimReplies(e.target.value)}
                  />
                </label>
              </div>
              <div>
                <button className={btnGhost} disabled={busy} onClick={simulate}>
                  Simular
                </button>
              </div>
              {simResult && (
                <div className="grid gap-[8px]" aria-live="polite">
                  <p className="text-[13px]">
                    {simResult.wouldTrigger
                      ? `Dispararia${simResult.matchedKeyword ? ` (palavra “${simResult.matchedKeyword}”)` : ''} · fim: ${statusLabel[simResult.status] || simResult.status}`
                      : 'Não dispararia: a mensagem não contém a palavra-chave.'}
                  </p>
                  <div className="grid gap-[6px]">
                    {(simResult.transcript || []).map((entry: any, i: number) => (
                      <div
                        key={i}
                        className={`max-w-[85%] rounded-[14px] px-[12px] py-[8px] text-[14px] ${
                          entry.direction === 'OUT'
                            ? 'bg-[#e6f3e8] justify-self-end'
                            : entry.direction === 'IN'
                              ? 'bg-[#eef1ee] justify-self-start'
                              : 'bg-[#fffaf0] justify-self-center text-[12px] text-[#5c6a60]'
                        }`}
                      >
                        {entry.text || entry.note || entry.branch || '—'}
                        {entry.buttons?.length > 0 && (
                          <span className="flex flex-wrap gap-[6px] mt-[6px]">
                            {entry.buttons.map((b: any) => (
                              <span key={b.id} className={`${chip} bg-white border border-[#3d9a50] text-[#2e7d40]`}>
                                {b.title}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="text-[13px] text-[#5c6a60]">
                    Lead: {JSON.stringify(simResult.leadPreview?.fields || {})} ·
                    consentimento {simResult.leadPreview?.consent} ·{' '}
                    {simResult.leadPreview?.note}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default AutomationsComponent;
