import { productTitle } from '@postmill-ai/helpers/branding';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@postmill-ai/frontend/components/auth/after.activate';
export const metadata: Metadata = {
  title: productTitle("Activate your account", "Ativar conta"),
  description: '',
};
export default async function Auth() {
  return <AfterActivate />;
}
