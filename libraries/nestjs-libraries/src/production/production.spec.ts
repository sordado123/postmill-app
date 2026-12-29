import { describe, expect, it, vi } from 'vitest';

// Heavy collaborators are stubbed: these specs cover the once() task
// recovery rules (audit 2026-12-28, production/pilot H3), never providers.
vi.mock('../brands/brands.service', () => ({ BrandsService: class {} }));
vi.mock('../database/prisma/file/file.service', () => ({ FileService: class {} }));
vi.mock('../database/prisma/design/design.service', () => ({ DesignService: class {} }));
vi.mock('../database/prisma/storage/storage.service', () => ({ StorageService: class {} }));
vi.mock('../database/prisma/posts/posts.service', () => ({ PostsService: class {} }));
vi.mock('../database/prisma/roles/roles.service', () => ({ RolesService: class {} }));
vi.mock('../media/designer-doc/designer-doc.service', () => ({ DesignerDocService: class {} }));
vi.mock('../media/design-render/design-render.service', () => ({ DesignRenderService: class {} }));
vi.mock('../media/design-render/video-render.service', () => ({ VideoRenderService: class {} }));
vi.mock('../ai/governance/media.service', () => ({ AiMediaService: class {} }));
vi.mock('../research/research.service', () => ({ ResearchService: class {} }));
vi.mock('../media/designer-doc/doc-file-refs', () => ({ collectDocFileIds: () => [], collectDocMediaRefs: () => [] }));
vi.mock('./production-document', () => ({ productionDocument: () => ({}) }));

import { ProductionRepository } from '../database/prisma/production/production.repository';
import { ProductionService, ProductionNotSentError } from './production.service';

// Prisma.PrismaClientKnownRequestError instanceof check in the repository:
// the borrowed @prisma/client in tests is the real package, so build one.
import { Prisma } from '@prisma/client';
const uniqueError = () => new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' } as any);

function repoWith(model: any) {
  return new ProductionRepository({ model } as any, {} as any);
}
function serviceWith(repo: any, extra: any = {}) {
  return new ProductionService(repo, extra.brands || {}, extra.files || {}, extra.designs || {},
    extra.docs || {}, extra.images || {}, extra.storage || {}, {}, {}, extra.research || {},
    extra.video, extra.media);
}

describe('audit H3: production task claim recovery', () => {
  it('a stale RUNNING task becomes UNKNOWN instead of bricking the key', async () => {
    const task = { id: 'task-1', status: 'RUNNING', leaseUntil: new Date(Date.now() - 1000), updatedAt: new Date(Date.now() - 3600000) };
    const repo = repoWith({ productionTask: {
      create: vi.fn(async () => { throw uniqueError(); }),
      findUniqueOrThrow: vi.fn(async () => task),
      updateMany: vi.fn(async () => ({ count: 1 })),
    } });
    const claim = await repo.claim('project-1', 'speech:x');
    expect(claim.claimed).toBe(false);
    expect(claim.task.status).toBe('UNKNOWN');
  });
  it('UNKNOWN video-render tasks are reclaimed (enqueue is idempotent by key)', async () => {
    const task = { id: 'task-1', status: 'UNKNOWN', leaseUntil: null, updatedAt: new Date() };
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const repo = repoWith({ productionTask: {
      create: vi.fn(async () => { throw uniqueError(); }),
      findUniqueOrThrow: vi.fn()
        .mockResolvedValueOnce(task)
        .mockResolvedValueOnce({ ...task, status: 'RUNNING' }),
      updateMany,
    } });
    const claim = await repo.claim('project-1', 'render:o:h', true);
    expect(claim.claimed).toBe(true);
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'RUNNING', attempts: { increment: 1 } });
  });
  it('UNKNOWN paid tasks are not auto-reclaimed without retrySafe', async () => {
    const task = { id: 'task-1', status: 'UNKNOWN', leaseUntil: null, updatedAt: new Date() };
    const repo = repoWith({ productionTask: {
      create: vi.fn(async () => { throw uniqueError(); }),
      findUniqueOrThrow: vi.fn(async () => task),
      updateMany: vi.fn(async () => ({ count: 1 })),
    } });
    await expect(repo.claim('project-1', 'speech:x')).resolves.toMatchObject({ claimed: false });
  });
  it('operator reset is audited and only for UNKNOWN/stale tasks', async () => {
    const task = { id: 'task-1', projectId: 'project-1', key: 'speech:x', status: 'UNKNOWN', leaseUntil: null, updatedAt: new Date(), attempts: 1 };
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const repo = repoWith({ productionTask: {
      findFirst: vi.fn(async () => task),
      updateMany,
      findUniqueOrThrow: vi.fn(async () => ({ ...task, status: 'RESET' })),
    } });
    const reset = await repo.resetTask('org', 'brand', 'project-1', 'task-1', 'user-1', 'conferi o provedor, nada gerado');
    expect(reset?.status).toBe('RESET');
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'RESET', resetById: 'user-1', resetNote: 'conferi o provedor, nada gerado' });
    const running = repoWith({ productionTask: {
      findFirst: vi.fn(async () => ({ ...task, status: 'RUNNING', leaseUntil: new Date(Date.now() + 600000) })),
      updateMany: vi.fn(),
    } });
    await expect(running.resetTask('org', 'brand', 'project-1', 'task-1', 'user-1', 'nota longa o bastante'))
      .rejects.toThrow(/incertas ou com concessão expirada/);
  });
});

describe('audit H3: once() failure classification', () => {
  const onceRepo = (claim: any) => ({
    claim: vi.fn(async () => claim),
    task: vi.fn(async () => ({ count: 1 })),
    touchTask: vi.fn(async () => ({ count: 1 })),
  });
  it('a not-sent failure releases the claim and rethrows the cause', async () => {
    const repo = onceRepo({ claimed: true, task: { id: 'task-1', status: 'RUNNING' } });
    const service = serviceWith(repo);
    const cause = new Error('quota');
    await expect((service as any).once('project-1', 'render:o:h', async () => { throw new ProductionNotSentError(cause); }))
      .rejects.toBe(cause);
    expect(repo.task).toHaveBeenCalledWith('task-1', 'RELEASED');
  });
  it('an unknown failure marks UNKNOWN, never RELEASED', async () => {
    const repo = onceRepo({ claimed: true, task: { id: 'task-1', status: 'RUNNING' } });
    const service = serviceWith(repo);
    await expect((service as any).once('project-1', 'speech:x', async () => { throw new Error('socket reset'); }))
      .rejects.toThrow(/socket reset/);
    expect(repo.task).toHaveBeenCalledWith('task-1', 'UNKNOWN');
  });
  it('DONE results are reused; UNKNOWN explains the operator reset path', async () => {
    const done = serviceWith(onceRepo({ claimed: false, task: { id: 'task-1', status: 'DONE', result: { fileId: 'f1' } } }));
    await expect((done as any).once('project-1', 'speech:x', async () => { throw new Error('must not run'); }))
      .resolves.toEqual({ fileId: 'f1' });
    const unknown = serviceWith(onceRepo({ claimed: false, task: { id: 'task-1', status: 'UNKNOWN' } }));
    await expect((unknown as any).once('project-1', 'speech:x', async () => ({})))
      .rejects.toThrow(/reabra a operação no histórico/);
  });
});
