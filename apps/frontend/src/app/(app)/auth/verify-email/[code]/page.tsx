import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { VerifyEmail } from '@postmill-ai/frontend/components/auth/verify-email';

export const metadata: Metadata = {
  title: productTitle("Verify your email", "Confirmar e-mail"),
  description: '',
};

export default async function Auth(params: {
  params: Promise<{
    code: string;
  }>;
}) {
  return <VerifyEmail code={(await params.params).code} />;
}
