import { PublicSalesPage } from '@postmill-ai/frontend/components/commerce/public-pages';
export const metadata = {
  title: 'Página · Organicat',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string; slug: string }>;
}) {
  const { id, slug } = await params;
  // Slug is part of the canonical URL and is verified server-side (L3).
  return <PublicSalesPage pageId={id} slug={slug} />;
}
