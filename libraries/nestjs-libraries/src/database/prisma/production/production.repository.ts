import { isDeepStrictEqual } from 'node:util';
import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaRepository, PrismaTransaction } from '../prisma.service';

@Injectable()
export class ProductionRepository {
  constructor(private db: PrismaRepository<'productionRecipe' | 'productionProject' | 'productionAsset' | 'productionOutput' | 'productionTask'>, private transaction: PrismaTransaction) {}
  recipeForPilot(organizationId: string, brandId: string, id: string) { return this.db.model.productionRecipe.findFirst({ where: { id, organizationId, brandId } }); }
  workspace(organizationId: string, brandId: string) {
    const where = { organizationId, brandId };
    return Promise.all([
      this.db.model.productionRecipe.findMany({ where, take: 100, orderBy: { updatedAt: 'desc' } }),
      this.db.model.productionProject.findMany({ where, take: 300, orderBy: { updatedAt: 'desc' }, include: { outputs: true, tasks: { select: { id: true, key: true, status: true, result: true, updatedAt: true, attempts: true, resetById: true, resetAt: true, resetNote: true } } } }),
      this.db.model.productionAsset.findMany({ where, take: 1000, orderBy: { updatedAt: 'desc' } }),
    ]);
  }
  project(organizationId: string, brandId: string, id: string) {
    return this.db.model.productionProject.findFirst({ where: { id, organizationId, brandId }, include: { outputs: true } });
  }
  async recipe(org: string, brand: string, data: Prisma.InputJsonValue, id?: string, revision = 0) {
    return this.transaction.model.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "AIBrandProfile" WHERE id=${brand} AND "organizationId"=${org} FOR UPDATE`;
      if (!id) {
        if (await tx.productionRecipe.count({ where: { organizationId: org, brandId: brand } }) >= 100) throw new ConflictException('Limite de 100 receitas por marca.');
        return tx.productionRecipe.create({ data: { organizationId: org, brandId: brand, data } });
      }
      const saved = await tx.productionRecipe.updateMany({ where: { id, organizationId: org, brandId: brand, revision }, data: { data, revision: { increment: 1 } } });
      if (!saved.count) throw new ConflictException('A receita mudou. Recarregue.');
      return tx.productionRecipe.findFirst({ where: { id, organizationId: org, brandId: brand } });
    });
  }
  async createBatch(org: string, brand: string, user: string, key: string, items: Prisma.InputJsonValue[], sourceSlotId?: string) {
    return this.transaction.model.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "AIBrandProfile" WHERE id=${brand} AND "organizationId"=${org} FOR UPDATE`;
      const where = { organizationId: org, brandId: brand, batchKey: key };
      const existing = await tx.productionProject.findMany({ where, orderBy: { batchIndex: 'asc' } });
      if (existing.length) {
        // M5: same batch key with a different payload is a conflict, not a
        // silent success that discards the edits (lost response + resubmit).
        const same = existing.length === items.length && existing.every((row, index) =>
          isDeepStrictEqual(row.data, items[index]) && (row.sourceSlotId || null) === (sourceSlotId || null));
        if (!same) throw new ConflictException('Esta chave de lote já foi usada com outro conteúdo. Recarregue o estúdio e envie como um novo lote.');
        return existing;
      }
      if (await tx.productionProject.count({ where: { organizationId: org, brandId: brand } }) + items.length > 300) throw new ConflictException('Limite de 300 peças por marca.');
      await tx.productionProject.createMany({ data: items.map((data, batchIndex) => ({ ...where, createdById: user, batchIndex, data, sourceSlotId })) });
      return tx.productionProject.findMany({ where, orderBy: { batchIndex: 'asc' } });
    });
  }
  async update(org: string, brand: string, id: string, revision: number, data: Prisma.InputJsonValue) {
    const result = await this.db.model.productionProject.updateMany({ where: { id, organizationId: org, brandId: brand, revision }, data: { data, revision: { increment: 1 }, status: 'DRAFT' } });
    if (!result.count) throw new ConflictException('A peça mudou. Recarregue antes de salvar.');
    return this.project(org, brand, id);
  }
  status(org: string, brand: string, id: string, revision: number, status: string) {
    return this.db.model.productionProject.updateMany({ where: { id, organizationId: org, brandId: brand, revision }, data: { status } });
  }
  async asset(org: string, brand: string, fileId: string, revision: number, data: Prisma.InputJsonValue) {
    return this.transaction.model.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "AIBrandProfile" WHERE id=${brand} AND "organizationId"=${org} FOR UPDATE`;
      const where = { organizationId: org, brandId: brand, fileId };
      const current = await tx.productionAsset.findUnique({ where: { organizationId_brandId_fileId: where } });
      if ((current?.revision || 0) !== revision) throw new ConflictException('A licença mudou. Recarregue.');
      if (!current && await tx.productionAsset.count({ where: { organizationId: org, brandId: brand } }) >= 1000) throw new ConflictException('Limite de 1.000 materiais por marca.');
      return tx.productionAsset.upsert({ where: { organizationId_brandId_fileId: where }, create: { ...where, data }, update: { data, revision: { increment: 1 } } });
    });
  }
  assets(org: string, brand: string, fileIds: string[]) {
    return this.db.model.productionAsset.findMany({ where: { organizationId: org, brandId: brand, fileId: { in: fileIds } } });
  }
  output(projectId: string, projectRevision: number, format: string) {
    return this.db.model.productionOutput.upsert({ where: { projectId_projectRevision_format: { projectId, projectRevision, format } }, create: { projectId, projectRevision, format }, update: {} });
  }
  async attachRender(id: string, fingerprint: string, jobId: string | null, artifactIds: string[]) {
    const result = await this.db.model.productionOutput.updateMany({ where: { id, approvedHash: fingerprint }, data: { renderHash: fingerprint, jobId, artifactIds } });
    if (!result.count) throw new ConflictException('A aprovação mudou durante a exportação. O resultado foi preservado no histórico.');
    return this.db.model.productionOutput.findUniqueOrThrow({ where: { id } });
  }
  saveOutput(id: string, data: Prisma.ProductionOutputUncheckedUpdateInput) { return this.db.model.productionOutput.update({ where: { id }, data }); }
  // H3 (audit 2026-12-28): tasks carry a lease (heartbeat-renewed while the
  // side effect runs). A stale RUNNING task becomes UNKNOWN instead of
  // bricking the key forever; UNKNOWN/RUNNING-stale tasks whose downstream
  // operation is idempotent (video enqueue by key) are reclaimed in place,
  // and an operator reset (audited) reopens the rest.
  async claim(projectId: string, key: string, retrySafe = false) {
    const leaseUntil = new Date(Date.now() + 600000);
    try { return { claimed: true, task: await this.db.model.productionTask.create({ data: { projectId, key, leaseUntil, attempts: 1 } }) }; }
    catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    }
    const task = await this.db.model.productionTask.findUniqueOrThrow({ where: { projectId_key: { projectId, key } } });
    if (task.status === 'DONE') return { claimed: false, task };
    const stale = task.status === 'RUNNING' && (task.leaseUntil ? task.leaseUntil <= new Date() : task.updatedAt <= new Date(Date.now() - 600000));
    if (['RESET', 'RELEASED'].includes(task.status) || retrySafe && (task.status === 'UNKNOWN' || stale)) {
      const reclaimed = await this.db.model.productionTask.updateMany({ where: { id: task.id, status: task.status, updatedAt: task.updatedAt }, data: { status: 'RUNNING', result: Prisma.DbNull, leaseUntil, attempts: { increment: 1 } } });
      if (reclaimed.count) return { claimed: true, task: await this.db.model.productionTask.findUniqueOrThrow({ where: { id: task.id } }) };
      return { claimed: false, task: await this.db.model.productionTask.findUniqueOrThrow({ where: { id: task.id } }) };
    }
    if (stale) {
      await this.db.model.productionTask.updateMany({ where: { id: task.id, status: 'RUNNING', updatedAt: task.updatedAt }, data: { status: 'UNKNOWN', leaseUntil: null } });
      return { claimed: false, task: { ...task, status: 'UNKNOWN', leaseUntil: null } };
    }
    return { claimed: false, task };
  }
  touchTask(id: string) {
    return this.db.model.productionTask.updateMany({ where: { id, status: 'RUNNING' }, data: { leaseUntil: new Date(Date.now() + 600000) } });
  }
  task(id: string, status: string, result?: Prisma.InputJsonValue) {
    return this.db.model.productionTask.updateMany({ where: { id, status: 'RUNNING' }, data: { status, leaseUntil: null, ...(result === undefined ? {} : { result }) } });
  }
  // Operator reset for UNKNOWN (or stale RUNNING) tasks: audited with actor,
  // time and note; the next attempt reuses the same key. Resetting asserts
  // the operator checked the provider/files and accepts a possible repeat.
  async resetTask(org: string, brand: string, projectId: string, taskId: string, user: string, note: string) {
    const task = await this.db.model.productionTask.findFirst({ where: { id: taskId, projectId, project: { organizationId: org, brandId: brand } } });
    if (!task) return null;
    const stale = task.status === 'RUNNING' && (task.leaseUntil ? task.leaseUntil <= new Date() : task.updatedAt <= new Date(Date.now() - 600000));
    if (task.status !== 'UNKNOWN' && !stale) throw new ConflictException('Somente operações incertas ou com concessão expirada podem ser reabertas.');
    const result = await this.db.model.productionTask.updateMany({ where: { id: taskId, status: task.status, updatedAt: task.updatedAt }, data: { status: 'RESET', result: Prisma.DbNull, leaseUntil: null, resetById: user, resetAt: new Date(), resetNote: note } });
    if (!result.count) throw new ConflictException('A operação mudou. Recarregue.');
    return this.db.model.productionTask.findUniqueOrThrow({ where: { id: taskId } });
  }
}
