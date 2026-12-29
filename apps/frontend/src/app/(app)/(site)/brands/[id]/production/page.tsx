import { ProductionWorkspace } from '@postmill-ai/frontend/components/production/production-workspace';
export const metadata = { title: 'Estúdio de produção · Organicat' };
export default async function Page({ searchParams }: { searchParams: Promise<{ slot?: string }> }) {
  const query = await searchParams;
  return <ProductionWorkspace initialSlot={query.slot}/>;
}
