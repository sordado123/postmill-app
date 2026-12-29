import { PublicPortal } from '@postmill-ai/frontend/components/commerce/public-pages';
// Capability URL (audit L1): never index it, never leak it via Referer.
export const metadata = {
  title: 'Portal do cliente · Organicat',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicPortal token={token} />;
}
