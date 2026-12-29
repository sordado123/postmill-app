'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { useBrands } from '@postmill-ai/frontend/components/settings/brand/use-brands';
import { CampaignSelector } from '@postmill-ai/frontend/components/campaigns/selector/campaign-selector';
import { PlanLock, GuidedBrandSetup } from '@postmill-ai/frontend/components/organicat/byok/plan-lock';
import { OverflowTabs } from '@postmill-ai/frontend/components/ui/overflow-tabs';

function BrandEditLayoutInner({ children }: { children: React.ReactNode }) {
  const t = useT();
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const id = String(params.id);
  const user = useUser();
  const { data: brands, isLoading } = useBrands();
  const brand = brands?.find((b) => b.id === id);

  useEffect(() => {
    if (!isLoading && brands && !brand) router.replace('/brands');
  }, [isLoading, brands, brand, router]);

  // Plan gates (decision 2026-12-28): Inteligência/Piloto from Profissional,
  // Estúdio from Agência; commerce core stays visible on lower tiers (only
  // its agency/multiclient section is Agência+). Hiding is UX only — the
  // backend @CheckPolicies gates are the enforcement.
  const allTabs = [
    {
      key: 'production',
      href: `/brands/${id}/production`,
      label: t('ps_title', 'Production studio'),
      hint: t(
        'ps_intro',
        'Recipes → scenes → editable versions → review → export → calendar draft.',
      ),
    },
    {
      key: 'commerce',
      href: `/brands/${id}/commerce`,
      label: t('cm_title', 'Community, sales and agency'),
      hint: t(
        'cm_intro',
        'Inbox, CRM, sales pages, A/B tests, imported sales and client portal.',
      ),
    },
    {
      key: 'pilot',
      href: `/brands/${id}/pilot`,
      label: t('pl_title', 'Autopilot'),
      hint: t(
        'pl_intro',
        'Simulate, authorize, follow and stop each stage of the operation.',
      ),
    },
    {
      key: 'research',
      href: `/brands/${id}/research`,
      label: t('rs_title', 'Intelligence and strategy'),
      hint: t(
        'rs_intro',
        'Research authorized references, develop original ideas and plan the week.',
      ),
    },
    {
      key: 'business',
      href: `/brands/${id}/business`,
      label: t('brand_business_tab', 'Products and brief'),
      hint: t('brand_business_title', 'Products and brand brief'),
    },
    {
      key: 'templates',
      href: `/brands/${id}/templates`,
      label: t('brand_brazilian_templates', 'Brazilian templates'),
      hint: t('brand_brazilian_templates', 'Brazilian templates'),
    },
    {
      key: 'voice',
      href: `/brands/${id}/voice`,
      label: t('tab_voice', 'Voice & Tone'),
      hint: t('tab_voice_hint', 'How the AI writes for you'),
    },
    {
      key: 'kit',
      href: `/brands/${id}/kit`,
      label: t('tab_kit', 'Brand Kit'),
      hint: t('tab_kit_hint', 'Your visuals, formats, and templates'),
    },
    {
      key: 'knowledge',
      href: `/brands/${id}/knowledge`,
      label: t('tab_knowledge', 'Knowledge'),
      hint: t('tab_knowledge_hint', 'What the AI knows about this brand'),
    },
  ];
  const lockedPlan = (key: string): string | null => {
    if (!user?.tier) return null;
    if (key === 'research' && !user.tier.intelligence) return 'Profissional';
    if (key === 'pilot' && !user.tier.pilot) return 'Profissional';
    if (key === 'production' && !user.tier.studio) return 'Agência';
    return null;
  };
  const editTabs = allTabs.map((tab) => ({ ...tab, locked: lockedPlan(tab.key) }));

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-[12px] mb-[8px]">
        <Link
          href="/brands"
          className="text-[13px] text-[#5c6a60] hover:text-[#17201a]"
        >
          {t('back_to_brand_studio', 'Back to Brand Studio')}
        </Link>
        <h3 className="text-[24px] font-[700] tracking-[-0.02em] text-[#17201a]">{brand?.name ?? t('brand', 'Brand')}</h3>
      </div>
      <p className="text-[13px] text-[#5c6a60] mb-[16px] max-w-[640px] leading-relaxed">
        {t(
          'brand_studio_editor_intro',
          'This Brand Kit is the source of truth for this brand. Its voice, visuals, formats, templates, and knowledge are used across Designer, AI Designer, and AI copy.',
        )}
      </p>

      <div className="mb-[16px] max-w-[640px]">
        <CampaignSelector entityType="brand" entityId={id} />
      </div>

      {/* Tab hints were built then dropped by the map (frontend low):
          show the active section's hint instead of dead data. */}
      <p className="text-[13px] text-[#5c6a60] mb-[8px] max-w-[640px]">
        {editTabs.find((tab) => pathname.startsWith(tab.href))?.hint}
      </p>
      <div className="mb-[16px]">
        <OverflowTabs
          items={editTabs.map((tab) => ({ key: tab.key, label: tab.locked ? `${tab.label} 🔒 ${tab.locked}` : tab.label }))}
          activeKey={
            editTabs.find((tab) => pathname.startsWith(tab.href))?.key ||
            'voice'
          }
          onSelect={(key) => {
            const tab = editTabs.find((candidate) => candidate.key === key);
            if (tab) router.push(tab.locked ? '/billing' : tab.href);
          }}
          variant="outline"
          semantics="nav"
          ariaLabel={t('brand_sections', 'Brand sections')}
        />
      </div>

      {(() => {
        const active = editTabs.find((tab) => pathname.startsWith(tab.href));
        return active?.locked ? (
          <PlanLock feature={active.label} plan={active.locked} />
        ) : (
          children
        );
      })()}
    </div>
  );
}

export const BrandEditLayout = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const user = useUser();
  if (user && !user.tier?.brand_kits)
    return <GuidedBrandSetup feature="Piloto, Estúdio e Vendas" />;
  return <BrandEditLayoutInner>{children}</BrandEditLayoutInner>;
};
