import { inngest } from '@postmill-ai/nestjs-libraries/inngest/inngest.client';
import { PaymentsService } from '@postmill-ai/nestjs-libraries/payments/payments.service';
import { InngestRunService } from '@postmill-ai/nestjs-libraries/inngest/inngest-run.service';
import { trackRun } from './track-run';

export const createPaymentsReminders = (
  paymentsService: PaymentsService,
  runRepo: InngestRunService
) =>
  inngest.createFunction(
    { id: 'payments-renewal-reminders', triggers: [{ cron: 'TZ=UTC 45 3 * * *' }] },
    async ({ step }) =>
      trackRun(step, runRepo, 'payments-renewal-reminders', async () => {
        const upcoming = await step.run('send-upcoming-payment-reminders', () =>
          paymentsService.sendUpcomingReminders()
        );
        // Organicat F1-07: last notice before the 5-day grace ends.
        const grace = await step.run('send-grace-ending-reminders', () =>
          paymentsService.sendGraceEndingReminders()
        );
        return { upcoming, grace };
      })
  );
