import { Injectable } from '@nestjs/common';
import { PilotRepository } from '../../database/prisma/pilot/pilot.repository';
import { PilotService } from '../../pilot/pilot.service';
import { PilotLearningService } from '../../pilot/pilot.learning';
// dispatchKey is the deterministic Inngest event id for this dispatch claim:
// re-listing the same due work inside the claim window cannot enqueue a
// second event, and the claim itself is recorded in the database.
export type PilotTask = { organizationId: string; kind: 'OPERATION' | 'RUN' | 'LEARNING'; id: string; dispatchKey: string };
@Injectable()
export class PilotActivity {
  constructor(private repo: PilotRepository, private pilot: PilotService, private learning: PilotLearningService) {}
  async due(): Promise<PilotTask[]> {
    const [operations, runs] = await Promise.all([this.repo.dueOperations(), this.repo.dueRuns()]);
    return [...operations.map(o => ({ organizationId: o.organizationId, kind: 'OPERATION' as const, id: o.id, dispatchKey: o.dispatchKey })), ...runs.map(r => ({ organizationId: r.organizationId, kind: 'RUN' as const, id: r.id, dispatchKey: r.dispatchKey }))];
  }
  async learningOrgs() { return this.repo.learningOrgs(); }
  execute(task: Omit<PilotTask, 'dispatchKey'>) { return task.kind === 'OPERATION' ? this.pilot.sweepOperation(task.organizationId, task.id) : task.kind === 'RUN' ? this.pilot.advance(task.organizationId, task.id) : this.learning.collect(task.organizationId); }
}
