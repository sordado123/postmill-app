import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@postmill-ai/nestjs-libraries/inngest/inngest.client', () => ({
  inngest: {
    send: vi.fn(),
    createFunction: vi.fn(),
  },
}));

import { inngest } from '@postmill-ai/nestjs-libraries/inngest/inngest.client';
import { createPaymentsExpiry } from './payments-expiry';
import { createMockStep, captureFunctionHandler } from '../test/step.mock';

describe('createPaymentsExpiry', () => {
  let paymentsService: {
    expireCanceledSubscriptions: ReturnType<typeof vi.fn>;
    expireGracePeriods: ReturnType<typeof vi.fn>;
  };
  let runRepo: any;
  let getHandler: () => any;

  beforeEach(() => {
    vi.clearAllMocks();
    paymentsService = {
      expireCanceledSubscriptions: vi
        .fn()
        .mockResolvedValue({ checked: 0, tornDown: 0, failed: 0, staleStripe: 0 }),
      expireGracePeriods: vi
        .fn()
        .mockResolvedValue({ checked: 0, canceled: 0, recovered: 0, skipped: 0, failed: 0 }),
    };
    runRepo = {
      recordStart: vi.fn().mockResolvedValue('2020-01-01T00:00:00.000Z'),
      recordComplete: vi.fn().mockResolvedValue(undefined),
      recordFailed: vi.fn().mockResolvedValue(undefined),
    };
    getHandler = captureFunctionHandler(vi.mocked(inngest.createFunction));
    createPaymentsExpiry(paymentsService as any, runRepo);
  });

  it('registers a daily UTC cron', () => {
    expect(inngest.createFunction).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'payments-expire-canceled',
        triggers: [{ cron: 'TZ=UTC 15 3 * * *' }],
      }),
      expect.any(Function)
    );
  });

  it('runs both the cancellation expiry and the grace-expiry sweep (audit H8)', async () => {
    const step = createMockStep();
    await getHandler()({ step });
    expect(step.run).toHaveBeenCalledWith('expire-canceled-subscriptions', expect.any(Function));
    expect(paymentsService.expireCanceledSubscriptions).toHaveBeenCalled();
    expect(step.run).toHaveBeenCalledWith('expire-grace-periods', expect.any(Function));
    expect(paymentsService.expireGracePeriods).toHaveBeenCalled();
    expect(runRepo.recordStart).toHaveBeenCalledWith('payments-expire-canceled');
    expect(runRepo.recordComplete).toHaveBeenCalled();
  });
});
