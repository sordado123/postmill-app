import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { pilotConfigSchema } from '@postmill-ai/helpers/organicat/pilot';
import { PilotRepository } from '../database/prisma/pilot/pilot.repository';
import { AnalyticsService } from '../analytics/analytics.service';
import { PostsService } from '../database/prisma/posts/posts.service';
import { PilotService } from './pilot.service';
@Injectable()
export class PilotLearningService {
  constructor(private repo: PilotRepository, private analytics: AnalyticsService, private pilot: PilotService, private posts: PostsService) {}
  async collect(orgId: string) {
    const runs = await this.repo.learningRuns(orgId);
    const measurementCache = new Map<string, Promise<any[]>>();
    for (const run of runs) {
      // M3: runs with no posts can never record learning, and runs with both
      // windows recorded are done — skip instead of re-saving hourly.
      const existing = (run.learning || {}) as Record<string, any>;
      if (!(run.postIds as string[]).length || existing['48'] && existing['168']) continue;
      const org = run.operation.organizationId, config = pilotConfigSchema.safeParse(run.config);
      if (!config.success) continue;
      try { await this.pilot.permission(org, run.operation.createdById, 'analytics', 'read'); } catch { continue; }
      const peers = runs.filter(p => p.operation.organizationId === org && p.operation.brandId === run.operation.brandId && (p.config as any)?.format === config.data.format);
      const peerIds = [...new Set(peers.flatMap(p => p.postIds as string[]))].sort();
      const cacheKey = org + ':' + config.data.learning.metric + ':' + peerIds.join(',');
      if (!measurementCache.has(cacheKey)) measurementCache.set(cacheKey, this.analytics.pilotMeasurements(org, peerIds, config.data.learning.metric));
      const rows = await measurementCache.get(cacheKey)!;
      const published = await this.posts.getPostsByIds(run.postIds as string[], org);
      const learning = { ...(run.learning as object) } as Record<string, any>;
      for (const hours of [48, 168]) {
        const key = String(hours); if (learning[key]) continue;
        const own = rows.filter(r => (run.postIds as string[]).includes(r.postId) && r.post.publishDate && Date.now() - r.post.publishDate.getTime() >= hours * 3600000);
        // No snapshot is not a zero. A delayed first collection is explicitly missing.
        if (!published.some(post => post?.state === 'PUBLISHED' && post.publishDate && Date.now() - post.publishDate.getTime() >= hours * 3600000)) continue;
        const results = own.map(row => {
          const tolerance = Math.max(2, hours * .05), atAge = (r: typeof row) => !!r.post.publishDate && Math.abs((r.createdAt.getTime() - r.post.publishDate.getTime()) / 3600000 - hours) <= tolerance;
          const cohort = rows.filter(r => r.post.integrationId === row.post.integrationId && r.post.brandId === row.post.brandId && atAge(r) && Number.isFinite(r.value) && r.value >= 0);
          const unique = new Map<string, typeof row>(); for (const sample of cohort) if (!unique.has(sample.postId)) unique.set(sample.postId, sample);
          const measured = unique.get(row.postId), baseline = [...unique.values()].filter(r => r.postId !== row.postId).map(r => r.value).sort((a, b) => a - b);
          const median = baseline.length ? baseline.length % 2 ? baseline[(baseline.length - 1) / 2] : (baseline[baseline.length / 2 - 1] + baseline[baseline.length / 2]) / 2 : null;
          return { postId: row.postId, value: measured?.value ?? null, measuredAt: measured?.createdAt.toISOString() || null, sampleSize: baseline.length, median, ratio: measured && baseline.length >= 3 && median! > 0 ? measured.value / median! : null };
        });
        const unique = [...new Map(results.map(r => [r.postId, r])).values()];
        learning[key] = { metric: config.data.learning.metric, hours, status: unique.some(r => r.ratio !== null) ? 'COMPARABLE' : 'INSUFFICIENT', results: unique, hypothesis: config.data.learning.hypothesis, proposedHour: config.data.learning.proposedHour, originalHour: config.data.hour, causalClaim: false, applied: false, reverted: false, collectedAt: new Date().toISOString() };
        await this.repo.event(run.operationId, 'LEARNING_RECORDED', { hours, status: learning[key].status, metric: learning[key].metric, noAutomaticStrategyChange: true }, run.id);
      }
      // Only write when a window was actually recorded, conditional on the
      // version read (a concurrent apply() wins, collect retries next hour).
      if (JSON.stringify(learning) !== JSON.stringify(run.learning || {})) {
        await this.repo.saveLearning(run.id, run.updatedAt, learning as any);
      }
    }
  }
  async apply(org: string, brand: string, id: string, hours: string, revert: boolean, user: string) {
    const run = await this.repo.run(org, id);
    if (!run || run.operation.brandId !== brand || !['48', '168'].includes(hours)) throw new BadRequestException('Experimento indisponível.');
    await this.pilot.permission(org, user, 'analytics', 'read');
    const learning = { ...(run.learning as object) } as Record<string, any>, trial = learning[hours], config = pilotConfigSchema.parse(run.operation.data);
    if (!trial || trial.status !== 'COMPARABLE' || !trial.hypothesis || trial.proposedHour === null || trial.proposedHour === trial.originalHour) throw new ConflictException('Sem amostra comparável ou hipótese de uma variável.');
    if (revert ? !trial.applied || trial.reverted : trial.applied || trial.reverted) throw new ConflictException('Experimento já alterado.');
    if (revert && config.hour !== trial.proposedHour) throw new ConflictException('O horário mudou depois deste teste; confira a configuração atual.');
    config.hour = revert ? trial.originalHour : trial.proposedHour;
    await this.pilot.permission(org, user, 'brands', 'update');
    learning[hours] = { ...trial, applied: true, reverted: revert, changedBy: user, changedAt: new Date().toISOString() };
    return this.repo.experiment(org, run.operationId, run.operation.revision, id, id + ':' + hours, JSON.parse(JSON.stringify(config)), learning, user, revert);
  }
}
