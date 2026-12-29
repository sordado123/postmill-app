'use client';

import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { useVariables } from '@postmill-ai/react/helpers/variable.context';
import { useSearchParams } from 'next/navigation';
import { PublicComponent } from '@postmill-ai/frontend/components/public-api/public.component';
import { PlanLock } from '@postmill-ai/frontend/components/organicat/byok/plan-lock';

export default function Page() {
  const user = useUser();
  const { isGeneral } = useVariables();
  const url = useSearchParams();
  const showLogout = !url.get('onboarding') || user?.tier?.current === 'STARTER';
  if (user && !(user.tier?.api && isGeneral && showLogout)) {
    return <PlanLock feature="API, MCP e webhooks" plan="Profissional" description="Conecte o Organicat ao Claude, Cursor e seus sistemas: crie posts, leia resultados e receba avisos automáticos." />;
  }
  return (
    <div className="flex flex-col gap-[16px]">
      <div className="rounded-[16px] border border-[#e3e8e3] bg-white p-[20px]">
        <h1 className="text-[24px] font-[700] text-[#17201a]">API, MCP e webhooks</h1>
        <p className="mt-[6px] text-[14px] text-[#5c6a60]">Crie uma chave abaixo e copie a configuração pronta do seu cliente MCP (Claude Code, Cursor, VS Code…). Webhooks avisam seu sistema a cada publicação.</p>
        <a href="/settings/webhooks" className="mt-[10px] inline-block text-[14px] font-[600] text-[#2e7d40]">Configurar webhooks →</a>
      </div>
      <PublicComponent />
    </div>
  );
}
