import { Suspense } from 'react';
import { CampaignDashboardPage } from '@postmill-ai/frontend/components/campaigns/dashboard/campaign-dashboard.page';
import { modeloBPageClass } from '@postmill-ai/frontend/components/shared/modelo-b-page';

export default function CampaignPage() {
  return (
    <div className={`${modeloBPageClass} flex-1 min-w-0`}>
      <Suspense fallback={null}>
        <CampaignDashboardPage />
      </Suspense>
    </div>
  );
}
