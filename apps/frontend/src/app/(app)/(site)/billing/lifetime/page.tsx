import { productTitle } from '@postmill-ai/helpers/branding';
import { LifetimeDeal } from '@postmill-ai/frontend/components/billing/lifetime.deal';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Lifetime deal", "Oferta vitalícia"),
  description: '',
};
export default async function Page() {
  return <LifetimeDeal />;
}
