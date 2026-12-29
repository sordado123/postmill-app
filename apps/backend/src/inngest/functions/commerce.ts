import { inngest } from '@postmill-ai/nestjs-libraries/inngest/inngest.client';
import { CommerceActivity } from '@postmill-ai/nestjs-libraries/inngest/activities/commerce.activity';
import { InngestRunService } from '@postmill-ai/nestjs-libraries/inngest/inngest-run.service';
import { trackRun } from './track-run';

export const createCommerceSync = (activity: CommerceActivity, ledger: InngestRunService) => inngest.createFunction(
  { id: 'organicat-social-commerce', triggers: [{ cron: 'TZ=UTC */5 * * * *' }], concurrency: 1 },
  async ({ step }) => trackRun(step, ledger, 'organicat-social-commerce', async () => {
    let cursor: string | undefined;
    const seen = new Set<string>();
    do {
      const after = cursor;
      const batch = await step.run('rules-' + (after || 'first'), () => activity.due(after));
      for (const row of batch.brands) {
        const key = row.brandId + ':' + row.authorizedById;
        if (!row.authorizedById || seen.has(key)) continue;
        seen.add(key);
        await step.run('brand-' + key, async () => {
          try { return await activity.process(row.organizationId, row.brandId, row.authorizedById!); }
          catch { return { blocked: true }; }
        });
      }
      cursor = batch.next ?? undefined;
    } while (cursor);
  }),
);
