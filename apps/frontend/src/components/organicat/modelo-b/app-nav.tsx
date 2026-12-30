'use client';

import React, { FC, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useVariables } from '@postmill-ai/react/helpers/variable.context';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useMenuItem } from '@postmill-ai/frontend/components/layout/top.menu';
import { OrganizationSelector } from '@postmill-ai/frontend/components/layout/organization.selector';
import NotificationComponent from '@postmill-ai/frontend/components/notifications/notification.component';
import { UserAvatarMenu } from '@postmill-ai/frontend/components/new-layout/user-avatar-menu';
import {
  CreateMenuItems,
  useCreateMenuGates,
} from '@postmill-ai/frontend/components/new-layout/create-menu-items';
import { useBrands } from '@postmill-ai/frontend/components/settings/brand/use-brands';
import { LeafLogo } from './calendar-top-nav';
import { modeloB } from './theme';
import { LockIcon } from '@postmill-ai/frontend/components/organicat/byok/plan-lock';

/**
 * Modelo B — the single app navigation for every (site) route in the
 * Organicat deployment (Later-style light-green top bar). It replaces the
 * old Postmill shell chrome (left rail + header + bottom tab bar); the
 * shell's providers/gates stay in LayoutComponent, and the account pieces
 * are the shell's own components (org selector, notifications, avatar menu
 * with logout), so no behaviour is forked.
 *
 * Visibility mirrors the old shell's gates: `useMenuItem()` hide flags for
 * the routes it knew, the settings-nav permission for Canais
 * (channels:manage), posts:create for Criar, and the brand-tab plan gates
 * for Piloto (Profissional+) / Estúdio (Agência+). Brand-scoped screens
 * (Piloto/Estúdio/Vendas/Agência) link to the brand in the current URL,
 * else the default/first brand, else /brands to pick or create one.
 * Vendas and Agência are sections of the same commerce workspace
 * (/brands/[id]/commerce), so both point there.
 */

interface NavItem {
  key: string;
  label: string;
  href: string;
  /** Path prefixes that mark the item active (defaults to [href]). */
  activePrefixes?: string[];
  /** Prefixes that win over activePrefixes (a more specific sibling). */
  excludePrefixes?: string[];
  hide?: boolean;
  locked?: boolean;
  lockPlan?: string;
}

const PLAN_LABELS: Record<string, string> = {
  STARTER: 'Essencial',
  PRO: 'Profissional',
  TEAM: 'Agência',
  AGENCY: 'Agência+',
};

const isActive = (pathname: string, item: NavItem): boolean => {
  if (
    item.excludePrefixes?.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  ) {
    return false;
  }
  return (item.activePrefixes ?? [item.href]).some((prefix) =>
    prefix === '/'
      ? pathname === '/'
      : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
};

const useModeloBNavItems = (): { primary: NavItem[]; secondary: NavItem[] } => {
  const t = useT();
  const pathname = usePathname() || '';
  const user = useUser();
  const permissions = usePermissions();
  const { billingEnabled } = useVariables();
  const { all: shellMenu } = useMenuItem();
  const { canCreatePosts } = useCreateMenuGates();

  // Hide flags from the old shell menu, keyed by route, so role/tier
  // visibility does not change with the new chrome.
  const shellHide = (path: string): boolean => {
    const item = shellMenu.find((entry) => entry.path === path);
    if (!item) return false;
    return !!item.hide || (!!item.requireBilling && !billingEnabled);
  };

  const brandKits = user?.tier?.brand_kits ?? 0;
  const { data: brands } = useBrands(brandKits > 0);
  const urlBrandId = pathname.match(/^\/brands\/([^/]+)\//)?.[1];
  const brandId =
    (urlBrandId && urlBrandId !== 'knowledge' ? urlBrandId : undefined) ||
    brands?.find((brand) => brand.isDefault)?.id ||
    brands?.[0]?.id;
  const brandHref = (tab: string) =>
    brandId ? `/brands/${brandId}/${tab}` : '/brands';
  const brandTabPrefixes = (tab: string) =>
    brandId ? [`/brands/${brandId}/${tab}`] : [];

  const canSeeChannels =
    !permissions.isResolved || permissions.hasPermission('channels', 'manage');

  const primary: NavItem[] = [
    {
      key: 'calendar',
      label: t('modelo_b_nav_calendar', 'Calendário'),
      href: '/posts',
      activePrefixes: ['/', '/posts'],
      excludePrefixes: ['/posts/post'],
    },
    {
      key: 'create',
      label: t('modelo_b_nav_create', 'Criar'),
      href: '/posts/post',
      hide: !canCreatePosts,
    },
    {
      key: 'pilot',
      label: t('modelo_b_nav_pilot', 'Piloto'),
      href: brandHref('pilot'),
      activePrefixes: brandTabPrefixes('pilot'),
      locked: !!user?.tier && !user.tier.pilot,
      lockPlan: 'Profissional',
    },
    {
      key: 'intelligence',
      label: t('modelo_b_nav_intelligence', 'Inteligência'),
      href: brandHref('research'),
      activePrefixes: brandTabPrefixes('research'),
      locked: !!user?.tier && !user.tier.intelligence,
      lockPlan: 'Profissional',
    },
    {
      key: 'results',
      label: t('modelo_b_nav_results', 'Resultados'),
      href: '/analytics',
      hide: shellHide('/analytics'),
    },
    {
      key: 'channels',
      label: t('modelo_b_nav_channels', 'Canais'),
      href: '/settings/channels',
      hide: !canSeeChannels,
    },
  ];

  const secondary: NavItem[] = [
    {
      key: 'agency',
      label: t('modelo_b_nav_agency', 'Agência'),
      href: brandId ? `/brands/${brandId}/commerce?secao=agencia` : '/brands',
      activePrefixes: brandTabPrefixes('commerce'),
      locked: !!user?.tier && !brandKits,
      lockPlan: 'Profissional',
    },
    {
      key: 'studio',
      label: t('modelo_b_nav_studio', 'Estúdio'),
      href: brandHref('production'),
      activePrefixes: brandTabPrefixes('production'),
      locked: !!user?.tier && !user.tier.studio,
      lockPlan: 'Agência',
    },
    {
      key: 'sales',
      label: t('modelo_b_nav_sales', 'Vendas'),
      href: brandId ? `/brands/${brandId}/commerce?secao=vendas` : '/brands',
      activePrefixes: brandTabPrefixes('commerce'),
      locked: !!user?.tier && !brandKits,
      lockPlan: 'Profissional',
    },
    { key: 'products', label: t('modelo_b_nav_products', 'Produtos'), href: '/products' },
    { key: 'links', label: t('modelo_b_nav_links', 'Links'), href: '/links' },
    { key: 'automations', label: t('modelo_b_nav_automations', 'Automações'), href: '/automations', locked: !!user?.tier && !user.tier.pilot, lockPlan: 'Profissional' },
    {
      key: 'inbox',
      label: t('modelo_b_nav_inbox', 'Inbox'),
      href: '/replies',
      activePrefixes: ['/replies', '/comments'],
      hide: shellHide('/replies'),
    },
    {
      key: 'campaigns',
      label: t('modelo_b_nav_campaigns', 'Campanhas'),
      href: '/campaigns',
      hide: shellHide('/campaigns'),
    },
    {
      key: 'brands',
      label: t('modelo_b_nav_brands', 'Marcas'),
      href: '/brands',
      activePrefixes: ['/brands'],
      excludePrefixes: brandId
        ? [
            `/brands/${brandId}/pilot`,
            `/brands/${brandId}/production`,
            `/brands/${brandId}/commerce`,
            `/brands/${brandId}/research`,
          ]
        : [],
      locked: !!user?.tier && !brandKits,
      lockPlan: 'Profissional',
    },
    {
      key: 'files',
      label: t('modelo_b_nav_files', 'Arquivos'),
      href: '/files',
      hide: shellHide('/files'),
    },
    {
      key: 'media',
      label: t('modelo_b_nav_media', 'Mídia'),
      href: '/media',
      hide: shellHide('/media'),
    },
    {
      key: 'agents',
      label: t('modelo_b_nav_agents', 'Agentes'),
      href: '/agents',
      hide: shellHide('/agents'),
    },
    {
      key: 'billing',
      label: t('modelo_b_nav_billing', 'Assinatura'),
      href: user?.isLifetime ? '/billing/lifetime' : '/billing',
      activePrefixes: ['/billing'],
      hide: shellHide('/billing'),
    },
    {
      key: 'settings',
      label: t('modelo_b_nav_settings', 'Configurações'),
      href: '/settings',
      excludePrefixes: ['/settings/channels'],
      hide: shellHide('/settings'),
    },
  ];

  return {
    primary: primary.filter((item) => !item.hide),
    secondary: secondary.filter((item) => !item.hide),
  };
};

/** Plan / trial chip, linking to billing (the old shell's billing entry). */
const PlanChip: FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const user = useUser();
  const { billingEnabled, isGeneral } = useVariables();
  if (!billingEnabled || !isGeneral || !user?.tier) return null;
  const label = user.isTrailing
    ? t('modelo_b_trial', 'Teste grátis')
    : PLAN_LABELS[user.tier.current] || user.tier.current;
  return (
    <Link
      href={user.isLifetime ? '/billing/lifetime' : '/billing'}
      className={clsx(
        'items-center rounded-full px-[12px] py-[5px] text-[12px] font-[600] whitespace-nowrap',
        className,
      )}
      style={{ backgroundColor: modeloB.greenSoft, color: modeloB.greenDark }}
    >
      {label}
    </Link>
  );
};

/** Green "+ Criar" split control: composer link + the shell's create menu. */
const CreateControl: FC = () => {
  const t = useT();
  const { canCreateAny, canCreatePosts } = useCreateMenuGates();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!canCreateAny) return null;
  return (
    <div className="relative flex shrink-0" ref={ref}>
      {canCreatePosts ? (
        <Link
          href="/posts/post"
          className="flex items-center gap-[6px] h-[44px] ps-[18px] pe-[10px] rounded-s-[12px] text-white text-[15px] font-[600]"
          style={{ backgroundColor: '#2e9e4f' }}
        >
          <span className="text-[18px] leading-none" aria-hidden="true">
            +
          </span>
          {t('modelo_b_create_post', 'Criar Post')}
        </Link>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('create_new', 'Create new')}
        onClick={() => setOpen((value) => !value)}
        className={clsx(
          'flex items-center justify-center h-[44px] w-[32px] text-white',
          canCreatePosts ? 'rounded-e-[12px]' : 'rounded-[12px] w-[44px]',
        )}
        style={{ backgroundColor: '#2e9e4f' }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 top-[50px] w-[220px] bg-white border rounded-[12px] py-[4px] z-[320]"
          style={{ borderColor: modeloB.border, boxShadow: modeloB.shadowCard }}
        >
          <CreateMenuItems onSelect={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
};

const itemHref = (item: NavItem) => (item.locked ? '/billing' : item.href);
const LockBadge = ({ item }: { item: NavItem }) =>
  item.locked ? (
    <span className="ms-[5px] inline-flex items-center" title={`Plano ${item.lockPlan || ''}`} aria-label={`Recurso do plano ${item.lockPlan || ''}`}><LockIcon /></span>
  ) : null;
const primaryLinkClass = (active: boolean) =>
  clsx(
    'px-[16px] py-[9px] rounded-full text-[15px] whitespace-nowrap transition-colors',
    active ? 'font-[600]' : 'font-[500] hover:bg-[#eef6ee]',
  );

const secondaryLinkClass = (active: boolean) =>
  clsx(
    'px-[12px] py-[6px] rounded-full text-[13px] whitespace-nowrap transition-colors',
    active ? 'font-[600]' : 'font-[500] hover:bg-[#eef6ee]',
  );

const linkStyle = (active: boolean) =>
  active
    ? { backgroundColor: modeloB.greenSoft, color: modeloB.text }
    : { color: modeloB.muted };

export const ModeloBAppNav: FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const pathname = usePathname() || '';
  const { primary, secondary } = useModeloBNavItems();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the mobile drawer on navigation / Escape.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const bottomItems = primary.filter((item) =>
    ['calendar', 'results', 'channels'].includes(item.key),
  );
  const createItem = primary.find((item) => item.key === 'create');

  return (
    <>
      <header
        className={clsx(
          'sticky top-[12px] z-[200] border bg-white px-[20px] mobile:px-[14px] pt-[12px] pb-[10px]',
          className,
        )}
        style={{
          borderColor: modeloB.border,
          borderRadius: modeloB.radiusCard,
          boxShadow: modeloB.shadowCard,
          color: modeloB.text,
        }}
      >
        <div className="flex items-center gap-[16px]">
          <button
            type="button"
            aria-expanded={drawerOpen}
            aria-label={t('modelo_b_open_menu', 'Abrir menu')}
            onClick={() => setDrawerOpen(true)}
            className="hidden mobile:flex w-[44px] h-[44px] shrink-0 items-center justify-center rounded-[10px] hover:bg-[#eef6ee]"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          </button>
          <Link href="/" className="flex items-center gap-[10px] shrink-0">
            <LeafLogo size={40} />
            <span className="text-[26px] mobile:text-[22px] leading-none font-[700] tracking-[-0.5px]">
              Organicat
            </span>
          </Link>

          <nav
            className="flex items-center gap-[4px] mx-auto mobile:hidden"
            aria-label={t('main_navigation', 'Navegação principal')}
          >
            {primary.map((item) => {
              const active = isActive(pathname, item);
              return (
                <Link
                  key={item.key}
                  href={itemHref(item)}
                  aria-current={active ? 'page' : undefined}
                  className={primaryLinkClass(active)}
                  style={linkStyle(active)}
                >
                  {item.label}<LockBadge item={item} />
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-[12px] shrink-0 ms-auto">
            <PlanChip className="hidden lg:inline-flex" />
            <div
              className="mobile:hidden flex items-center"
              style={{ color: modeloB.muted }}
            >
              <OrganizationSelector />
            </div>
            <div className="flex items-center justify-center w-[40px] h-[40px]">
              <NotificationComponent />
            </div>
            <div className="flex items-center justify-center w-[40px] h-[40px]">
              <UserAvatarMenu />
            </div>
            <div className="mobile:hidden">
              <CreateControl />
            </div>
          </div>
        </div>

        <nav
          className="mt-[8px] flex items-center gap-[2px] overflow-x-auto mobile:hidden"
          aria-label={t(
            'modelo_b_secondary_navigation',
            'Navegação secundária',
          )}
        >
          {secondary.map((item) => {
            const active = isActive(pathname, item);
            return (
              <Link
                key={item.key}
                href={itemHref(item)}
                aria-current={active ? 'page' : undefined}
                className={secondaryLinkClass(active)}
                style={linkStyle(active)}
              >
                {item.label}<LockBadge item={item} />
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Mobile drawer: every destination + org/plan (the top bar keeps
          logo, notifications and the avatar menu). */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[310] hidden mobile:block"
          role="dialog"
          aria-modal="true"
          aria-label={t('modelo_b_menu', 'Menu')}
        >
          <button
            type="button"
            aria-label={t('close', 'Fechar')}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/40 cursor-default"
          />
          <div
            className="absolute inset-y-0 start-0 w-[min(320px,86vw)] overflow-y-auto bg-white p-[18px] flex flex-col gap-[4px]"
            style={{ color: modeloB.text, boxShadow: modeloB.shadowCard }}
          >
            <div className="flex items-center gap-[10px] mb-[10px]">
              <LeafLogo size={36} />
              <span className="text-[22px] leading-none font-[700]">
                Organicat
              </span>
              <PlanChip className="inline-flex ms-auto" />
              <button
                type="button"
                aria-label={t('close', 'Fechar')}
                onClick={() => setDrawerOpen(false)}
                className="ms-auto w-[44px] h-[44px] flex items-center justify-center rounded-[10px] hover:bg-[#eef6ee] text-[20px]"
              >
                ×
              </button>
            </div>
            {[...primary, ...secondary].map((item) => {
              const active = isActive(pathname, item);
              return (
                <Link
                  key={item.key}
                  href={itemHref(item)}
                  aria-current={active ? 'page' : undefined}
                  className="flex items-center min-h-[48px] px-[14px] rounded-[12px] text-[16px]"
                  style={
                    active
                      ? { backgroundColor: modeloB.greenSoft, fontWeight: 600 }
                      : { color: modeloB.muted, fontWeight: 500 }
                  }
                >
                  {item.label}<LockBadge item={item} />
                </Link>
              );
            })}
            <div className="mt-[12px] empty:hidden">
              <OrganizationSelector asOpenSelect />
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom bar: main destinations around Criar, rest in Menu. */}
      <nav
        className="fixed inset-x-[10px] bottom-[10px] z-[200] hidden mobile:flex items-stretch border bg-white px-[6px] py-[6px]"
        style={{
          borderColor: modeloB.border,
          borderRadius: modeloB.radiusCard,
          boxShadow: modeloB.shadowCard,
          color: modeloB.text,
        }}
        aria-label={t('modelo_b_bottom_navigation', 'Navegação inferior')}
      >
        {bottomItems.slice(0, 1).map((item) => (
          <BottomLink
            key={item.key}
            item={item}
            active={isActive(pathname, item)}
          />
        ))}
        {bottomItems.slice(1, 2).map((item) => (
          <BottomLink
            key={item.key}
            item={item}
            active={isActive(pathname, item)}
          />
        ))}
        {createItem && (
          <Link
            href={createItem.href}
            aria-label={createItem.label}
            aria-current={isActive(pathname, createItem) ? 'page' : undefined}
            className="flex flex-1 flex-col items-center justify-center gap-[2px] min-h-[52px]"
          >
            <span
              className="flex w-[44px] h-[44px] items-center justify-center rounded-full text-white text-[24px] leading-none"
              style={{ backgroundColor: '#2e9e4f' }}
              aria-hidden="true"
            >
              +
            </span>
            <span className="text-[11px] font-[600]">{createItem.label}</span>
          </Link>
        )}
        {bottomItems.slice(2).map((item) => (
          <BottomLink
            key={item.key}
            item={item}
            active={isActive(pathname, item)}
          />
        ))}
        <button
          type="button"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-[2px] min-h-[52px] rounded-[12px]"
          style={{ color: modeloB.muted }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
          </svg>
          <span className="text-[11px] font-[600]">
            {t('modelo_b_menu', 'Menu')}
          </span>
        </button>
      </nav>
    </>
  );
};

const BottomLink: FC<{ item: NavItem; active: boolean }> = ({
  item,
  active,
}) => (
  <Link
    href={item.href}
    aria-current={active ? 'page' : undefined}
    className="flex flex-1 flex-col items-center justify-center gap-[2px] min-h-[52px] rounded-[12px] px-[4px]"
    style={
      active
        ? { backgroundColor: modeloB.greenSoft, color: modeloB.text }
        : { color: modeloB.muted }
    }
  >
    <span className="text-[12px] font-[600] leading-tight text-center">
      {item.label}
    </span>
  </Link>
);
