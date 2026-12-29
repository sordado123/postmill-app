import type { PilotConfig } from '@postmill-ai/helpers/organicat/pilot';
export type Policy = { scopeKey: string; revision: number; data: { mode: 'MANUAL' | 'COPILOT' | 'AUTO'; paused: boolean; dailyCents: number | null; monthlyCents: number | null } };
export type Spend = { id: string; runId: string; status: string; result?: unknown; reservedCents: number; actualCents: number | null; createdAt: string; receipt: string | null };
export type Run = { id: string; projectId: string | null; projectRevision: number; origin: string; stage: string; status: string; scheduledAt: string; fingerprint: string | null; outputId: string | null; postIds: string[]; quality: { checks: { domain: string; status: string; reason: string }[] } | null; learning: Record<string, { status: string; hours: number; metric: string; hypothesis: string; proposedHour: number | null; originalHour: number; applied: boolean; reverted: boolean; results: { postId: string; value: number | null; ratio: number | null; sampleSize: number }[] }>; spends: Spend[] };
export type Operation = { id: string; revision: number; enabled: boolean; invalid?: boolean; createdById: string; data: PilotConfig; nextAt: string | null; activeTest: string | null; runs: Run[]; events: { id: string; code: string; createdAt: string; detail: { reason?: string; note?: string; scope?: string } }[] };
export type Channel = { id: string; name: string; provider: string; disabled: boolean };
export type PilotData = { operations: Operation[]; policies: Policy[]; organizationPolicy: Policy['data'] | null; spends: Spend[]; engineEnabled: boolean; channels: Channel[]; canManage?: boolean; canEdit?: boolean };
export type PilotRequest = (path: string, method?: string, body?: unknown, opts?: { refetch?: boolean }) => Promise<any>;
export const brl = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
// The shared Checkbox emits a synthetic { target: { name, value } } event —
// there is no `checked` field (see libraries/react-shared-libraries/src/form/checkbox.tsx).
export const applyPilotAck = (
  acks: Record<string, boolean>,
  operationId: string,
  event: { target: { value: boolean } },
): Record<string, boolean> => ({ ...acks, [operationId]: event.target.value });
