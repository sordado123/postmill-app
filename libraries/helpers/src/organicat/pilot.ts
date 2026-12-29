import { z } from 'zod';
import { productionFormats } from './production';
const text = (max: number) => z.string().trim().max(max);
export const pilotModes = ['MANUAL', 'COPILOT', 'AUTO'] as const;
export const pilotPolicySchema = z.object({
  mode: z.enum(pilotModes), paused: z.boolean(),
  dailyCents: z.number().int().min(0).max(100000000).nullable(), monthlyCents: z.number().int().min(0).max(100000000).nullable(),
}).strict();
export const defaultPilotPolicy = { mode: 'MANUAL' as const, paused: false, dailyCents: 0, monthlyCents: 0 };
export const tariffSchema = z.object({
  amountCents: z.number().int().positive().max(10000000), currency: z.enum(['BRL', 'USD']),
  brlPerUnit: z.number().positive().max(1000), observedAt: z.string().datetime(), validUntil: z.string().datetime(),
  basis: text(1000).min(1), marginPct: z.number().min(0).max(100),
}).strict();
// M7: destination settings are spread into post creation and echoed on every
// workspace load, so bound their size/depth instead of accepting any JSON.
const boundedSettings = z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
  const walk = (node: unknown, depth: number): boolean => {
    if (depth > 5) return false;
    if (Array.isArray(node)) return node.length <= 100 && node.every(item => walk(item, depth + 1));
    if (node && typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      return entries.length <= 50 && entries.every(([key, item]) => key.length <= 100 && walk(item, depth + 1));
    }
    return typeof node !== 'string' || node.length <= 2000;
  };
  let size = 0;
  try { size = JSON.stringify(value).length; } catch { size = Infinity; }
  if (size > 5000 || !walk(value, 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Configurações do destino grandes ou profundas demais (máx. 5 KB).' });
});
export const pilotConfigSchema = z.object({
  sourceMode: z.enum(["POOL", "STRATEGY", "APPROVED"]), recipeId: text(100).nullable(), assetIds: z.array(text(100).min(1)).max(30), projectIds: z.array(text(100).min(1)).max(100), name: text(150).min(1), campaignId: text(100).nullable(), mode: z.enum(pilotModes),
  timezone: text(100).refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }),
  hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59),
  dailyLimit: z.number().int().min(1).max(30), leadMinutes: z.number().int().min(15).max(10080),
  format: z.enum(productionFormats), triggers: z.array(z.enum(['DAILY', 'MANUAL', 'VISUAL'])).min(1).max(3),
  destinations: z.array(z.object({ integrationId: text(100).min(1), settings: boundedSettings }).strict()).max(10),
  ai: z.object({ provider: text(100), version: text(30), model: text(200), enabled: z.boolean(), tariff: tariffSchema.nullable() }).strict(),
  conditions: z.object({ maxDurationSeconds: z.number().min(1).max(180), requireSources: z.boolean(), requireConfirmedProduct: z.boolean() }).strict(),
  learning: z.object({ metric: z.enum(['views', 'likes', 'comments', 'shares', 'saves', 'clicks']), hypothesis: text(1000), proposedHour: z.number().int().min(0).max(23).nullable() }).strict(),
  actions: z.object({ writeScript: z.boolean(), export: z.boolean(), calendar: z.boolean(), publish: z.boolean() }).strict(),
}).strict().superRefine((data, ctx) => {
  if (new Set(data.destinations.map(d => d.integrationId)).size !== data.destinations.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Destino repetido.' });
  // Duplicate ids/triggers would double-count pool pieces and fire the same
  // trigger twice (audit D-14); reject like duplicate destinations.
  for (const [field, values] of [['assetIds', data.assetIds], ['projectIds', data.projectIds], ['triggers', data.triggers]] as const)
    if (new Set(values).size !== values.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: 'Valor repetido em ' + field + '.' });
  if (data.actions.publish && (!data.actions.export || !data.actions.calendar || !data.destinations.length)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Publicação exige exportação, agenda e destino explícitos.' });
  if (data.sourceMode === 'POOL' && !data.projectIds.length || data.sourceMode !== 'POOL' && !data.actions.writeScript) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Selecione peças ou autorize a geração de roteiro.' });
  if ((data.ai.enabled || data.actions.writeScript) && (!data.ai.provider || !data.ai.version || !data.ai.model || !data.ai.tariff)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A revisão com IA exige provedor/modelo explícitos e tarifa vigente por chamada.' });
});
export type PilotConfig = z.infer<typeof pilotConfigSchema>;
export const defaultPilotConfig: PilotConfig = { sourceMode: 'POOL', recipeId: null, assetIds: [], projectIds: [], name: '', campaignId: null, mode: 'COPILOT', timezone: 'America/Sao_Paulo', hour: 9, minute: 0, dailyLimit: 1, leadMinutes: 60, format: 'IMAGE', triggers: ['MANUAL'], destinations: [], ai: { provider: '', version: 'v1', model: '', enabled: false, tariff: null }, conditions: { maxDurationSeconds: 180, requireSources: true, requireConfirmedProduct: true }, learning: { metric: 'views', hypothesis: '', proposedHour: null }, actions: { writeScript: false, export: true, calendar: true, publish: false } };
export function resolvePilotMode(modes: string[]) {
  // No scope resolved (empty list) is the most restrictive mode, never
  // undefined via Math.min(...[]) === Infinity (audit D-14).
  if (!modes.length) return 'MANUAL' as const;
  return pilotModes[Math.min(...modes.map(mode => Math.max(0, pilotModes.indexOf(mode as typeof pilotModes[number]))))];
}
export function pilotTariffCents(input: z.infer<typeof tariffSchema>, now = new Date()) {
  const tariff = tariffSchema.parse(input);
  if (new Date(tariff.observedAt) > now || new Date(tariff.validUntil) <= now || new Date(tariff.observedAt) >= new Date(tariff.validUntil)) throw Error('Tarifa ausente ou vencida.');
  if (tariff.currency === 'BRL' && tariff.brlPerUnit !== 1) throw Error('A tarifa em real deve usar câmbio 1.');
  return Math.ceil(tariff.amountCents * tariff.brlPerUnit * (1 + tariff.marginPct / 100));
}
