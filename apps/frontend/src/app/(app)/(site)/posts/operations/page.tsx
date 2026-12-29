import { PublicationOperations } from '@postmill-ai/frontend/components/launches/publication-operations';
export const metadata = { title: 'Operação de publicação · Organicat' };
export default async function Page({ searchParams }: { searchParams: Promise<{ post?: string }> }) {
  const query = await searchParams;
  return <PublicationOperations initialPostId={typeof query.post === 'string' ? query.post : undefined} />;
}
