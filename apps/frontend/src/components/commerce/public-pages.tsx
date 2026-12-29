'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { Button } from '@postmill-ai/react/form/button';

const input =
  'border border-newTableBorder rounded-[8px] px-[10px] py-[8px] bg-transparent w-full';

// Payload shapes from the public commerce API (frontend low: no `any`, so a
// contract change fails at compile time instead of at runtime).
interface CatalogItem {
  id: string;
  name: string;
  description?: string;
  priceCents: number | null;
  url?: string;
}
interface FormField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
}
interface Personalization {
  displayName: string;
  primaryColor: string;
  accentColor: string;
  logoUrl?: string;
  portalWelcome?: string;
}
interface PublicPagePayload {
  id: string;
  slug: string;
  title: string;
  data: {
    headline?: string;
    description?: string;
    catalog: CatalogItem[];
    formFields: FormField[];
    collectConsent?: boolean;
  };
  personalization: Personalization;
}
interface PortalPayload {
  brand: { id: string; name: string };
  personalization: Personalization;
  pages: { id: string; slug: string; title: string; publicPath: string }[];
  panel: {
    revenueCents: number | null;
    contacts: number;
    pageViews: number | null;
    formSubmits: number | null;
    truncated?: Record<string, boolean>;
  } | null;
  expiresAt: string;
}
const brl = (cents: number | null) =>
  cents === null
    ? 'Preço sob consulta'
    : (cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });

/**
 * Persistent visitor identifier — created/read ONLY after the visitor opts
 * in to tracking (LGPD; audit 2026-12-28 frontend H4 / commerce H3).
 * Never call this before that opt-in.
 */
function visitorKey() {
  const existing = window.localStorage.getItem('organicat-visitor');
  if (existing) return existing;
  const created = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
  window.localStorage.setItem('organicat-visitor', created);
  return created;
}

export function PublicSalesPage({
  pageId,
  slug,
}: {
  pageId: string;
  slug?: string;
}) {
  const fetch = useFetch();
  const [page, setPage] = useState<PublicPagePayload | null>(null);
  // Load failure and submit failure are separate states (audit 2026-12-28
  // frontend H3): a submit error must render inline and keep the form, the
  // catalog and everything the visitor typed — never replace the page.
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [sending, setSending] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [sent, setSent] = useState(false);
  const [optInPending, setOptInPending] = useState(false);
  const utm = useMemo(() => {
    if (typeof window === 'undefined') return {};
    const params = new URLSearchParams(window.location.search);
    const out: Record<string, string> = {};
    for (const key of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
    ]) {
      const value = params.get(key);
      if (value) out[key] = value;
    }
    return out;
  }, []);

  const viewRecorded = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Initial load carries no visitor identifier: tracking has not been
      // consented to yet, so nothing is created, stored or sent.
      const response = await fetch(
        '/public/commerce/pages/' +
          pageId +
          (slug ? '?slug=' + encodeURIComponent(slug) : ''),
      );
      if (!response.ok) throw Error('unavailable');
      const payload = await response.json();
      if (!cancelled) setPage(payload);
    })().catch(() => {
      if (!cancelled) setLoadError('Página indisponível.');
    });
    return () => {
      cancelled = true;
    };
  }, [fetch, pageId, slug]);

  // Only after tracking opt-in: create/read the visitor identifier, fetch
  // the A/B variant for it and record the view — once per page mount.
  useEffect(() => {
    if (!page || !tracking || viewRecorded.current) return;
    viewRecorded.current = true;
    const visitor = visitorKey();
    fetch(
      '/public/commerce/pages/' +
        pageId +
        '?tracking=1&visitor=' +
        encodeURIComponent(visitor),
    )
      .then(async (response) => {
        if (response.ok) setPage(await response.json());
      })
      .catch(() => undefined);
    fetch('/public/commerce/pages/' + pageId + '/view', {
      method: 'POST',
      body: JSON.stringify({ trackingConsent: true, visitorKey: visitor, utm }),
    }).catch(() => undefined);
  }, [fetch, page, pageId, tracking, utm]);

  if (loadError)
    return (
      <main className="p-[24px]">
        <p role="alert">{loadError}</p>
      </main>
    );
  if (!page)
    return (
      <main className="p-[24px]">
        <p role="status">Carregando…</p>
      </main>
    );
  const theme = page.personalization;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setSubmitError('');
    try {
      const response = await fetch(
        '/public/commerce/pages/' + pageId + '/submit',
        {
          method: 'POST',
          // Visitor identifier and UTM are sent only with tracking opt-in.
          body: JSON.stringify({
            fields,
            consent,
            trackingConsent: tracking,
            ...(tracking ? { visitorKey: visitorKey(), utm } : {}),
          }),
        },
      );
      if (response.ok) {
        const payload = await response.json().catch(() => null);
        // Double opt-in obrigatório: tell the lead to confirm by e-mail;
        // without it the brand cannot contact them.
        setOptInPending(!!payload?.optInRequired);
        setSent(true);
      } else setSubmitError('Confira os campos e tente de novo.');
    } catch {
      setSubmitError(
        'Não foi possível enviar agora. Confira sua conexão e tente de novo.',
      );
    } finally {
      setSending(false);
    }
  };
  return (
    <main className="max-w-[720px] mx-auto p-[24px] grid gap-[16px]">
      {theme.logoUrl && (
        <img
          src={theme.logoUrl}
          alt={theme.displayName}
          width={160}
          height={48}
          referrerPolicy="no-referrer"
          className="max-w-[160px] object-contain"
        />
      )}
      <h1 className="text-[28px]" style={{ color: theme.primaryColor }}>
        {page.data.headline || page.title}
      </h1>
      {page.data.description && <p>{page.data.description}</p>}
      <ul className="grid gap-[12px]">
        {page.data.catalog.map((item) => (
          <li
            key={item.id}
            className="border border-newTableBorder rounded-[12px] p-[16px] grid gap-[6px]"
          >
            <strong>{item.name}</strong>
            {item.description && <span>{item.description}</span>}
            <span style={{ color: theme.accentColor }}>
              {brl(item.priceCents)}
            </span>
            {typeof item.url === 'string' &&
              item.url.startsWith('https://') && (
                <a
                  className="underline"
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver produto
                </a>
              )}
          </li>
        ))}
      </ul>
      {sent ? (
        <p role="status">
          {optInPending
            ? 'Recebido! Enviamos um link de confirmação para o seu e-mail. Confirme por lá para a marca poder entrar em contato — sem a confirmação, nenhum contato será feito.'
            : 'Recebido. Obrigado!'}
        </p>
      ) : (
        <form className="grid gap-[12px]" onSubmit={submit}>
          {page.data.formFields.map((field) => (
            <label key={field.key} className="grid gap-[4px]">
              {field.label}
              {field.required ? ' *' : ''}
              {field.type === 'textarea' ? (
                <textarea
                  className={input}
                  required={!!field.required}
                  aria-required={!!field.required}
                  value={fields[field.key] || ''}
                  onChange={(e) =>
                    setFields((c) => ({ ...c, [field.key]: e.target.value }))
                  }
                />
              ) : (
                <input
                  className={input}
                  required={!!field.required}
                  aria-required={!!field.required}
                  type={
                    field.type === 'email'
                      ? 'email'
                      : field.type === 'phone'
                        ? 'tel'
                        : 'text'
                  }
                  value={fields[field.key] || ''}
                  onChange={(e) =>
                    setFields((c) => ({ ...c, [field.key]: e.target.value }))
                  }
                />
              )}
            </label>
          ))}
          {page.data.collectConsent !== false && (
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />{' '}
              Aceito ser contatado sobre este interesse. Para confirmar,
              enviaremos um link ao e-mail informado — o contato só acontece
              depois dessa confirmação.
            </label>
          )}
          <p className="text-[13px]">
            Privacidade: os dados enviados são usados apenas para responder a
            este interesse pela marca responsável por esta página. Você pode
            pedir acesso, correção ou exclusão dos seus dados a qualquer momento
            pelos canais da marca. O rastreamento de origem é opcional e só
            acontece se você aceitar abaixo.
          </p>
          <label>
            <input
              type="checkbox"
              checked={tracking}
              onChange={(e) => setTracking(e.target.checked)}
            />{' '}
            Aceito o rastreamento opcional de origem (UTM).
          </label>
          {submitError && <p role="alert">{submitError}</p>}
          <Button type="submit" disabled={sending} loading={sending}>
            {sending ? 'Enviando…' : 'Enviar'}
          </Button>
        </form>
      )}
    </main>
  );
}

export function PublicPortal({ token }: { token: string }) {
  const fetch = useFetch();
  const [data, setData] = useState<PortalPayload | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const response = await fetch(
        '/public/commerce/portal/' + encodeURIComponent(token),
      );
      if (!response.ok) throw Error('unavailable');
      const payload = await response.json();
      if (!cancelled) setData(payload);
    })().catch(() => {
      if (!cancelled) setError('Portal indisponível ou link expirado.');
    });
    return () => {
      cancelled = true;
    };
  }, [fetch, token]);
  if (error)
    return (
      <main className="p-[24px]">
        <p role="alert">{error}</p>
      </main>
    );
  if (!data)
    return (
      <main className="p-[24px]">
        <p role="status">Carregando…</p>
      </main>
    );
  const theme = data.personalization;
  const panel = data.panel;
  return (
    <main className="max-w-[720px] mx-auto p-[24px] grid gap-[16px]">
      {theme.logoUrl && (
        <img
          src={theme.logoUrl}
          alt={theme.displayName}
          width={160}
          height={48}
          referrerPolicy="no-referrer"
          className="max-w-[160px] object-contain"
        />
      )}
      <h1 className="text-[28px]" style={{ color: theme.primaryColor }}>
        {theme.displayName || data.brand.name}
      </h1>
      {theme.portalWelcome && <p>{theme.portalWelcome}</p>}
      {panel && (
        <section className="border border-newTableBorder rounded-[12px] p-[16px] grid gap-[6px]">
          <strong>Resultados</strong>
          <span>
            Receita:{' '}
            {panel.revenueCents === null
              ? 'sem dados'
              : brl(panel.revenueCents)}
          </span>
          <span>Contatos: {panel.contacts}</span>
          <span>Visitas às páginas: {panel.pageViews ?? 'sem dados'}</span>
          <span>Formulários: {panel.formSubmits ?? 'sem dados'}</span>
          {panel.truncated && Object.values(panel.truncated).some(Boolean) && (
            <span>Amostra parcial: os números acima não são totais.</span>
          )}
        </section>
      )}
      <section className="grid gap-[8px]">
        <strong>Páginas publicadas</strong>
        {data.pages.map((page) => (
          <a key={page.id} className="underline" href={page.publicPath}>
            {page.title}
          </a>
        ))}
        {!data.pages.length && <p>Nenhuma página publicada.</p>}
      </section>
      <p className="text-[13px]">
        Link válido até {new Date(data.expiresAt).toLocaleDateString('pt-BR')}.
      </p>
    </main>
  );
}

/**
 * Double opt-in confirmation page (decisão 2026-12-28), pt-BR. The token
 * arrives in the e-mailed link; confirmation happens only on the explicit
 * button click (POST), so mail-scanner prefetching of the link can never
 * confirm a lead. Without confirmation the lead is not contactable.
 */
export function PublicOptInConfirm({ token }: { token: string }) {
  const fetch = useFetch();
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>(
    'idle',
  );
  const [message, setMessage] = useState('');
  const confirm = async () => {
    if (state === 'sending' || state === 'done') return;
    setState('sending');
    try {
      const response = await fetch('/public/commerce/opt-in/confirm', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      const payload = response.ok ? await response.json() : null;
      if (payload?.confirmed) {
        setState('done');
        setMessage(
          payload.message ||
            'Cadastro confirmado! A marca já pode entrar em contato com você.',
        );
      } else {
        setState('error');
        setMessage(
          payload?.message ||
            'Link inválido ou expirado. Peça um novo link na página onde você se cadastrou.',
        );
      }
    } catch {
      setState('error');
      setMessage(
        'Não foi possível confirmar agora. Confira sua conexão e tente de novo.',
      );
    }
  };
  return (
    <main className="max-w-[560px] mx-auto p-[24px] grid gap-[16px]">
      <h1 className="text-[24px]">Confirmar cadastro</h1>
      {state === 'done' ? (
        <p role="status">{message}</p>
      ) : (
        <>
          <p>
            Você pediu para ser contatado por uma marca. Para confirmar que
            este e-mail é seu, clique no botão abaixo. Sem essa confirmação,
            nenhum contato será feito.
          </p>
          {state === 'error' && <p role="alert">{message}</p>}
          <Button
            type="button"
            onClick={confirm}
            disabled={state === 'sending'}
            loading={state === 'sending'}
          >
            {state === 'sending' ? 'Confirmando…' : 'Confirmar meu cadastro'}
          </Button>
        </>
      )}
    </main>
  );
}
