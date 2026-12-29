import { LegalInformation } from '@postmill-ai/frontend/components/organicat/legal-information';
import { PublicPtBrLocale } from '@postmill-ai/frontend/components/layout/public-pt-br-locale';
export const metadata = { title: 'Termos · Organicat', robots: { index: false, follow: false } };
export default function Page() {
  return (
    <>
      <PublicPtBrLocale />
      <LegalInformation kind="terms" />
    </>
  );
}
