'use client';

import React, { FC } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { modeloB } from './theme';

/**
 * Modelo B top navigation for the calendar screen (reference board:
 * Organicat logo, pill nav, search / bell / avatar, green "+ Criar Post").
 * Links point at the existing routes; creating a post keeps the same
 * permission gate the calendar grid uses.
 */
const NAV_ITEMS = [
  { key: 'calendar', label: 'Calendário', href: '/posts', active: true },
  { key: 'content', label: 'Conteúdo', href: '/files', active: false },
  { key: 'analytics', label: 'Analytics', href: '/analytics', active: false },
  // "Legendas" (caption templates) lives in Settings → Templates today.
  { key: 'captions', label: 'Legendas', href: '/settings/templates', active: false },
  { key: 'settings', label: 'Configurações', href: '/settings', active: false },
] as const;

export const LeafLogo: FC<{ size?: number }> = ({ size = 44 }) => (
  <span
    className="flex items-center justify-center shrink-0"
    style={{
      width: size,
      height: size,
      borderRadius: 12,
      backgroundColor: modeloB.greenSoft,
    }}
    aria-hidden="true"
  >
    <svg
      width={size * 0.58}
      height={size * 0.58}
      viewBox="0 0 24 24"
      fill="none"
      stroke={modeloB.greenDark}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 20A7 7 0 0 1 4 13c0-4 3-8 8-9 3-.6 6-.5 8 0-.3 2-.8 5-2 8-1.6 4-4 8-7 8Z" />
      <path d="M4 21c4-6 8-10 12-13" />
    </svg>
  </span>
);

export const CalendarTopNav: FC<{ onSearchClick?: () => void }> = ({
  onSearchClick,
}) => {
  const t = useT();
  const router = useRouter();
  const user = useUser();
  const permissions = usePermissions();
  const canCreatePosts =
    !permissions.isResolved || permissions.hasPermission('posts', 'create');

  const displayName =
    [user?.profile?.name, user?.profile?.lastName].filter(Boolean).join(' ') ||
    (user as any)?.name ||
    '';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0]!.toUpperCase())
    .join('');

  return (
    <header
      className="flex items-center gap-[20px] flex-wrap px-[24px] py-[16px] bg-white border"
      style={{
        borderColor: modeloB.border,
        borderRadius: modeloB.radiusCard,
        boxShadow: modeloB.shadowCard,
        color: modeloB.text,
      }}
    >
      <Link href="/dashboard" className="flex items-center gap-[12px] shrink-0">
        <LeafLogo />
        <span className="text-[30px] leading-none font-[700] tracking-[-0.5px]">
          Organicat
        </span>
      </Link>

      <nav
        className="flex items-center gap-[6px] flex-wrap mx-auto"
        aria-label={t('main_navigation', 'Navegação principal')}
      >
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.active ? 'page' : undefined}
            className={clsx(
              'px-[18px] py-[9px] rounded-full text-[15px] transition-colors',
              item.active
                ? 'font-[600]'
                : 'font-[500] hover:bg-[#eef6ee]'
            )}
            style={
              item.active
                ? { backgroundColor: modeloB.greenSoft, color: modeloB.text }
                : { color: modeloB.muted }
            }
          >
            {t(`modelo_b_nav_${item.key}`, item.label)}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-[14px] shrink-0 ms-auto">
        <button
          type="button"
          aria-label={t('search', 'Buscar')}
          onClick={onSearchClick}
          className="w-[38px] h-[38px] flex items-center justify-center rounded-full hover:bg-[#eef6ee] transition-colors"
          style={{ color: modeloB.text }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
        <Link
          href="/notifications"
          aria-label={t('notifications', 'Notificações')}
          className="relative w-[38px] h-[38px] flex items-center justify-center rounded-full hover:bg-[#eef6ee] transition-colors"
          style={{ color: modeloB.text }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
            <path d="M13.7 20a2 2 0 0 1-3.4 0" />
          </svg>
          <span
            className="absolute top-[7px] end-[8px] w-[8px] h-[8px] rounded-full border-2 border-white"
            style={{ backgroundColor: modeloB.green }}
            aria-hidden="true"
          />
        </Link>
        {!!displayName && (
          <Link href="/profile" className="flex items-center gap-[8px]">
            <span
              className="w-[38px] h-[38px] rounded-full flex items-center justify-center text-[13px] font-[700]"
              style={{ backgroundColor: modeloB.greenSoft, color: modeloB.greenDark }}
              aria-hidden="true"
            >
              {initials}
            </span>
            <span className="text-[14px] font-[600] max-w-[130px] truncate mobile:hidden">
              {displayName}
            </span>
          </Link>
        )}
        {canCreatePosts && (
          <button
            type="button"
            onClick={() => router.push('/posts/post')}
            className="flex items-center gap-[6px] px-[20px] h-[44px] rounded-[12px] text-white text-[15px] font-[600] transition-colors"
            style={{ backgroundColor: '#2e9e4f' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = modeloB.greenDark)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#2e9e4f')}
          >
            <span className="text-[18px] leading-none" aria-hidden="true">+</span>
            {t('modelo_b_create_post', 'Criar Post')}
          </button>
        )}
      </div>
    </header>
  );
};
