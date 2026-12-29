'use client';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { BrandList } from '@postmill-ai/frontend/components/settings/brand/brand-list';
import { PlanLock } from '@postmill-ai/frontend/components/organicat/byok/plan-lock';
export default function Page() {
  const user = useUser();
  if (user && !user.tier?.brand_kits) return <PlanLock feature="Marcas, Piloto, Estúdio e Vendas" plan="Profissional" description="Sua marca é a base do Piloto, do Estúdio e das Vendas. No Profissional você cria a marca e libera tudo isso." />;
  return (<div className="flex-1 min-w-0 bg-[#f3f5f3] text-[#17201a] p-[20px] mobile:p-[16px]"><BrandList /></div>);
}
