import { describe, expect, it, vi } from 'vitest';
import { AdminOpsService } from './admin-ops.service';

const admin = { id: 'op-1', isSuperAdmin: true };
const member = { id: 'u-1', isSuperAdmin: false };
const now = new Date('2026-12-28T12:00:00Z');

function make(over: Record<string, any> = {}) {
  const repo = {
    organization: vi.fn().mockResolvedValue({ id: 'org-1', name: 'Loja' }),
    createGrant: vi.fn().mockImplementation(async (d: any) => ({ id: 'g1', ...d })),
    updateGrant: vi.fn().mockResolvedValue({ count: 1 }),
    grant: vi.fn().mockResolvedValue({ id: 'g1', organizationId: 'org-1', status: 'ACTIVE', tier: 'PRO' }),
    setManualSubscriptionEnd: vi.fn().mockResolvedValue({ count: 1 }),
    couponByCode: vi.fn().mockResolvedValue(null),
    createCoupon: vi.fn().mockImplementation(async (d: any) => ({ id: 'c1', redeemedCount: 0, active: true, ...d })),
    redemption: vi.fn().mockResolvedValue(null),
    claimCouponSlot: vi.fn().mockResolvedValue(true),
    releaseCouponSlot: vi.fn().mockResolvedValue({ count: 1 }),
    createRedemption: vi.fn().mockImplementation(async (d: any) => ({ id: 'r1', ...d })),
    createImpersonation: vi.fn().mockImplementation(async (d: any) => ({ id: 's1', ...d })),
    endImpersonations: vi.fn().mockResolvedValue({ count: 1 }),
    subscription: vi.fn().mockResolvedValue({ subscriptionTier: 'STARTER' }),
    bulkSignals: vi.fn().mockResolvedValue({ orgLastHour: 0, channelLastHour: 0, channelId: null, identicalLastHour: 0 }),
    openAbuseCase: vi.fn().mockResolvedValue(null),
    createAbuseCase: vi.fn().mockImplementation(async (d: any) => ({ id: 'a1', status: 'OPEN', notifiedAt: null, ...d })),
    updateAbuseCase: vi.fn().mockResolvedValue({ count: 1 }),
    abuseCase: vi.fn().mockResolvedValue({ id: 'a1', organizationId: 'org-1', status: 'OPEN', level: 'CONTAIN', notifiedAt: now }),
    ...over.repo,
  };
  const payments = { grantSubscription: vi.fn().mockResolvedValue({}), ...over.payments };
  const audit = { create: vi.fn().mockResolvedValue({}), ...over.audit };
  const notifications = { notify: vi.fn().mockResolvedValue({}), ...over.notifications };
  return {
    service: new AdminOpsService(repo as any, payments as any, audit as any, notifications as any),
    repo, payments, audit, notifications,
  };
}

describe('AdminOpsService — operador comum sem acesso', () => {
  it('recusa membro comum em todas as superfícies', async () => {
    const { service } = make();
    await expect(service.overview(member as any)).rejects.toThrow(/operador/);
    await expect(service.grantPlan(member as any, 'org-1', { tier: 'PRO', reason: 'motivo válido aqui' })).rejects.toThrow(/operador/);
    await expect(service.createCoupon(member as any, { code: 'ABC10', kind: 'PERCENT', value: 10 })).rejects.toThrow(/operador/);
    await expect(service.startImpersonation(member as any, null, { targetUserId: 'x', reason: 'suporte ao cliente' })).rejects.toThrow(/operador/);
    await expect(service.evaluateAbuse(member as any, 'org-1')).rejects.toThrow(/operador/);
  });
});

describe('concessão com prazo e expiração', () => {
  it('concede via caminho existente, agenda fim e audita motivo', async () => {
    const { service, repo, payments, audit } = make();
    await service.grantPlan(admin, 'org-1', { tier: 'PRO', days: 30, reason: 'cortesia comercial aprovada' }, now);
    expect(payments.grantSubscription).toHaveBeenCalledWith('org-1', 'op-1', 'PRO');
    expect(repo.setManualSubscriptionEnd).toHaveBeenCalledWith('org-1', new Date('2027-01-27T12:00:00Z'));
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin.plan_grant' }));
  });
  it('expirar encerra a assinatura manual e audita', async () => {
    const { service, repo, audit } = make();
    const result = await service.expireGrant(admin, 'g1', { reason: 'fim da cortesia combinada' }, now);
    expect(repo.setManualSubscriptionEnd).toHaveBeenCalledWith('org-1', now);
    expect(result.subscriptionEnded).toBe(true);
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin.plan_grant_expire' }));
  });
  it('falha na concessão marca FAILED e propaga', async () => {
    const { service, repo } = make({ payments: { grantSubscription: vi.fn().mockRejectedValue(new Error('vendor')) } });
    await expect(service.grantPlan(admin, 'org-1', { tier: 'PRO', reason: 'cortesia comercial aprovada' }, now)).rejects.toThrow('vendor');
    expect(repo.updateGrant).toHaveBeenCalledWith('g1', expect.objectContaining({ status: 'FAILED' }));
  });
});

describe('cupons', () => {
  it('resgata com desconto e libera a vaga se a gravação falhar', async () => {
    const coupon = { id: 'c1', code: 'ABC10', kind: 'PERCENT', value: 10, redeemedCount: 0, maxRedemptions: 5, active: true };
    const { service } = make({ repo: { couponByCode: vi.fn().mockResolvedValue(coupon) } });
    const ok = await service.redeemCoupon(admin, 'org-1', 'abc10', 'PRO', now);
    expect(ok.discountCents).toBe(1490);

    const failing = make({
      repo: {
        couponByCode: vi.fn().mockResolvedValue(coupon),
        createRedemption: vi.fn().mockRejectedValue(new Error('db')),
      },
    });
    await expect(failing.service.redeemCoupon(admin, 'org-1', 'ABC10', 'PRO', now)).rejects.toThrow('db');
    expect(failing.repo.releaseCouponSlot).toHaveBeenCalledWith('c1');
  });
});

describe('impersonação auditada', () => {
  it('exige motivo, registra início/fim e fecha no fim', async () => {
    const { service, audit, repo } = make();
    await expect(service.startImpersonation(admin, 'org-1', { targetUserId: 'u2', reason: 'oi' }, now)).rejects.toThrow();
    const session = await service.startImpersonation(admin, 'org-1', { targetUserId: 'u2', reason: 'suporte ao cliente #9', minutes: 30 }, now);
    expect(session.expiresAt).toEqual(new Date(now.getTime() + 1800000));
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'user.impersonate.start' }));
    await service.endImpersonation(admin, 'u2', 'org-1', 'operator_ended', now);
    expect(repo.endImpersonations).toHaveBeenCalled();
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'user.impersonate.end' }));
  });
  it('sem auditoria, sem impersonação (fail closed)', async () => {
    const { service, repo } = make({ audit: { create: vi.fn().mockRejectedValue(new Error('audit down')) } });
    await expect(service.startImpersonation(admin, 'org-1', { targetUserId: 'u2', reason: 'suporte ao cliente #9' }, now)).rejects.toThrow('audit down');
    expect(repo.endImpersonations).toHaveBeenCalledWith('op-1', 'u2', 'audit_failed', now);
  });
});

describe('anti-abuso', () => {
  it('volume normal não cria caso nem avisa', async () => {
    const { service, repo, notifications } = make();
    const result = await service.evaluateAbuse(admin, 'org-1', now);
    expect(result.verdict.level).toBe('NONE');
    expect(repo.createAbuseCase).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });
  it('inundação contém, avisa a org e audita; revisão libera', async () => {
    const { service, repo, notifications, audit } = make({
      repo: {
        bulkSignals: vi.fn().mockResolvedValue({ orgLastHour: 400, channelLastHour: 400, channelId: 'ch1', identicalLastHour: 0 }),
      },
    });
    const result = await service.evaluateAbuse(admin, 'org-1', now);
    expect(result.verdict.level).toBe('CONTAIN');
    expect(repo.createAbuseCase).toHaveBeenCalledWith(expect.objectContaining({
      level: 'CONTAIN', integrationId: null,
      containmentUntil: new Date(now.getTime() + 3600000),
    }));
    expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org-1' }));
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin.abuse_detected' }));

    await service.reviewAbuseCase(admin, 'a1', { release: true, note: 'lote legítimo confirmado' }, now);
    expect(repo.updateAbuseCase).toHaveBeenCalledWith('a1', expect.objectContaining({ status: 'RELEASED' }));
    expect(audit.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin.abuse_release' }));
  });
  it('revisão sem nota é recusada', async () => {
    const { service } = make();
    await expect(service.reviewAbuseCase(admin, 'a1', { release: true, note: 'ok' }, now)).rejects.toThrow(/nota/);
  });
});
