import { productTitle } from '@postmill-ai/helpers/branding';
import { Metadata } from 'next';
import { Agent } from '@postmill-ai/frontend/components/agents/agent';
import { AgentChat } from '@postmill-ai/frontend/components/agents/agent.chat';
export const metadata: Metadata = {
  title: productTitle("Agent", "Agente"),
  description: '',
};
export default async function Page() {
  return (
    <AgentChat />
  );
}
