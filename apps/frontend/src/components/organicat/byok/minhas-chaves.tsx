'use client';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';

/**
 * Minhas chaves de IA — BYOK facilitado (decisão João 2026-12-29: BYOK por
 * enquanto, sem IA paga pela plataforma). Um lugar só, por tarefa, com
 * provedor recomendado, guia pt-BR, link direto para pegar a chave,
 * colar + testar (endpoints existentes, chave criptografada no backend,
 * nunca exibida de volta) e status pronto/falta por tarefa. A mesma chave
 * é reaproveitada entre tarefas quando o provedor cobre várias.
 */
interface Task {
  key: string;
  title: string;
  desc: string;
  provider: string;
  providerName: string;
  kind: 'media' | 'ai';
  getKeyUrl: string;
  steps: string[];
  studioHref?: string;
  alsoCovers?: string[];
}
const TASKS: Task[] = [
  { key: 'texto', title: 'Texto e copy', desc: 'Legendas, ideias e roteiros com IA.', provider: 'openai', providerName: 'OpenAI', kind: 'ai', getKeyUrl: 'https://platform.openai.com/api-keys', steps: ['Entre na sua conta OpenAI.', 'Clique em “Create new secret key”.', 'Copie a chave (começa com sk-) e cole aqui.'], alsoCovers: ['Imagem (OpenAI)'] },
  { key: 'imagem', title: 'Imagem', desc: 'Imagens geradas para os posts.', provider: 'fal', providerName: 'fal.ai', kind: 'media', getKeyUrl: 'https://fal.ai/dashboard/keys', steps: ['Entre no fal.ai.', 'Abra Dashboard → API Keys.', 'Crie uma chave e cole aqui.'], studioHref: '/media/fal', alsoCovers: ['Vídeo (fal.ai)'] },
  { key: 'video', title: 'Vídeo', desc: 'Vídeos gerados por IA.', provider: 'fal', providerName: 'fal.ai (mesma chave da imagem)', kind: 'media', getKeyUrl: 'https://fal.ai/dashboard/keys', steps: ['Use a mesma chave do fal.ai da tarefa Imagem.'], studioHref: '/media/fal' },
  { key: 'voz', title: 'Minha voz (narração)', desc: 'Narração em pt-BR e clone da sua voz.', provider: 'elevenlabs', providerName: 'ElevenLabs', kind: 'media', getKeyUrl: 'https://elevenlabs.io/app/settings/api-keys', steps: ['Entre no ElevenLabs.', 'Configurações → API Keys → criar.', 'Cole a chave aqui e teste.'], studioHref: '/media/elevenlabs' },
  { key: 'avatar', title: 'Criar meu avatar', desc: 'Seu rosto falando os roteiros, via HeyGen.', provider: 'heygen', providerName: 'HeyGen', kind: 'media', getKeyUrl: 'https://app.heygen.com/settings/api', steps: ['Entre no HeyGen.', 'Settings → API → copie sua chave.', 'Cole aqui, teste e abra o estúdio de avatar.'], studioHref: '/media/heygen' },
  { key: 'legendas', title: 'Legendas automáticas', desc: 'Transcrição e legenda dos vídeos.', provider: 'deepgram', providerName: 'Deepgram', kind: 'media', getKeyUrl: 'https://console.deepgram.com/', steps: ['Entre no Deepgram.', 'Crie um projeto e uma API Key.', 'Cole a chave aqui.'], studioHref: '/media/deepgram' },
];

const TaskCard: React.FC<{ task: Task; configured: boolean; onSaved: () => void }> = ({ task, configured, onSaved }) => {
  const fetch = useFetch();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const base = task.kind === 'media' ? '/settings/media/config' : '/settings/ai/config';
  const needsConsent = task.key === 'avatar' || task.key === 'voz';

  const test = async () => {
    if (!key.trim()) { setMsg({ ok: false, text: 'Cole a chave primeiro.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const res = await fetch(`${base}/${task.provider}/test`, { method: 'POST', body: JSON.stringify({ credentials: { apiKey: key.trim() } }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok !== false) setMsg({ ok: true, text: 'Chave válida ✓ Pode salvar.' });
      else setMsg({ ok: false, text: 'Chave recusada pelo provedor. Confira se copiou inteira e se a conta tem saldo.' });
    } catch { setMsg({ ok: false, text: 'Não consegui testar agora. Tente de novo.' }); }
    setBusy(false);
  };
  const save = async () => {
    if (needsConsent && !consent) { setMsg({ ok: false, text: 'Confirme o consentimento de imagem/voz para continuar.' }); return; }
    if (!key.trim()) { setMsg({ ok: false, text: 'Cole a chave primeiro.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const res = await fetch(`${base}/${task.provider}`, { method: 'PUT', body: JSON.stringify({ credentials: { apiKey: key.trim() }, enabled: true }) });
      if (res.ok) { setKey(''); setMsg({ ok: true, text: 'Salvo e criptografado ✓' }); onSaved(); }
      else setMsg({ ok: false, text: 'Não salvou. Confira a chave e tente de novo.' });
    } catch { setMsg({ ok: false, text: 'Erro de conexão ao salvar.' }); }
    setBusy(false);
  };

  return (
    <section className="rounded-[16px] border border-[#e3e8e3] bg-white p-[20px] shadow-sm">
      <div className="flex flex-wrap items-center gap-[10px]">
        <h3 className="text-[18px] font-[700] text-[#17201a]">{task.title}</h3>
        <span className={`rounded-full px-[10px] py-[3px] text-[12px] font-[600] ${configured ? 'bg-[#e6f3e8] text-[#2e7d40]' : 'bg-[#fdf0e2] text-[#9a5b13]'}`}>{configured ? 'Pronto ✓' : 'Falta a chave'}</span>
        <span className="text-[13px] text-[#5c6a60]">Recomendado: {task.providerName}</span>
      </div>
      <p className="mt-[6px] text-[14px] text-[#5c6a60]">{task.desc}{task.alsoCovers ? ` A mesma chave cobre: ${task.alsoCovers.join(', ')}.` : ''}</p>
      <ol className="mt-[10px] list-decimal ps-[20px] text-[13px] leading-[1.8] text-[#5c6a60]">
        {task.steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <a href={task.getKeyUrl} target="_blank" rel="noreferrer" className="mt-[6px] inline-block text-[13px] font-[600] text-[#2e7d40] underline">Pegar minha chave no {task.providerName} ↗</a>
      {needsConsent && (
        <label className="mt-[12px] flex items-start gap-[8px] text-[13px] text-[#17201a]">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-[2px] h-[18px] w-[18px]" />
          <span>Confirmo que a {task.key === 'avatar' ? 'imagem' : 'voz'} é minha (ou tenho autorização escrita) e autorizo o uso para gerar meus vídeos. O conteúdo gerado será rotulado como IA quando a rede exigir.</span>
        </label>
      )}
      <div className="mt-[12px] flex flex-col gap-[8px] sm:flex-row">
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Cole sua chave aqui" autoComplete="off"
          className="min-h-[44px] flex-1 rounded-[10px] border border-[#e3e8e3] px-[14px] text-[14px]" aria-label={`Chave ${task.providerName}`} />
        <button type="button" disabled={busy} onClick={test} className="min-h-[44px] rounded-[10px] border border-[#e3e8e3] px-[16px] text-[14px] font-[600] disabled:opacity-50">Testar</button>
        <button type="button" disabled={busy} onClick={save} className="min-h-[44px] rounded-[10px] bg-[#2e9e4f] px-[16px] text-[14px] font-[600] text-white disabled:opacity-50">Salvar chave</button>
      </div>
      {msg && <p role="status" className={`mt-[8px] text-[13px] font-[600] ${msg.ok ? 'text-[#2e7d40]' : 'text-[#b3261e]'}`}>{msg.text}</p>}
      {configured && task.studioHref && <Link href={task.studioHref} className="mt-[10px] inline-block text-[14px] font-[600] text-[#2e7d40]">Abrir {task.title} →</Link>}
      {task.key === 'avatar' && <p className="mt-[8px] text-[13px] text-[#5c6a60]">No estúdio: escolha um avatar pronto, envie sua foto falante ou crie o seu na conta HeyGen — ele aparece aqui automaticamente.</p>}
      {task.key === 'voz' && <p className="mt-[8px] text-[13px] text-[#5c6a60]">No estúdio: vozes prontas em português ou clone da sua voz a partir de um áudio curto.</p>}
    </section>
  );
};

export const MinhasChaves: React.FC = () => {
  const fetch = useFetch();
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const load = useCallback(async () => {
    const out: Record<string, boolean> = {};
    try {
      const [m, a] = await Promise.all([fetch('/settings/media/config'), fetch('/settings/ai/config')]);
      if (m.ok) { const d = await m.json(); for (const p of d.providers || []) out[`media:${p.identifier}`] = !!(p.isConfigured && p.enabled !== false); }
      if (a.ok) { const d = await a.json(); for (const p of d.providers || []) out[`ai:${p.identifier}`] = !!p.isConfigured; }
    } catch { /* status fica "falta" */ }
    setConfigured(out);
  }, [fetch]);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-[16px] p-[20px] mobile:p-[14px]">
      <div>
        <h1 className="text-[26px] font-[700] text-[#17201a]">Minhas chaves de IA</h1>
        <p className="mt-[6px] text-[14px] leading-relaxed text-[#5c6a60]">Você usa suas próprias contas de IA (BYOK): paga só o que usar, direto ao provedor, sem mensalidade extra aqui. Cole a chave uma vez por tarefa — ela fica criptografada e nunca aparece de volta.</p>
      </div>
      {TASKS.map((task) => <TaskCard key={task.key} task={task} configured={!!configured[`${task.kind}:${task.provider}`]} onSaved={load} />)}
      <p className="text-[13px] text-[#5c6a60]">Quer outro provedor? <Link href="/settings/content/ai-media" className="font-[600] text-[#2e7d40] underline">Ver todos os provedores de mídia</Link> · <Link href="/settings/ai/llm-providers" className="font-[600] text-[#2e7d40] underline">provedores de texto</Link>.</p>
    </div>
  );
};
