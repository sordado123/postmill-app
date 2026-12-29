import { PublicOptInConfirm } from '@postmill-ai/frontend/components/commerce/public-pages';
export const metadata = {
  title: 'Confirmar cadastro · Organicat',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // Double opt-in (2026-12-28): the page only renders the confirm button;
  // the POST happens on click, never on link open/prefetch.
  return <PublicOptInConfirm token={token} />;
}
