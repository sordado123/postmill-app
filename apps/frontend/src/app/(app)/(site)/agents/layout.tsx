import { productTitle } from '@postmill-ai/helpers/branding';
import { Metadata } from 'next';
import { Agent } from '@postmill-ai/frontend/components/agents/agent';
export const metadata: Metadata = {
  title: productTitle("Agent", "Agente"),
  description: 'agents',
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <Agent>{children}</Agent>;
}
