import { inngest } from '@postmill-ai/nestjs-libraries/inngest/inngest.client';
import { pilotExecuteEvent } from '@postmill-ai/nestjs-libraries/inngest/inngest.types';
import { PilotActivity } from '@postmill-ai/nestjs-libraries/inngest/activities/pilot.activity';
import { InngestRunService } from '@postmill-ai/nestjs-libraries/inngest/inngest-run.service';
import { trackRun } from './track-run';
export const createPilotTick = (activity: PilotActivity, ledger: InngestRunService) => inngest.createFunction(
  { id: 'organicat-pilot-tick', triggers: [{ cron: 'TZ=UTC * * * * *' }], concurrency: 1 },
  async ({ step }) => trackRun(step, ledger, 'organicat-pilot-tick', async () => {
    const tasks = await step.run('list-due-pilot-tasks', () => activity.due());
    if (tasks.length) await step.sendEvent('dispatch-pilot-tasks', tasks.map(({ dispatchKey, ...data }) => ({ id: 'pilot:' + dispatchKey, name: 'pilot/execute' as const, data })));
  }),
);
export const createPilotExecute = (activity: PilotActivity) => inngest.createFunction(
  { id: 'organicat-pilot-execute', triggers: [pilotExecuteEvent], concurrency: { limit: 1, key: 'event.data.organizationId' } },
  async ({ event, step }) => step.run('execute-pilot-stage', () => activity.execute(event.data)),
);
export const createPilotLearning = (activity: PilotActivity, ledger: InngestRunService) => inngest.createFunction(
  { id: 'organicat-pilot-learning', triggers: [{ cron: 'TZ=UTC 20 * * * *' }], concurrency: 1 },
  async ({ step }) => trackRun(step, ledger, 'organicat-pilot-learning', async () => {
    const orgs = await step.run('list-pilot-learning-orgs', () => activity.learningOrgs());
    if (orgs.length) await step.sendEvent('dispatch-pilot-learning', orgs.map(organizationId => ({ id: 'pilot:LEARNING:' + organizationId + ':' + new Date().toISOString().slice(0, 13), name: 'pilot/execute' as const, data: { organizationId, kind: 'LEARNING' as const, id: organizationId } })));
  }),
);
