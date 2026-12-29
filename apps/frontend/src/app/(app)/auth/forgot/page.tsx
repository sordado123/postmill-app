import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { Forgot } from '@postmill-ai/frontend/components/auth/forgot';
import { Metadata } from 'next';
export const metadata: Metadata = {
  title: productTitle("Forgot Password", "Redefinir senha"),
  description: '',
};
export default async function Auth() {
  return <Forgot />;
}
