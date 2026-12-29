import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { LaunchesComponent } from '@postmill-ai/frontend/components/launches/launches.component';
import Link from 'next/link';
import { getT } from '@postmill-ai/react/translation/get.translation.service.backend';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Posts", "Publicações"),
  description: '',
};
export default async function Index() {
  const t = await getT();
  return <div className="flex flex-col flex-1 min-h-0"><div className="px-[20px] py-[8px]"><Link className="text-[13px] underline text-btnPrimaryAccent" href="/posts/operations">{t('ops_title', 'Publishing operations')}</Link></div><LaunchesComponent /></div>;
}
