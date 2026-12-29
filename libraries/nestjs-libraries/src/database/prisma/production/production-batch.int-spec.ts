import { expect, inject, it } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { getTestPrisma } from '../../../testing/test-db';
import { PrismaRepository, PrismaService, PrismaTransaction } from '../prisma.service';
import { ProductionRepository } from './production.repository';

it('serializes two 30-piece requests and distinguishes JSONB key order from edits', async () => {
  const db = getTestPrisma(inject('dbUrl'));
  const service = db as unknown as PrismaService;
  const repo = new ProductionRepository(new PrismaRepository(service), new PrismaTransaction(service));
  const org = await db.organization.create({ data: { name: 'Batch QA' } });
  try {
    const brand = await db.aIBrandProfile.create({ data: { organizationId: org.id, name: 'Café' } });
    const items = Array.from({ length: 30 }, (_, i) => ({
      title: 'Café ' + i, scenes: [{ text: 'Hoje', id: 'a' }, { text: 'Amanhã', id: 'b' }],
    }));
    const submit = () => repo.createBatch(org.id, brand.id, 'local', 'batch', items);
    const [a, b] = await Promise.all([submit(), submit()]);
    expect(a).toHaveLength(30);
    expect(b.map(p => p.id)).toEqual(a.map(p => p.id));
    items[0].scenes.reverse();
    await expect(submit()).rejects.toBeInstanceOf(ConflictException);
    expect(await db.productionProject.count({ where: { organizationId: org.id } })).toBe(30);
  } finally {
    await db.organization.delete({ where: { id: org.id } });
    await db.$disconnect();
  }
});
