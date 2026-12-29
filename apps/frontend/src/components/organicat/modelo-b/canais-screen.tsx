'use client';

import React, { FC, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useToaster } from '@postmill-ai/react/toaster/toaster';
import { useModals } from '@postmill-ai/frontend/components/layout/new-modal';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { PlatformIcon } from '@postmill-ai/frontend/components/shared/platform-icon';
import {
  AddProviderComponent,
  useAddProvider,
} from '@postmill-ai/frontend/components/launches/add.provider.component';
import { saasChannelState } from '@postmill-ai/frontend/components/launches/helpers/add-channel-visibility';
import { resolveOAuthStart } from '@postmill-ai/frontend/components/launches/helpers/oauth-start';
import { resolveReconnectAction } from '@postmill-ai/frontend/components/launches/helpers/reconnect-url';
import { modeloB } from './theme';
import { LeafLogo } from './calendar-top-nav';

/**
 * Organicat modelo B — "Conectar canais" screen.
 *
 * Reference: frontend-direcoes/media-generation-organicat-b-canais-*.webp
 * (top nav with the dark "Conectar canais" pill, 1 Conectar / 2 Autorizar /
 * 3 Escolher conta steps, connected-count banner, available-channels grid).
 *
 * Easy-SaaS rules, reusing the existing add.provider / settings-channels
 * logic instead of forking it:
 * - Customers only ever click "+ Conectar" and go through the provider's own
 *   consent (OAuth start via `/integrations/social/:identifier`, validated
 *   with `resolveOAuthStart` exactly like AddProviderComponent). They never
 *   see a credential/app form here.
 * - A channel with no platform app configured (`saasChannelState` ===
 *   'coming-soon', or a credential-form flow) shows "Em breve", disabled.
 * - Super-admins keep the advanced area (platform apps + own-app credential
 *   forms) — rendered by the page below this screen, not here.
 * - Permission gates stay: connecting requires channels:create, managing
 *   (enable/disable) requires channels:update; the backend still enforces.
 */

interface SocialProvider {
  identifier: string;
  name: string;
  isExternal?: boolean;
  isWeb3?: boolean;
  isChromeExtension?: boolean;
  authType?: 'oauth1' | 'oauth2' | 'token' | 'direct' | null;
  customFields?: unknown;
  platformConfigured?: boolean;
  orgConfigured?: boolean;
  [key: string]: unknown;
}

interface ConnectedAccount {
  id: string;
  name: string;
  identifier: string;
  picture?: string;
  display?: string | null;
  disabled?: boolean;
  inBetweenSteps?: boolean;
  refreshNeeded?: boolean;
  providerConfigId?: string | null;
  customFields?: unknown;
  isCustomFields?: boolean;
}

interface FeaturedChannel {
  /** Primary provider identifier used to start the connect flow. */
  identifier: string;
  /** Identifiers that count as "connected" for this card. */
  aliases: string[];
  name: string;
  description: string;
}

// The six cards from the reference board, in board order. Every other
// channel stays reachable through "Ver todos os canais" (the existing
// AddProvider modal), so nothing the product supports is lost.
const FEATURED: FeaturedChannel[] = [
  {
    identifier: 'instagram',
    aliases: ['instagram', 'instagram-standalone'],
    name: 'Instagram',
    description: 'Conecte para publicar fotos, Reels e Stories',
  },
  {
    identifier: 'facebook',
    aliases: ['facebook'],
    name: 'Facebook',
    description: 'Conecte para publicar na sua Página e alcançar sua audiência',
  },
  {
    identifier: 'tiktok',
    aliases: ['tiktok'],
    name: 'TikTok',
    description: 'Conecte para publicar Reels e vídeos curtos',
  },
  {
    identifier: 'youtube',
    aliases: ['youtube'],
    name: 'YouTube',
    description: 'Conecte para publicar vídeos e Shorts',
  },
  {
    identifier: 'linkedin',
    aliases: ['linkedin', 'linkedin-page'],
    name: 'LinkedIn',
    description: 'Conecte para compartilhar publicações profissionais',
  },
  {
    identifier: 'threads',
    aliases: ['threads'],
    name: 'Threads',
    description: 'Conecte para publicar threads e engajar com sua audiência',
  },
];

const NAV_ITEMS = [
  { key: 'overview', label: 'Visão Geral', href: '/dashboard', active: false },
  { key: 'content', label: 'Conteúdo', href: '/files', active: false },
  { key: 'calendar', label: 'Calendário', href: '/posts', active: false },
  {
    key: 'channels',
    label: 'Conectar canais',
    href: '/settings/channels',
    active: true,
  },
  { key: 'analytics', label: 'Analytics', href: '/analytics', active: false },
  { key: 'inbox', label: 'Caixa de entrada', href: '/replies', active: false },
  { key: 'settings', label: 'Configurações', href: '/settings', active: false },
] as const;

const GREEN = '#2e9e4f';
const DARK_PILL = '#2f353b';

const handleOf = (account: ConnectedAccount): string => {
  const raw = (account.display || account.name || '').trim();
  if (!raw) return 'Conta conectada';
  return raw.startsWith('@') || raw.includes(' ') ? raw : `@${raw}`;
};

const ManageChannelModal: FC<{
  channel: FeaturedChannel;
  accounts: ConnectedAccount[];
  canCreate: boolean;
  canUpdate: boolean;
  isSuperAdmin: boolean;
  onConnect: () => void;
  onReconnect: (account: ConnectedAccount) => void;
  onToggle: (account: ConnectedAccount) => Promise<void>;
  close: () => void;
}> = ({
  channel,
  accounts,
  canCreate,
  canUpdate,
  isSuperAdmin,
  onConnect,
  onReconnect,
  onToggle,
  close,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  return (
    <div
      className="flex flex-col gap-[14px] w-[440px] max-w-full"
      style={{ color: modeloB.text }}
    >
      <div className="flex flex-col gap-[8px]">
        {accounts.map((account) => (
          <div
            key={account.id}
            className="flex items-center gap-[12px] rounded-[12px] border px-[14px] py-[12px]"
            style={{ borderColor: modeloB.border, backgroundColor: '#fff' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={account.picture || '/no-picture.jpg'}
              alt=""
              className="w-[40px] h-[40px] rounded-full object-cover shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/no-picture.jpg';
              }}
            />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-[600] truncate">
                {handleOf(account)}
              </div>
              <div
                className="text-[12px]"
                style={{
                  color: account.refreshNeeded
                    ? '#b45309'
                    : account.disabled
                      ? modeloB.muted
                      : modeloB.greenDark,
                }}
              >
                {account.refreshNeeded
                  ? 'Reconectar necessário'
                  : account.disabled
                    ? 'Desativada'
                    : account.inBetweenSteps
                      ? 'Conexão incompleta'
                      : 'Conectada'}
              </div>
            </div>
            <div className="flex items-center gap-[8px] shrink-0">
              {account.refreshNeeded && canCreate && (
                <button
                  type="button"
                  onClick={() => onReconnect(account)}
                  className="h-[34px] px-[14px] rounded-[8px] text-[13px] font-[600] text-white"
                  style={{ backgroundColor: GREEN }}
                >
                  Reconectar
                </button>
              )}
              {canUpdate && (
                <button
                  type="button"
                  disabled={busyId === account.id}
                  onClick={async () => {
                    setBusyId(account.id);
                    try {
                      await onToggle(account);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="h-[34px] px-[14px] rounded-[8px] text-[13px] font-[500] border disabled:opacity-50"
                  style={{ borderColor: modeloB.border, color: modeloB.muted }}
                >
                  {account.disabled ? 'Ativar' : 'Desativar'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {canCreate && (
        <button
          type="button"
          onClick={() => {
            close();
            onConnect();
          }}
          className="h-[42px] rounded-[8px] text-[14px] font-[600] text-white"
          style={{ backgroundColor: GREEN }}
        >
          + Conectar outra conta de {channel.name}
        </button>
      )}
      {isSuperAdmin && (
        <p className="text-[12px] text-center" style={{ color: modeloB.muted }}>
          Apps da plataforma e credenciais próprias ficam na área avançada,
          abaixo da lista de canais.
        </p>
      )}
    </div>
  );
};

export const CanaisScreen: FC = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const modals = useModals();
  const permissions = usePermissions();
  const user = useUser();
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);

  const isSuperAdmin = permissions.isSuperAdmin;
  // Optimistic while permissions load (same pattern as the existing shell);
  // the backend 403s regardless — this is UI gating only.
  const canCreate =
    !permissions.isResolved || permissions.hasPermission('channels', 'create');
  const canUpdate =
    !permissions.isResolved || permissions.hasPermission('channels', 'update');

  // Same source as useAddProvider: GET /integrations -> { social, article }.
  const {
    data: catalog,
    error: catalogError,
    mutate: mutateCatalog,
  } = useSWR<{ social: SocialProvider[]; article: unknown[] }>(
    '/integrations',
    async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('catalog_load_failed');
      const json = await res.json().catch(() => null);
      return {
        social: Array.isArray(json?.social) ? json.social : [],
        article: Array.isArray(json?.article) ? json.article : [],
      };
    },
    { revalidateOnFocus: false }
  );

  // Shared SWR key: the fetcher must resolve to the bare array (see
  // useIntegrationList / channels.tab) or other consumers crash.
  const {
    data: connected,
    error: connectedError,
    mutate: mutateConnected,
  } = useSWR<ConnectedAccount[]>(
    '/integrations/list',
    async (url: string) => {
      const res = await fetch(url);
      const json = res.ok ? await res.json().catch(() => null) : null;
      return Array.isArray(json?.integrations) ? json.integrations : [];
    },
    { revalidateOnFocus: false, fallbackData: [] }
  );

  const addChannel = useAddProvider(() => mutateConnected());

  const providersById = useMemo(() => {
    const map = new Map<string, SocialProvider>();
    for (const p of catalog?.social || []) map.set(p.identifier, p);
    return map;
  }, [catalog]);

  const accountsByChannel = useMemo(() => {
    const map = new Map<string, ConnectedAccount[]>();
    for (const channel of FEATURED) {
      map.set(
        channel.identifier,
        (connected || []).filter((a) => channel.aliases.includes(a.identifier))
      );
    }
    return map;
  }, [connected]);

  const connectedCount = useMemo(
    () =>
      (connected || []).filter((a) => !a.disabled && !a.inBetweenSteps).length,
    [connected]
  );

  const displayName =
    [user?.profile?.name, user?.profile?.lastName].filter(Boolean).join(' ') ||
    (user as any)?.name ||
    '';
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part: string) => part[0]!.toUpperCase())
      .join('') || 'O';

  /** Provider that would start this card's connect flow, if any. */
  const providerFor = useCallback(
    (channel: FeaturedChannel): SocialProvider | undefined =>
      providersById.get(channel.identifier) ||
      channel.aliases
        .map((alias) => providersById.get(alias))
        .find(Boolean),
    [providersById]
  );

  /**
   * Customer view of a card: 'connect' only when a platform/org app exists
   * and the flow is plain OAuth consent. Credential-form, token, external,
   * web3 or extension flows are never shown to customers — "Em breve".
   * Super-admins keep every flow via the existing AddProvider modal.
   */
  const cardState = useCallback(
    (channel: FeaturedChannel): 'connect' | 'coming-soon' => {
      const provider = providerFor(channel);
      if (!provider) return 'coming-soon';
      if (isSuperAdmin) return 'connect';
      const needsCredentialForm =
        !!provider.customFields ||
        !!provider.isExternal ||
        !!provider.isWeb3 ||
        !!provider.isChromeExtension ||
        provider.authType === 'token' ||
        provider.authType === 'direct';
      if (needsCredentialForm) return 'coming-soon';
      return saasChannelState(provider) === 'connect'
        ? 'connect'
        : 'coming-soon';
    },
    [providerFor, isSuperAdmin]
  );

  const startOAuth = useCallback(
    async (url: string, key: string) => {
      setConnecting(key);
      try {
        const response = await fetch(url);
        const data = await response.json().catch(() => ({}));
        const start = resolveOAuthStart(response, data);
        if (!start.ok || !start.url) {
          toaster.show(
            'Não foi possível iniciar a conexão. Tente novamente em instantes.',
            'warning'
          );
          setConnecting(null);
          return;
        }
        window.location.href = start.url;
      } catch {
        toaster.show(
          'Não foi possível iniciar a conexão. Tente novamente em instantes.',
          'warning'
        );
        setConnecting(null);
      }
    },
    [fetch, toaster]
  );

  const connect = useCallback(
    (channel: FeaturedChannel) => {
      const provider = providerFor(channel);
      if (!provider || connecting) return;
      const plainOAuth =
        !provider.customFields &&
        !provider.isExternal &&
        !provider.isWeb3 &&
        !provider.isChromeExtension &&
        provider.authType !== 'token' &&
        provider.authType !== 'direct';
      if (!plainOAuth) {
        // Only reachable for super-admins (customers see "Em breve"):
        // reuse the existing add.provider flow for this one provider.
        modals.openModal({
          title: `Conectar ${channel.name}`,
          withCloseButton: true,
          children: (
            <AddProviderComponent
              social={[provider as any]}
              article={[]}
              invite={false}
              update={() => mutateConnected()}
            />
          ),
        });
        return;
      }
      void startOAuth(
        `/integrations/social/${encodeURIComponent(provider.identifier)}`,
        channel.identifier
      );
    },
    [providerFor, connecting, modals, mutateConnected, startOAuth]
  );

  const reconnect = useCallback(
    (account: ConnectedAccount) => {
      const action = resolveReconnectAction({
        providerIdentifier: account.identifier,
        integrationId: account.id,
        providerConfigId: account.providerConfigId,
        customFields: account.customFields,
        isCustomFields: account.isCustomFields,
      });
      if (action.kind === 'settings') {
        // Credential-form channel: customers never see that form. Only a
        // super-admin can reconnect it, from the advanced area below.
        toaster.show(
          isSuperAdmin
            ? 'Reconecte este canal na área avançada, abaixo da lista.'
            : 'Este canal precisa de ajuda do suporte para reconectar.',
          'warning'
        );
        modals.closeAll();
        return;
      }
      modals.closeAll();
      void startOAuth(action.url, account.identifier);
    },
    [isSuperAdmin, modals, startOAuth, toaster]
  );

  const toggleAccount = useCallback(
    async (account: ConnectedAccount) => {
      const res = await fetch(
        account.disabled ? '/integrations/enable' : '/integrations/disable',
        { method: 'POST', body: JSON.stringify({ id: account.id }) }
      ).catch(() => null);
      if (!res?.ok) {
        toaster.show(
          account.disabled
            ? 'Não foi possível ativar o canal.'
            : 'Não foi possível desativar o canal.',
          'warning'
        );
        return;
      }
      toaster.show(
        account.disabled ? 'Canal ativado.' : 'Canal desativado.',
        'success'
      );
      await mutateConnected();
    },
    [fetch, mutateConnected, toaster]
  );

  const manage = useCallback(
    (channel: FeaturedChannel) => {
      modals.openModal({
        title: `Gerenciar ${channel.name}`,
        withCloseButton: true,
        children: (close) => (
          <ManageChannelModal
            channel={channel}
            accounts={accountsByChannel.get(channel.identifier) || []}
            canCreate={canCreate && cardState(channel) === 'connect'}
            canUpdate={canUpdate}
            isSuperAdmin={isSuperAdmin}
            onConnect={() => connect(channel)}
            onReconnect={reconnect}
            onToggle={toggleAccount}
            close={close}
          />
        ),
      });
    },
    [
      modals,
      accountsByChannel,
      canCreate,
      canUpdate,
      isSuperAdmin,
      cardState,
      connect,
      reconnect,
      toggleAccount,
    ]
  );

  const visibleChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? FEATURED.filter((c) => c.name.toLowerCase().includes(q))
      : FEATURED;
  }, [search]);

  const loading = !catalog && !catalogError;
  const loadFailed = !!catalogError || !!connectedError;

  return (
    <div
      className="w-full rounded-[16px] overflow-hidden"
      style={{
        backgroundColor: '#fbfcfb',
        color: modeloB.text,
        border: `1px solid ${modeloB.border}`,
        boxShadow: modeloB.shadowCard,
      }}
    >
      {/* Top nav — dark pill on the active item, per the reference board. */}
      <header
        className="flex items-center gap-[18px] flex-wrap px-[28px] py-[14px] bg-white"
        style={{ borderBottom: `1px solid ${modeloB.border}` }}
      >
        <Link href="/dashboard" className="flex items-center gap-[10px] shrink-0">
          <LeafLogo size={40} />
          <span className="text-[28px] leading-none font-[700] tracking-[-0.5px]">
            Organicat
          </span>
        </Link>
        <nav
          className="flex items-center gap-[4px] flex-wrap mx-auto"
          aria-label="Navegação principal"
        >
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={clsx(
                'px-[16px] py-[8px] rounded-[8px] text-[15px] whitespace-nowrap transition-colors',
                item.active
                  ? 'font-[600] text-white shadow-[inset_0_-3px_0_#2e9e4f]'
                  : 'font-[500] hover:bg-[#eef6ee]'
              )}
              style={
                item.active
                  ? { backgroundColor: DARK_PILL }
                  : { color: '#4b5563' }
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-[10px] shrink-0 ms-auto">
          {searchOpen && (
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar canal…"
              aria-label="Buscar canal"
              className="h-[38px] w-[170px] rounded-full border px-[14px] text-[14px] outline-none focus:border-[#2e9e4f]"
              style={{ borderColor: modeloB.border, color: modeloB.text }}
            />
          )}
          <button
            type="button"
            aria-label="Buscar canal"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen((open) => !open);
              if (searchOpen) setSearch('');
            }}
            className="w-[38px] h-[38px] flex items-center justify-center rounded-full hover:bg-[#eef6ee] transition-colors"
            style={{ color: '#4b5563' }}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>
          <Link
            href="/notifications"
            aria-label="Notificações"
            className="relative w-[38px] h-[38px] flex items-center justify-center rounded-full hover:bg-[#eef6ee] transition-colors"
            style={{ color: '#4b5563' }}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
              <path d="M13.7 20a2 2 0 0 1-3.4 0" />
            </svg>
            <span
              className="absolute top-[6px] end-[7px] w-[8px] h-[8px] rounded-full border-2 border-white"
              style={{ backgroundColor: '#e23b3b' }}
              aria-hidden="true"
            />
          </Link>
          <Link
            href="/profile"
            aria-label={displayName ? `Perfil de ${displayName}` : 'Perfil'}
            className="w-[40px] h-[40px] rounded-full flex items-center justify-center text-[14px] font-[700] text-white shrink-0"
            style={{ backgroundColor: GREEN }}
          >
            {initials}
          </Link>
        </div>
      </header>

      <main className="px-[28px] mobile:px-[16px] pt-[34px] pb-[22px] max-w-[1180px] mx-auto w-full">
        <h1 className="text-[40px] mobile:text-[30px] leading-[1.1] font-[700] tracking-[-0.5px]">
          Conectar canais
        </h1>
        <p className="mt-[10px] text-[17px]" style={{ color: '#5b6470' }}>
          Conecte suas redes sociais para começar a agendar e publicar
          conteúdos automaticamente.
        </p>

        {/* Steps */}
        <ol
          className="mt-[26px] flex items-center"
          aria-label="Como conectar um canal"
        >
          <li
            className="flex items-center gap-[14px] h-[46px] ps-[18px] pe-[52px] min-w-[270px] mobile:min-w-0 mobile:pe-[22px] rounded-full text-white text-[17px] font-[600] shrink-0"
            style={{ backgroundColor: GREEN }}
            aria-current="step"
          >
            <span aria-hidden="true">1</span> Conectar
          </li>
          <li aria-hidden="true" className="flex-1 h-px min-w-[14px]" style={{ backgroundColor: '#d7dcd7' }} />
          <li
            className="flex items-center h-[46px] rounded-full border text-[17px] font-[500] shrink-0 overflow-hidden"
            style={{
              borderColor: '#cfd4cf',
              backgroundColor: '#f1f2f1',
              color: '#7a828c',
            }}
          >
            <span
              className="flex items-center justify-center w-[46px] h-[46px] rounded-full border-e"
              style={{ borderColor: '#cfd4cf' }}
              aria-hidden="true"
            >
              2
            </span>
            <span className="px-[20px] mobile:px-[12px]">Autorizar</span>
          </li>
          <li aria-hidden="true" className="flex-1 h-px min-w-[14px]" style={{ backgroundColor: '#d7dcd7' }} />
          <li
            className="flex items-center h-[46px] rounded-full border text-[17px] font-[500] shrink-0 overflow-hidden"
            style={{
              borderColor: '#cfd4cf',
              backgroundColor: '#f1f2f1',
              color: '#7a828c',
            }}
          >
            <span
              className="flex items-center justify-center w-[46px] h-[46px] rounded-full border-e"
              style={{ borderColor: '#cfd4cf' }}
              aria-hidden="true"
            >
              3
            </span>
            <span className="px-[20px] mobile:px-[12px]">Escolher conta</span>
          </li>
          <li aria-hidden="true" className="flex-1 h-px min-w-[14px] mobile:hidden" style={{ backgroundColor: '#d7dcd7' }} />
        </ol>

        {/* Connected-count banner */}
        <div
          className="mt-[18px] flex items-start gap-[10px] rounded-[6px] px-[14px] py-[10px] max-w-[560px]"
          style={{ backgroundColor: '#eef7ee', color: '#1e5c2e' }}
          role="status"
        >
          <span
            className="mt-[1px] flex items-center justify-center w-[20px] h-[20px] rounded-full text-white text-[12px] font-[700] shrink-0"
            style={{ backgroundColor: GREEN }}
            aria-hidden="true"
          >
            i
          </span>
          <p className="text-[14px] leading-[1.35]">
            {connectedCount === 0 ? (
              <>
                Você ainda não conectou nenhum canal.
                <br />
                Conecte o primeiro para começar a publicar.
              </>
            ) : (
              <>
                Você já conectou {connectedCount}{' '}
                {connectedCount === 1 ? 'canal' : 'canais'}.
                <br />
                Conecte mais para aumentar seu alcance.
              </>
            )}
          </p>
        </div>

        <h2 className="mt-[30px] text-[24px] font-[700]">Canais disponíveis</h2>

        {loadFailed && !catalog ? (
          <div
            className="mt-[18px] rounded-[12px] border px-[18px] py-[16px] flex items-center justify-between gap-[14px] flex-wrap"
            style={{ borderColor: modeloB.border, backgroundColor: '#fff' }}
            role="alert"
          >
            <p className="text-[14px]" style={{ color: modeloB.muted }}>
              Não foi possível carregar os canais agora.
            </p>
            <button
              type="button"
              onClick={() => {
                void mutateCatalog();
                void mutateConnected();
              }}
              className="h-[38px] px-[18px] rounded-[8px] text-[14px] font-[600] text-white"
              style={{ backgroundColor: GREEN }}
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="mt-[18px] grid grid-cols-3 max-[980px]:grid-cols-2 mobile:grid-cols-1 gap-[18px]">
            {visibleChannels.map((channel) => {
              const accounts = accountsByChannel.get(channel.identifier) || [];
              const activeAccounts = accounts.filter(
                (a) => !a.disabled && !a.inBetweenSteps
              );
              const first = activeAccounts[0] || accounts[0];
              const isConnected = activeAccounts.length > 0;
              const state = cardState(channel);
              const isConnecting = connecting === channel.identifier;
              return (
                <article
                  key={channel.identifier}
                  className="bg-white rounded-[12px] px-[22px] py-[20px] flex flex-col min-h-[196px]"
                  style={{
                    border: `1px solid ${modeloB.border}`,
                    boxShadow:
                      '0 1px 2px rgba(23,32,26,.04), 0 10px 28px rgba(23,32,26,.06)',
                  }}
                >
                  <div className="flex items-center gap-[14px]">
                    <PlatformIcon
                      identifier={channel.identifier}
                      name={channel.name}
                      size={46}
                      className="rounded-[10px] object-contain shrink-0"
                    />
                    <h3 className="text-[24px] leading-none font-[700] tracking-[-0.3px] flex-1 min-w-0 truncate">
                      {channel.name}
                    </h3>
                    {isConnected && (
                      <span
                        className="flex items-center gap-[5px] rounded-[6px] px-[9px] py-[4px] text-[12px] font-[600] shrink-0"
                        style={{
                          backgroundColor: '#dff2df',
                          color: '#1e7d32',
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" />
                          <path d="m8.5 12.2 2.4 2.4 4.6-5" />
                        </svg>
                        Conectado
                      </span>
                    )}
                  </div>

                  {loading ? (
                    <div
                      className="mt-[20px] h-[44px] rounded-[8px] animate-pulse"
                      style={{ backgroundColor: modeloB.surfaceMuted }}
                      aria-hidden="true"
                    />
                  ) : isConnected && first ? (
                    <>
                      <div className="mt-[18px] flex items-center gap-[12px] flex-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={first.picture || '/no-picture.jpg'}
                          alt=""
                          className="w-[42px] h-[42px] rounded-full object-cover shrink-0"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              '/no-picture.jpg';
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-[15px] font-[500] truncate">
                            {handleOf(first)}
                            {activeAccounts.length > 1 && (
                              <span style={{ color: modeloB.muted }}>
                                {' '}
                                +{activeAccounts.length - 1}{' '}
                                {activeAccounts.length - 1 === 1
                                  ? 'conta'
                                  : 'contas'}
                              </span>
                            )}
                          </div>
                          <div
                            className="text-[13px]"
                            style={{
                              color: first.refreshNeeded
                                ? '#b45309'
                                : modeloB.greenDark,
                            }}
                          >
                            {first.refreshNeeded
                              ? 'Reconectar necessário'
                              : 'Conta conectada'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => manage(channel)}
                        className="mt-[18px] h-[42px] w-full rounded-[7px] border text-[15px] font-[500] transition-colors hover:bg-[#f3f5f3]"
                        style={{
                          borderColor: '#c9cdc9',
                          color: '#7a828c',
                        }}
                      >
                        Gerenciar
                      </button>
                    </>
                  ) : (
                    <>
                      <p
                        className="mt-[16px] text-[15px] leading-[1.4] flex-1"
                        style={{ color: '#333a42' }}
                      >
                        {channel.description}
                      </p>
                      {state === 'coming-soon' ? (
                        <button
                          type="button"
                          disabled
                          aria-label={`${channel.name} — Em breve`}
                          className="mt-[18px] h-[42px] w-full rounded-[7px] text-[15px] font-[600] cursor-not-allowed"
                          style={{
                            backgroundColor: modeloB.surfaceMuted,
                            color: modeloB.muted,
                          }}
                        >
                          Em breve
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canCreate || isConnecting}
                          title={
                            canCreate
                              ? undefined
                              : 'Seu papel não permite conectar canais'
                          }
                          onClick={() => connect(channel)}
                          className="mt-[18px] h-[42px] w-full rounded-[7px] text-[15px] font-[600] text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                          style={{ backgroundColor: GREEN }}
                        >
                          {isConnecting ? 'Conectando…' : '+ Conectar'}
                        </button>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {visibleChannels.length === 0 && (
          <p className="mt-[18px] text-[14px]" style={{ color: modeloB.muted }}>
            Nenhum canal encontrado para “{search}”.
          </p>
        )}

        {/* Every other supported channel, via the existing add.provider flow. */}
        {canCreate && (
          <div className="mt-[22px] flex items-center justify-between gap-[14px] flex-wrap">
            <p className="text-[14px]" style={{ color: modeloB.muted }}>
              Precisa de outra rede social?
            </p>
            <button
              type="button"
              onClick={addChannel}
              className="h-[38px] px-[18px] rounded-[8px] border text-[14px] font-[600] bg-white transition-colors hover:bg-[#eef6ee]"
              style={{ borderColor: modeloB.border, color: modeloB.greenDark }}
            >
              Ver todos os canais
            </button>
          </div>
        )}

        <p
          className="mt-[26px] text-center text-[13px]"
          style={{ color: '#4b5563' }}
        >
          Ao conectar, você concorda com os Termos de Uso e a Política de
          Privacidade do Organicat.
        </p>
      </main>
    </div>
  );
};

export default CanaisScreen;
