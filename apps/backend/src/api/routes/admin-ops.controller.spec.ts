import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { AdminOpsController } from './admin-ops.controller';

const admin = { id: 'op-1', isSuperAdmin: true } as any;
const member = { id: 'u-1', isSuperAdmin: false } as any;

describe('AdminOpsController', () => {
  it('está registrado no authenticatedController (middleware de auth aplica)', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'api.module.ts'), 'utf8');
    const block = source.match(/authenticatedController = \[([\s\S]*?)\];/);
    expect(block?.[1]).toContain('AdminOpsController');
  });

  it('operador comum recebe 403 em leitura e mutação', () => {
    const ops = { overview: vi.fn(), grantPlan: vi.fn(), evaluateAbuse: vi.fn() };
    const controller = new AdminOpsController(ops as any);
    expect(() => controller.overview(member)).toThrowError(expect.objectContaining({ status: 403 }));
    expect(() => controller.grant(member, 'org-1', { tier: 'PRO', reason: 'motivo válido aqui' } as any))
      .toThrowError(expect.objectContaining({ status: 403 }));
    expect(() => controller.evaluateAbuse(member, 'org-1')).toThrowError(expect.objectContaining({ status: 403 }));
    expect(ops.overview).not.toHaveBeenCalled();
    expect(ops.grantPlan).not.toHaveBeenCalled();
  });

  it('super-admin delega ao serviço', async () => {
    const ops = { overview: vi.fn().mockResolvedValue({ ok: true }) };
    const controller = new AdminOpsController(ops as any);
    await expect(controller.overview(admin)).resolves.toEqual({ ok: true });
    expect(ops.overview).toHaveBeenCalledWith(admin);
  });
});
