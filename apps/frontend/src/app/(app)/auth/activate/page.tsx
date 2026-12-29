import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Activate } from '@postmill-ai/frontend/components/auth/activate';
export const metadata: Metadata = {
  title: productTitle("Activate your account", "Ativar conta"),
  description: '',
};
export default async function Auth() {
  return <Activate />;
}
