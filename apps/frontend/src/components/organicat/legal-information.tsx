import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PRODUCT_NAME } from '@postmill-ai/helpers/branding';

export function LegalInformation({ kind }: { kind: 'terms' | 'privacy' }) {
  const target =
    kind === 'terms'
      ? process.env.ORGANICAT_TERMS_URL
      : process.env.ORGANICAT_PRIVACY_URL;
  if (target) {
    try {
      const url = new URL(target);
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !(
          url.origin ===
            new URL(process.env.FRONTEND_URL || 'http://localhost').origin &&
          ['/termos', '/privacidade'].includes(url.pathname.replace(/\/$/, ''))
        )
      )
        redirect(url.href);
    } catch (error) {
      if ((error as { digest?: string }).digest?.startsWith('NEXT_REDIRECT'))
        throw error;
      // Misconfigured document URL: fail closed to the placeholder, but
      // make the operator error visible in server logs instead of silent.
      console.error(
        '[legal] invalid ' +
          (kind === 'terms' ? 'ORGANICAT_TERMS_URL' : 'ORGANICAT_PRIVACY_URL') +
          ' configuration; serving placeholder',
      );
    }
  }
  return (
    <main className="max-w-[800px] mx-auto p-[32px] text-textColor min-h-screen">
      <Link href="/conheca">Voltar para {PRODUCT_NAME}</Link>
      <h1 className="text-[32px] mt-[32px]">
        {kind === 'terms' ? 'Termos de uso' : 'Política de privacidade'}
      </h1>
      <p className="mt-[24px]" role="status">
        O responsável por esta instalação ainda não disponibilizou este
        documento. A abertura pública depende da configuração e aprovação dos
        documentos do serviço.
      </p>
      <p className="mt-[16px] text-newTableText">
        Não há um documento contratual aprovado nesta página.
      </p>
    </main>
  );
}
