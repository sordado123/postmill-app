import { z } from 'zod';

export const productionFormats = ['REEL', 'STORY', 'CAROUSEL', 'IMAGE', 'TEXT', 'CUT', 'LONG', 'COVER'] as const;
const text = (max: number) => z.string().trim().max(max);
export const recipeSchema = z.object({
  name: text(100).min(1), kind: z.enum(['FACELESS', 'PRODUCT']),
  style: text(2000), voice: text(200), provider: text(100), instructions: text(2000),
  constraints: text(3000), font: text(100).min(1),
  foreground: z.string().regex(/^#[0-9a-f]{6}$/i), background: z.string().regex(/^#[0-9a-f]{6}$/i),
  format: z.enum(productionFormats), volume: z.number().min(0).max(1),
  estimatedCostCents: z.number().int().min(0).max(100000000).nullable(), costNote: text(500),
}).strict();
export type ProductionRecipeData = z.infer<typeof recipeSchema>;
export const defaultProductionRecipe: ProductionRecipeData = {
  name: 'Série editorial', kind: 'FACELESS', style: '', voice: '', provider: '', instructions: '',
  constraints: '', font: 'Inter', foreground: '#ffffff', background: '#142026', format: 'REEL', volume: 1,
  estimatedCostCents: null, costNote: '',
};
export const sceneSchema = z.object({
  id: text(100).min(1), narration: text(3000), text: text(1500), direction: text(1500),
  sourceNote: text(2000), durationMs: z.number().int().min(500).max(180000),
  visualId: text(100).nullable(), audioId: text(100).nullable(),
  trimMs: z.number().int().min(0).max(180000), audioTrimMs: z.number().int().min(0).max(180000),
  timing: z.enum(['ESTIMATED', 'REVIEWED']),
}).strict().superRefine((scene, ctx) => {
  // A trim offset at/past the scene duration leaves nothing to render
  // (audit D-14).
  if (scene.trimMs >= scene.durationMs)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['trimMs'], message: 'Corte visual deve ser menor que a duração da cena.' });
  if (scene.audioTrimMs >= scene.durationMs)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['audioTrimMs'], message: 'Corte de áudio deve ser menor que a duração da cena.' });
});
export type ProductionScene = z.infer<typeof sceneSchema>;
export const projectSchema = z.object({
  title: text(200).min(1), goal: text(1000), hook: text(1500), caption: text(10000),
  sources: text(6000), recipe: recipeSchema,
  scenes: z.array(sceneSchema).min(1).max(30),
}).strict().superRefine((data, ctx) => {
  if (new Set(data.scenes.map(s => s.id)).size !== data.scenes.length)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Identificadores de cena repetidos.' });
  if (data.scenes.reduce((sum, s) => sum + s.durationMs, 0) > 180000)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O renderizador atual aceita até 180 segundos por versão.' });
  if (data.recipe.estimatedCostCents !== null && !data.recipe.costNote)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Informe a base do custo estimado por peça.' });
});
export type ProductionProjectData = z.infer<typeof projectSchema>;
export const assetSchema = z.object({
  fileId: text(100).min(1), rights: z.enum(['OWNED', 'LICENSED']),
  // Explicit offset/Z required, same contract as the DTOs (audit D-14):
  // a naive local datetime is ambiguous for a rights expiry.
  note: text(2000).min(1), expiresAt: z.string().datetime({ offset: true }).nullable(), active: z.boolean(),
}).strict();
export function emptyProductionScene(id: string): ProductionScene {
  return { id, narration: '', text: '', direction: '', sourceNote: '', durationMs: 5000, visualId: null, audioId: null, trimMs: 0, audioTrimMs: 0, timing: 'ESTIMATED' };
}
