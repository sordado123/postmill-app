import { inject, describe, it, expect, vi } from 'vitest';
import { getTestPrisma } from '../../../testing/test-db';

describe('Organicat signup trial in PostgreSQL', () => {
  it('creates a card-free trial and prevents reuse after deletion with an email alias', async () => {
    vi.stubEnv('NEXT_PUBLIC_ORGANICAT_BR', 'true');
    vi.resetModules();
    const { OrganizationRepository } = await import('../organizations/organization.repository');
    const { PrismaRepository, PrismaTransaction } = await import('../prisma.service');
    const { isSubscriptionLive } = await import('./subscription.liveness');
    const prisma = getTestPrisma(inject('dbUrl'));
    const service = prisma as any;
    const repo = new OrganizationRepository(
      new PrismaRepository(service), new PrismaRepository(service),
      new PrismaRepository(service), new PrismaRepository(service),
      new PrismaRepository(service), new PrismaTransaction(service)
    );
    const email = 'signup-' + Date.now() + '@gmail.com';
    let orgId: string | undefined;
    try {
      const first = await repo.createOrgAndUser({ company: 'Trial test', email, password: 'Test-only-password-123!', provider: 'LOCAL' } as any, false, '127.0.0.1', 'integration');
      orgId = first.id;
      const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: first.id } });
      expect(sub.provider).toBe('manual');
      expect(sub.trialEndsAt!.getTime() - sub.createdAt.getTime()).toBeGreaterThan(14 * 86400000 - 10000);
      expect(isSubscriptionLive(sub, sub.trialEndsAt!)).toBe(false);
      await prisma.organization.delete({ where: { id: first.id } });
      const second = await repo.createOrgAndUser({ company: 'Reuse test', email: email.replace('@', '+alias@'), password: 'Test-only-password-123!', provider: 'LOCAL' } as any, false, '127.0.0.1', 'integration');
      orgId = second.id;
      expect(await prisma.subscription.findUnique({ where: { organizationId: second.id } })).toBeNull();
    } finally {
      if (orgId) await prisma.organization.deleteMany({ where: { id: orgId } });
      await prisma.user.deleteMany({ where: { email: { in: [email, email.replace('@', '+alias@')] } } });
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });
});
