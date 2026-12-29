import { describe, expect, it, vi } from 'vitest';
import { validate } from 'class-validator';
import { UsersController } from './users.controller';
import { ChangeOrgDto } from '@postmill-ai/nestjs-libraries/dtos/users/change-org.dto';

// Audit D-15: change-org had no DTO and no spec.
describe('UsersController change-org', () => {
  const make = (orgs: any[]) => {
    const orgService = { getOrgsByUserId: vi.fn().mockResolvedValue(orgs) };
    const controller = new UsersController(
      {} as any, {} as any, {} as any, orgService as any, {} as any,
      {} as any, {} as any, {} as any, {} as any, {} as any
    );
    const response = { cookie: vi.fn(), header: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() };
    return { controller, orgService, response };
  };

  it('sets the showorg cookie only for a non-disabled membership', async () => {
    const { controller, response } = make([{ id: 'org-1', users: [{ disabled: false }] }]);
    await controller.changeOrg({ id: 'org-1' }, response as any, { id: 'user-1' } as any);
    expect(response.cookie).toHaveBeenCalledWith('showorg', 'org-1', expect.any(Object));
    expect(response.status).toHaveBeenCalledWith(200);
  });

  it('rejects a foreign or disabled organization without setting the cookie', async () => {
    const foreign = make([{ id: 'org-2', users: [{ disabled: false }] }]);
    await expect(
      foreign.controller.changeOrg({ id: 'org-1' }, foreign.response as any, { id: 'user-1' } as any)
    ).rejects.toThrow();
    expect(foreign.response.cookie).not.toHaveBeenCalled();

    const disabled = make([{ id: 'org-1', users: [{ disabled: true }] }]);
    await expect(
      disabled.controller.changeOrg({ id: 'org-1' }, disabled.response as any, { id: 'user-1' } as any)
    ).rejects.toThrow();
    expect(disabled.response.cookie).not.toHaveBeenCalled();
  });

  it('DTO rejects non-string/empty/oversized ids', async () => {
    for (const id of [42, '', 'x'.repeat(101), undefined]) {
      const dto = Object.assign(new ChangeOrgDto(), { id });
      expect((await validate(dto)).length).toBeGreaterThan(0);
    }
    const ok = Object.assign(new ChangeOrgDto(), { id: 'org-1' });
    expect(await validate(ok)).toEqual([]);
  });
});
