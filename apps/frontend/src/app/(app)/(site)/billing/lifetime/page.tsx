import { productTitle } from '@postmill-ai/helpers/branding';
import { LifetimeDeal } from '@postmill-ai/frontend/components/billing/lifetime.deal';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Lifetime deal", "Oferta vitalícia"),
  description: '',
};
export default async function Page() {
  return (
    <div style={funnelBVars} className={`${funnelBPage} flex-1 flex-col flex`}>
      <LifetimeDeal />
    </div>
  );
}
