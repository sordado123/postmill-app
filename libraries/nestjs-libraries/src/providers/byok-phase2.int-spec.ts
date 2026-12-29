import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { randomUUID } from 'crypto';
import { getTestPrisma } from '../testing/test-db';
import { AuthService } from '@postmill-ai/helpers/auth/auth.service';
import { AuthContextResolver } from '../auth/auth-context.resolver';
import { EncryptionService } from '../encryption/encryption.service';
import { PrismaRepository, PrismaService, PrismaTransaction } from '../database/prisma/prisma.service';
import { OrganizationRepository } from '../database/prisma/organizations/organization.repository';
import { OrgAiSettingsRepository } from '../database/prisma/ai-settings/org-ai-settings.repository';
import { OrgMediaProviderSettingsRepository } from '../database/prisma/media-providers/org-media-provider-settings.repository';
import { ProviderCredentialLinkService } from '../database/prisma/media-providers/provider-credential-link.service';
import { AiSettingsRepository } from '../database/prisma/ai-settings/ai-settings.repository';
import { BudgetService } from '../ai/governance/budget.service';

describe('Fase 2 BYOK and tenant boundaries in PostgreSQL', () => {
  const db = () => getTestPrisma(inject('dbUrl'));
  let prisma: ReturnType<typeof db>;
  let a: string, b: string, userId: string, sessionId: string;
  const encryption = new EncryptionService();
  const secret = 'synthetic-phase2-credential-never-return';
  const rotated = 'synthetic-phase2-rotated-credential';
  const resolution = { latestActiveVersion: () => 'v1', invalidate() {} };
  let ai: OrgAiSettingsRepository, media: OrgMediaProviderSettingsRepository, link: ProviderCredentialLinkService;

  beforeAll(async () => {
    prisma = db();
    a = (await prisma.organization.create({ data: { name: 'F2 org A' } })).id;
    b = (await prisma.organization.create({ data: { name: 'F2 org B' } })).id;
    const user = await prisma.user.create({ data: { email: randomUUID() + '@example.test', providerName: 'LOCAL', activated: true } });
    userId = user.id;
    for (const orgId of [a, b]) {
      const role = await prisma.appRole.create({ data: { organizationId: orgId, key: 'member', name: 'Member' } });
      await prisma.userOrganization.create({ data: { organizationId: orgId, userId, roleId: role.id } });
      await prisma.aIBrandProfile.create({ data: { organizationId: orgId, instructions: 'Synthetic brand ' + orgId } });
    }
    sessionId = (await prisma.session.create({ data: { userId, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3600000) } })).id;
    const service = prisma as unknown as PrismaService;
    ai = new OrgAiSettingsRepository(new PrismaRepository(service), new PrismaTransaction(service));
    media = new OrgMediaProviderSettingsRepository(new PrismaRepository(service), new PrismaTransaction(service));
    link = new ProviderCredentialLinkService(media, ai, encryption, resolution as never);
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.aISpendLog.deleteMany({ where: { organizationId: { in: [a, b] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [a, b] } } });
    if (userId) await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('selects only a live membership and rejects a revoked workspace during the same session', async () => {
    const service = prisma as unknown as PrismaService;
    const orgs = new OrganizationRepository(
      new PrismaRepository(service), new PrismaRepository(service), new PrismaRepository(service),
      new PrismaRepository(service), new PrismaRepository(service), new PrismaTransaction(service),
    );
    const resolver = new AuthContextResolver({
      getUserById: (id: string) => prisma.user.findUnique({ where: { id } }),
      getSessionById: (id: string) => prisma.session.findUnique({ where: { id } }),
    } as never, orgs as never);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const jwt = AuthService.signJWT({ ...user, sid: sessionId });
    const first = await resolver.resolve({ jwt, showOrgId: a });
    expect(first.ok && first.context.org.id).toBe(a);
    await prisma.userOrganization.updateMany({ where: { organizationId: a, userId }, data: { disabled: true } });
    expect(await resolver.resolve({ jwt, showOrgId: a })).toMatchObject({ ok: false, reason: 'no_org' });
    const next = await resolver.resolve({ jwt, showOrgId: b });
    expect(next.ok && next.context.org.id).toBe(b);
    await prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    expect(await resolver.resolve({ jwt, showOrgId: b })).toMatchObject({ ok: false });
  });

  it('encrypts, rotates and revokes every linked version without changing another tenant', async () => {
    await ai.upsert(a, 'openai', { credentials: encryption.encrypt(JSON.stringify({ apiKey: secret })), enabled: true });
    await ai.upsert(a, 'openai', { credentials: encryption.encrypt(JSON.stringify({ apiKey: secret })), enabled: true }, 'v2');
    await ai.upsert(b, 'openai', { credentials: encryption.encrypt(JSON.stringify({ apiKey: secret })), enabled: true });
    const stored = await ai.getByIdentifier(a, 'openai');
    expect(stored!.credentials).toMatch(/^v2:/);
    expect(stored!.credentials).not.toContain(secret);
    await ai.upsert(a, 'openai', { credentials: encryption.encrypt(JSON.stringify({ apiKey: rotated })) });
    await link.syncFromAiProvider(a, 'openai', { apiKey: rotated });
    expect(encryption.decrypt((await media.getByIdentifier(a, 'openai'))!.credentials!)).toContain(rotated);
    await link.revoke(a, 'openai');
    expect((await ai.getByOrg(a)).every(row => !row.enabled && !row.credentials)).toBe(true);
    expect((await media.getByOrg(a)).every(row => !row.enabled && !row.credentials)).toBe(true);
    expect((await ai.getByIdentifier(b, 'openai'))!.enabled).toBe(true);
  });

  it('records a replayed call once and keeps the model usage scoped', async () => {
    const p = prisma as unknown as PrismaService;
    const meter = () => new BudgetService(
      { getSettings: async () => ({ budgetSettings: {} }) } as never,
      { getOrgBudget: async () => null } as never,
      new PrismaRepository(p), new PrismaRepository(p),
      { notifyBudgetThreshold: async () => undefined } as never,
      new PrismaRepository(p), new PrismaTransaction(p),
    );
    const event = { id: randomUUID(), organizationId: a, provider: 'openai', model: 'synthetic-unpriced-model',
      scope: 'utility', inputTokens: 10, outputTokens: 20, costUsd: 0, fallbackCostUsd: 0.02 };
    await Promise.all([meter().recordSpend(event), meter().recordSpend(event)]);
    expect(await prisma.aISpendLog.count({ where: { id: event.id } })).toBe(1);
    const r = new PrismaRepository(p) as never;
    const repository = new AiSettingsRepository(r, r, r, r, r, r, r, r, r, r, new PrismaTransaction(p));
    const rows = await repository.getUsageEntries(a);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ model: event.model, inputTokens: 10, outputTokens: 20 });
    expect(await repository.getUsageEntries(b)).toEqual([]);
    expect(JSON.stringify(rows)).not.toContain(secret);
  });
});
