import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PlatformProviderConfigService } from './platform-provider-config.service';

// SaaS one-click: platform OAuth apps in DB, promoted from the operator org.
// Secrets must move encrypted and never appear in masked views.
describe('PlatformProviderConfigService', () => {
  let repo: any;
  let orgRepo: any;
  let service: PlatformProviderConfigService;
  const encryption = {
    encrypt: (v: string) => `enc:${v}`,
    decrypt: (v: string) => v.replace(/^enc:/, ''),
  } as any;

  const row = (over: Record<string, unknown> = {}) => ({
    id: 'p1',
    identifier: 'facebook',
    name: 'Organicat',
    enabled: true,
    clientId: 'enc:app-id',
    clientSecret: 'enc:app-secret',
    additionalConfig: 'enc:{"configId":"cfg-1"}',
    version: 'v1',
    promotedFromOrgId: 'org1',
    updatedAt: new Date(),
    ...over,
  });

  beforeEach(() => {
    repo = {
      getAll: vi.fn().mockResolvedValue([row()]),
      getByIdentifier: vi.fn().mockResolvedValue(row()),
      upsert: vi.fn(async (identifier: string, data: any) => ({
        ...row(),
        identifier,
        ...data,
      })),
      setEnabled: vi.fn(async (identifier: string, enabled: boolean) =>
        row({ identifier, enabled })
      ),
    };
    orgRepo = {
      getByOrg: vi.fn().mockResolvedValue([]),
      getByIdentifier: vi.fn(),
    };
    service = new PlatformProviderConfigService(repo, orgRepo, encryption);
  });

  it('promote copies encrypted values verbatim and returns no secrets', async () => {
    orgRepo.getByIdentifier.mockResolvedValue({
      name: 'Shop Box - Facebook',
      clientId: 'enc:app-id',
      clientSecret: 'enc:app-secret',
      additionalConfig: 'enc:{"configId":"cfg-1"}',
      version: 'v1',
    });
    const out = await service.promoteFromOrg('org1', 'facebook', 'user1');
    expect(repo.upsert).toHaveBeenCalledWith(
      'facebook',
      expect.objectContaining({
        enabled: true,
        clientId: 'enc:app-id',
        clientSecret: 'enc:app-secret',
        additionalConfig: 'enc:{"configId":"cfg-1"}',
        promotedFromOrgId: 'org1',
      })
    );
    expect(JSON.stringify(out)).not.toContain('app-secret');
  });

  it('promote rejects when org has no saved app', async () => {
    orgRepo.getByIdentifier.mockResolvedValue(null);
    await expect(
      service.promoteFromOrg('org1', 'facebook', 'user1')
    ).rejects.toThrow(/No saved facebook app/);
  });

  it('masked list carries presence flags only', async () => {
    const list = await service.listMasked('org1');
    const fb = list.find((a) => a.identifier === 'facebook')!;
    expect(fb.configured).toBe(true);
    expect(fb.enabled).toBe(true);
    expect(JSON.stringify(list)).not.toContain('app-secret');
    expect(JSON.stringify(list)).not.toContain('app-id');
    // Meta trio always listed so the operator sees what to promote.
    expect(list.map((a) => a.identifier)).toEqual(
      expect.arrayContaining(['facebook', 'instagram', 'instagram-standalone'])
    );
  });

  it('getClientInfo decrypts and surfaces configId; disabled → undefined', async () => {
    const info = await service.getClientInfo('facebook');
    expect(info).toMatchObject({
      client_id: 'app-id',
      client_secret: 'app-secret',
      configId: 'cfg-1',
    });
    repo.getAll.mockResolvedValue([row({ enabled: false })]);
    const fresh = new PlatformProviderConfigService(repo, orgRepo, encryption);
    expect(await fresh.getClientInfo('facebook')).toBeUndefined();
    expect(await fresh.isEnabled('facebook')).toBe(false);
  });

  it('manual upsert encrypts and keeps stored secret when blank', async () => {
    await service.upsertManual(
      'facebook',
      { clientId: 'new-id', configId: 'cfg-2' },
      'user1'
    );
    expect(repo.upsert).toHaveBeenCalledWith(
      'facebook',
      expect.objectContaining({
        clientId: 'enc:new-id',
        clientSecret: 'enc:app-secret',
        additionalConfig: 'enc:{"configId":"cfg-2"}',
      })
    );
  });
});
