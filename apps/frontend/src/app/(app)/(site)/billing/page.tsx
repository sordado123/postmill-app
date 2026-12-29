import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { BillingComponent } from '@postmill-ai/frontend/components/billing/billing.component';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Billing", "Assinatura"),
  description: '',
};
export default async function Page() {
  return (
    <div style={funnelBVars} className={`${funnelBPage} flex-1 flex-col flex p-[24px] mobile:p-[16px] gap-[12px]`}>
      <BillingComponent />
    </div>
  );
}
