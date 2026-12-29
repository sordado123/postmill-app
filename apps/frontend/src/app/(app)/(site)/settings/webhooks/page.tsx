'use client';
import { useUser } from '@postmill-ai/frontend/components/layout/user.context';
import { Webhooks } from '@postmill-ai/frontend/components/webhooks/webhooks';
import { PlanLock } from '@postmill-ai/frontend/components/organicat/byok/plan-lock';
export default function Page() {
  const user = useUser();
  if (user && !user.tier?.webhooks) return <PlanLock feature="Webhooks" plan="Essencial" description="Receba um aviso automático no seu sistema a cada post publicado." />;
  return <Webhooks />;
}
