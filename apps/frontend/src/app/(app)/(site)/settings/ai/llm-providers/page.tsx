'use client';

import dynamic from 'next/dynamic';


import { ProviderSettingsPanel } from '@postmill-ai/frontend/components/settings/shared/kit/provider-settings-panel';
import { aiDescriptor } from '@postmill-ai/frontend/components/settings/shared/kit/descriptors/ai.descriptor';
import { OrgBudgetCard } from '@postmill-ai/frontend/components/settings/ai/org-budget.card';

// Lazy: BYOK usage table (own SWR fetch) loads after the panel's first paint.
const ByokUsage = dynamic(
  () =>
    import('@postmill-ai/frontend/components/settings/ai/byok-usage').then(
      (m) => m.ByokUsage
    ),
  { ssr: false }
);

export default function Page() {
  return (
    <ProviderSettingsPanel descriptor={aiDescriptor}>
      <OrgBudgetCard />
      <ByokUsage />
    </ProviderSettingsPanel>
  );
}
