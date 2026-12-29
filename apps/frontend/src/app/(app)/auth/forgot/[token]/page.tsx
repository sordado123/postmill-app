import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { ForgotReturn } from '@postmill-ai/frontend/components/auth/forgot-return';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Forgot Password", "Redefinir senha"),
  description: '',
};
export default async function Auth(params: {
  params: Promise<{
    token: string;
  }>;
}) {
  return <ForgotReturn token={(await params.params).token} />;
}
