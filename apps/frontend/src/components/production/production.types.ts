import type { ProductionProjectData, ProductionRecipeData } from '@postmill-ai/helpers/organicat/production';
export type Recipe = { id: string; revision: number; data: ProductionRecipeData };
export type Output = { id: string; projectRevision: number; format: string; designId: string | null; approvedAt: string | null; jobId: string | null; postId: string | null; artifactIds: string[] };
export type Task = { id: string; key: string; status: string; attempts?: number; resetAt?: string | null; resetNote?: string | null; result: { fileId?: string; name?: string; path?: string } | null };
export type Piece = { id: string; revision: number; status: string; batchKey: string; batchIndex: number; data: ProductionProjectData; outputs: Output[]; tasks: Task[] };
export type Asset = { id: string; fileId: string; revision: number; usable: boolean; data: { fileId: string; rights: 'OWNED' | 'LICENSED'; note: string; expiresAt: string | null; active: boolean }; file: { id: string; name: string; path: string; kind: 'image' | 'video' | 'audio' } | null };
export type StudioData = { recipes: Recipe[]; projects: Piece[]; assets: Asset[]; costs: { knownCents: number; unknownItems: number } };
export type Run = (path: string, method?: string, body?: unknown, opts?: { refetch?: boolean; quiet?: boolean }) => Promise<any>;
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
