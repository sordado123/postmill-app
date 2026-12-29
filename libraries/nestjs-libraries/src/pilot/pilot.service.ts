import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { z } from 'zod';
import { defaultProductionRecipe, projectSchema } from '@postmill-ai/helpers/organicat/production';
import { PilotConfig, defaultPilotPolicy, pilotConfigSchema, pilotPolicySchema, pilotTariffCents, resolvePilotMode } from '@postmill-ai/helpers/organicat/pilot';
import { billingEnabled } from '@postmill-ai/helpers/billing/payments.env';
import { PilotRepository, PILOT_WAIT_EXPORT_MS } from '../database/prisma/pilot/pilot.repository';
import { ProductionService } from '../production/production.service';
import { PilotQualityService } from './pilot.quality';
import { BrandsService } from '../brands/brands.service';
import { RolesService } from '../database/prisma/roles/roles.service';
import { IntegrationService } from '../database/prisma/integrations/integration.service';
import { CampaignsService } from '../database/prisma/campaigns/campaigns.service';
import { PostsService } from '../database/prisma/posts/posts.service';
import { SubscriptionService } from '../database/prisma/subscriptions/subscription.service';
import { OrganizationService } from '../database/prisma/organizations/organization.service';
import { isOrgReadOnly } from '../database/prisma/subscriptions/subscription.liveness';
import { resolvePlanOptions } from '../database/prisma/subscriptions/effective.limits';
import { NotificationService } from '../database/prisma/notifications/notification.service';
import { isInngestEnabled } from '../inngest/inngest.client';
import { PilotArtifactService } from './pilot.artifact';
import { UsersService } from '../database/prisma/users/users.service';
dayjs.extend(utc); dayjs.extend(timezone);
export const pilotPostProof = (post: any) => createHash('sha256').update(JSON.stringify([post.content, post.image, post.settings, post.title, post.description, post.brandId, post.campaignId, post.integrationId, post.publishDate?.toISOString(), post.contentRevision])).digest('hex');
const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const json = (data: unknown) => JSON.parse(JSON.stringify(data));
// H2 (audit 2026-12-28): only errors that may hide a paid/sent side effect are
// UNCERTAIN. Deterministic failures (4xx, zod, expired/invalid tariff) and
// read-only WAIT_EXPORT verification are BLOCKED and resumable; SCHEDULE may
// have created posts, so it stays UNCERTAIN unless clearly deterministic.
// M1: "held by policy" (paused/MANUAL/disabled/read-only/plan) is not a
// failure: the operation stays enabled and queued runs stay QUEUED with a
// later nextAt instead of being disabled/BLOCKED by a routine pause.
export class PilotHeldError extends ConflictException {
  constructor(message: string) { super(message); this.name = 'PilotHeldError'; }
}
export function pilotErrorUncertain(error: any, stage: string): boolean {
  const status = error?.getStatus?.();
  if (status >= 400 && status < 500) return false;
  if (error?.name === 'ZodError' || Array.isArray(error?.issues)) return false;
  if (/tarifa/i.test(String(error?.message || ''))) return false;
  if (stage === 'WAIT_EXPORT') return false;
  return true;
}
@Injectable()
export class PilotService {
  constructor(private repo: PilotRepository, private production: ProductionService, private quality: PilotQualityService,
    private brands: BrandsService, private roles: RolesService, private integrations: IntegrationService, private campaigns: CampaignsService,
    private posts: PostsService, private subscriptions: SubscriptionService, private organizations: OrganizationService,
    private notifications: NotificationService, private artifacts: PilotArtifactService,
    @Optional() private users?: UsersService) {}
  // L1: a super-admin creator/actor has no org role permissions; production
  // already bypasses for them, pilot must not strand their operations.
  private async effectivePermissions(org: string, user: string) {
    if (this.users) {
      const record = await this.users.getUserById(user).catch(() => null);
      if ((record as any)?.isSuperAdmin) {
        return { permissions: ['brands', 'media', 'posts', 'channels', 'organization', 'analytics', 'campaigns']
          .map(resource => resource + ':manage') };
      }
    }
    return this.roles.getEffectivePermissions(org, user);
  }
  private parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (!result.success) throw new BadRequestException({ message: 'Confira os campos do piloto.', issues: result.error.issues.map(i => ({ path: i.path, message: i.message })) });
    return result.data;
  }
  async permission(org: string, user: string, resource: string, action: string) {
    const effective = await this.effectivePermissions(org, user);
    if (!effective?.permissions.some(p => p === resource + ':manage' || p === resource + ':' + action)) throw new ForbiddenException('O responsável não tem mais permissão para esta ação.');
  }
  private async operation(org: string, brand: string, id: string) {
    await this.brands.getBrandOwnedStrict(org, brand);
    const op = await this.repo.operation(org, id);
    if (!op || op.brandId !== brand) throw new NotFoundException('Operação não encontrada.');
    return op;
  }
  private keys(brand: string, config: PilotConfig) { return ['ORG', 'BRAND:' + brand, ...(config.campaignId ? ['CAMPAIGN:' + config.campaignId] : []), ...config.destinations.map(d => 'DESTINATION:' + d.integrationId)]; }
  async context(org: string, brand: string, config: PilotConfig) {
    const keys = this.keys(brand, config), policies = await this.repo.policiesByKeys(org, keys);
    const rows = policies.map(p => ({ key: p.scopeKey, revision: p.revision, data: this.parse(pilotPolicySchema, p.data) }));
    if (!rows.some(p => p.key === 'ORG')) rows.unshift({ key: 'ORG', revision: 0, data: defaultPilotPolicy });
    return { mode: resolvePilotMode([config.mode, ...rows.map(p => p.data.mode)]), paused: rows.some(p => p.data.paused), keys, fingerprint: hash(rows.sort((a, b) => a.key.localeCompare(b.key))), policies: rows };
  }
  private next(config: PilotConfig, after = new Date()) {
    let date = dayjs(after).tz(config.timezone).hour(config.hour).minute(config.minute).second(0).millisecond(0);
    if (date.valueOf() <= after.getTime()) date = date.add(1, 'day');
    return date.utc().toDate();
  }
  private async requireCampaign(org: string, brand: string, id: string) {
    const campaign = await this.campaigns.get(id, org);
    if (!campaign || (campaign.brandId && campaign.brandId !== brand)) {
      throw new NotFoundException('Campanha indisponível para esta marca.');
    }
  }
  private async gate(org: string, op: { brandId: string; createdById: string; data: unknown; enabled: boolean }, requireEnabled = true) {
    if (requireEnabled && !op.enabled) throw new PilotHeldError('Operação pausada.');
    const config = this.parse(pilotConfigSchema, op.data), context = await this.context(org, op.brandId, config);
    if (context.paused || context.mode === 'MANUAL') throw new PilotHeldError('A política mais restritiva mantém esta tarefa manual ou pausada.');
    await this.brands.getBrandStrict(org, op.brandId);
    const [subscription, organization] = await Promise.all([this.subscriptions.getSubscriptionByOrganizationId(org), this.organizations.getOrgById(org)]);
    if (!organization || organization.pausedAt || billingEnabled() && isOrgReadOnly(subscription)) throw new PilotHeldError('Organização pausada ou assinatura sem direito de operação.');
    const { options } = resolvePlanOptions(subscription, billingEnabled());
    // F7 plan gate (Profissional+, decision 2026-12-28): held, not failed —
    // a downgraded org's routines stay enabled/queued and resume on upgrade,
    // and no paid/publish stage runs meanwhile (queue/advance/assertCanSend
    // and enable all funnel through this gate).
    if (!options.pilot || !options.brand_kits || config.campaignId && !options.campaigns) throw new PilotHeldError('O plano atual não permite este escopo.');
    // M3: one effective-permissions read per gate, not one per resource.
    const effective = await this.effectivePermissions(org, op.createdById);
    const has = (resource: string, action: string) => !!effective?.permissions.some(p => p === resource + ':manage' || p === resource + ':' + action);
    for (const [resource, action] of [['brands', 'update'], ['media', 'read'], ['media', 'create'], ...(config.actions.calendar ? [['posts', 'create']] : []), ...(config.destinations.length ? [['channels', 'read']] : [])]) {
      if (!has(resource, action)) throw new ForbiddenException('O responsável não tem mais permissão para esta ação.');
    }
    if (config.campaignId) {
      if (!has('posts', 'update')) throw new ForbiddenException('O responsável não tem mais permissão para esta ação.');
      await this.requireCampaign(org, op.brandId, config.campaignId);
    }
    for (const destination of config.destinations) {
      const channel = await this.integrations.getIntegrationById(org, destination.integrationId);
      if (!channel || channel.disabled || channel.deletedAt) throw new BadRequestException('Destino indisponível.');
    }
    return { config, context };
  }
  async workspace(org: string, brand: string, user: string) {
    await this.brands.getBrandOwnedStrict(org, brand);
    // M3: one effective-permissions read for the whole workspace payload.
    const effective = await this.effectivePermissions(org, user);
    const has = (resource: string, action: string) => !!effective?.permissions.some(p => p === resource + ':manage' || p === resource + ':' + action);
    if (!has('media', 'read')) throw new ForbiddenException('O responsável não tem mais permissão para esta ação.');
    const canManage = has('organization', 'update');
    const canEdit = has('brands', 'update');
    const policies = await this.repo.policies(org), operations = await this.repo.workspace(org, brand);
    // M7: a corrupt/legacy config row is flagged with a safe placeholder
    // instead of failing the whole workspace parse.
    const parsed = operations.map(op => {
      const result = pilotConfigSchema.safeParse(op.data);
      return { op, config: result.success ? result.data : null };
    });
    const relevant = new Set(['BRAND:' + brand, ...parsed.flatMap(({ config }) => config ? this.keys(brand, config) : [])]);
    const channels = has('channels', 'read') ? (await this.integrations.getIntegrationsList(org)).filter(c => !c.deletedAt).map(c => ({ id: c.id, name: c.name, provider: c.providerIdentifier, disabled: c.disabled })) : [];
    // M6: spend receipts/notes/results and destination settings/tariff basis
    // are manager/editor data. A media reader sees runs and status only;
    // reconcile is offered only to org managers (the backend rule).
    const safeOperations = parsed.map(({ op, config }) => ({
      ...op,
      data: config
        ? (canManage || canEdit ? config : { ...config, destinations: config.destinations.map(d => ({ integrationId: d.integrationId, settings: {} })), ai: { ...config.ai, tariff: config.ai.tariff ? { ...config.ai.tariff, basis: '' } : null } })
        : { name: 'Operação com configuração inválida', mode: 'MANUAL', triggers: [], destinations: [], projectIds: [], assetIds: [] },
      ...(config ? {} : { invalid: true }),
      // The immutable run config duplicates destination settings and tariffs.
      // Lease tokens and the config snapshot belong to the worker only.
      runs: op.runs.map(({ config: _config, leaseToken: _lease, ...run }) => ({
        ...run, spends: canManage ? run.spends : [],
      })),
      events: op.events.map(event =>
        !canManage && event.code === 'SPEND_RECONCILED'
          ? { ...event, detail: {} }
          : event
      ),
    }));
    return { operations: safeOperations, channels, canManage, canEdit, policies: policies.filter(p => canManage || p.scopeKey !== 'ORG' && relevant.has(p.scopeKey)), organizationPolicy: canManage ? null : { ...defaultPilotPolicy, ...this.parse(pilotPolicySchema, policies.find(p => p.scopeKey === 'ORG')?.data || defaultPilotPolicy) }, spends: canManage ? await this.repo.spends(org) : [], engineEnabled: isInngestEnabled(), timezone: 'UTC budget windows' };
  }
  async policy(org: string, brand: string, scope: string, revision: number, value: unknown, user: string) {
    await this.brands.getBrandStrict(org, brand);
    const data = this.parse(pilotPolicySchema, value);
    if (scope === 'ORG') await this.permission(org, user, 'organization', 'update');
    else if (scope === 'BRAND:' + brand) await this.permission(org, user, 'brands', 'update');
    else if (scope.startsWith('CAMPAIGN:')) { await this.permission(org, user, 'posts', 'update'); await this.requireCampaign(org, brand, scope.slice(9)); }
    else if (scope.startsWith('DESTINATION:')) { await this.permission(org, user, 'channels', 'update'); if (!await this.integrations.getIntegrationById(org, scope.slice(12))) throw new NotFoundException(); }
    else throw new BadRequestException('Escopo inválido.');
    const row = await this.repo.policy(org, scope, revision, data);
    for (const op of await this.repo.workspace(org, brand)) await this.repo.event(op.id, 'POLICY_CHANGED', { scope, revision: row.revision, mode: data.mode, paused: data.paused }, undefined, user);
    return row;
  }
  async save(org: string, brand: string, input: unknown, user: string, id?: string, revision = 0) {
    await this.brands.getBrandStrict(org, brand); await this.permission(org, user, 'brands', 'update');
    const config = this.parse(pilotConfigSchema, input);
    for (const project of config.projectIds) await this.production.automationProject(org, brand, project);
    if (config.assetIds.length) await this.production.automationAssets(org, brand, config.assetIds);
    if (config.sourceMode !== 'POOL' && config.recipeId) await this.production.automationRecipe(org, brand, config.recipeId);
    if (config.campaignId) await this.requireCampaign(org, brand, config.campaignId);
    for (const destination of config.destinations) if (!await this.integrations.getIntegrationById(org, destination.integrationId)) throw new NotFoundException('Destino não encontrado.');
    if (id) { const op = await this.operation(org, brand, id); if (op.createdById !== user) throw new ForbiddenException('Somente o responsável pode alterar a concessão da operação. Crie uma cópia com sua própria responsabilidade.'); }
    const row = await this.repo.save(org, brand, user, json(config), this.next(config), id, revision);
    await this.repo.event(row.id, 'CONFIG_SAVED', { revision: row.revision, mode: config.mode, paidReview: config.ai.enabled, actions: config.actions }, undefined, user);
    return row;
  }
  private async todayBrief(org: string, brand: string, config: PilotConfig) {
    if (config.sourceMode !== 'APPROVED') return null;
    const date = dayjs().tz(config.timezone).format('YYYY-MM-DD');
    const slot = await this.production.approvedForPilot(org, brand, date, config.campaignId);
    if (slot) await this.production.pilotBrief(org, brand, slot.id, slot.revision, config.campaignId);
    return slot;
  }
  private async checkBrief(org: string, brand: string, config: PilotConfig, run: { briefId: string | null; briefRevision: number | null }) {
    if (config.sourceMode !== 'APPROVED') return null;
    if (!run.briefId || run.briefRevision == null) throw new ConflictException('Pauta não vinculada.');
    return this.production.pilotBrief(org, brand, run.briefId, run.briefRevision, config.campaignId);
  }
  async simulate(org: string, brand: string, id: string, user: string) {
    const op = await this.operation(org, brand, id), config = this.parse(pilotConfigSchema, op.data), context = await this.context(org, brand, config);
    const brief = await this.todayBrief(org, brand, config);
    const pieces = config.sourceMode !== 'POOL' ? [] : await Promise.all(config.projectIds.map(project => this.production.automationProject(org, brand, project)));
    const paid = config.ai.enabled || config.actions.writeScript;
    let estimate: number | null = 0; if (paid) { try { estimate = pilotTariffCents(config.ai.tariff!); } catch { estimate = null; } }
    const perRun = (config.sourceMode !== 'POOL' && config.actions.writeScript ? 1 : 0) + (config.ai.enabled ? 1 : 0);
    const simulation = { revision: op.revision, mode: context.mode, paused: context.paused, sourceMode: config.sourceMode, candidates: brief ? [brief] : pieces.filter(p => p.status !== 'PAUSED').slice(0, config.dailyLimit).map(p => ({ id: p.id, revision: p.revision, title: (p.data as any).title })), maxCalls: perRun * (config.sourceMode === 'APPROVED' ? 1 : config.sourceMode === 'STRATEGY' ? config.dailyLimit : Math.min(pieces.length, config.dailyLimit)), estimatedPerCallCents: estimate, currency: 'BRL', actions: config.actions, destinations: config.destinations.map(d => d.integrationId), quality: ['TECHNICAL', 'VISUAL', 'EDITORIAL', 'COMMERCIAL'], nextAt: this.next(config).toISOString(), noSpend: true, policyFingerprint: context.fingerprint, policies: context.policies,
      // M2: what the tariff reserve does NOT cover, stated up front instead
      // of presenting the AI estimate as the whole cost.
      excludedCosts: ['video-export credits (plan quota)', 'storage', 'production TTS (separate media budget, consent-gated)', 'input tokens beyond the declared per-call tariff'],
      maxOutputTokensPerCall: config.actions.writeScript ? 12000 : config.ai.enabled ? 2048 : 0 };
    const fingerprint = hash(simulation);
    await this.repo.setOperation(org, id, op.revision, { simulatedHash: fingerprint });
    await this.repo.event(id, 'SIMULATED', simulation, undefined, user);
    return { ...simulation, fingerprint };
  }
  async enable(org: string, brand: string, id: string, revision: number, fingerprint: string, enabled: boolean, user: string) {
    const op = await this.operation(org, brand, id);
    if (enabled) {
      if (op.createdById !== user) throw new ForbiddenException('Ative com o responsável que configurou a operação.');
      await this.gate(org, op, false);
      if (!isInngestEnabled()) throw new BadRequestException('Ative o executor Inngest antes de habilitar uma rotina.');
      // L1: compare against the fresh simulation only — requiring the
      // pre-simulation simulatedHash made activation depend on an earlier
      // simulate call having persisted the identical hash.
      const simulation = await this.simulate(org, brand, id, user);
      if (!fingerprint || simulation.fingerprint !== fingerprint) throw new ConflictException('A simulação mudou. Confira novamente antes de ativar.');
    }
    const result = await this.repo.setOperation(org, id, revision, { enabled, nextAt: this.next(this.parse(pilotConfigSchema, op.data)) });
    if (!result.count) throw new ConflictException('A operação mudou.');
    await this.repo.event(id, enabled ? 'ACTIVATED' : 'PAUSED', { revision, inFlightCallsAreNotCancelled: true, overdueRunsRequireManualRescheduling: true }, undefined, user);
    return { enabled };
  }
  async queue(org: string, brand: string, id: string, user: string, origin: 'MANUAL' | 'DAILY' | 'VISUAL', selected?: string[]) {
    const op = await this.operation(org, brand, id), { config } = await this.gate(org, op);
    if (!config.triggers.includes(origin)) throw new BadRequestException('Gatilho não autorizado nesta operação.');
    if (origin !== 'DAILY') await this.permission(org, user, 'brands', 'update');
    const scheduledAt = new Date(Date.now() + config.leadMinutes * 60000);
    // STRATEGY runs start as placeholders; the paid script call happens in
    // advance() only after an atomic spend reserve tied to the run (F7-02).
    // The placeholder id is day-scoped so re-queueing the same day dedupes
    // instead of authorizing a second paid generation.
    const brief = await this.todayBrief(org, brand, config);
    const planned = config.sourceMode === 'APPROVED'
      ? brief ? [{ id: 'strategy:' + id + ':brief:' + brief.id, revision: 0, briefId: brief.id, briefRevision: brief.revision }] : []
      : config.sourceMode === 'STRATEGY'
      ? Array.from({ length: config.dailyLimit }, (_, i) => ({ id: 'strategy:' + id + ':' + dayjs().tz(config.timezone).format('YYYY-MM-DD') + ':' + i, revision: 0 }))
      : await (async () => {
          const ids = selected?.length ? selected : config.projectIds;
          if (ids.some(p => !config.projectIds.includes(p))) throw new BadRequestException('Peça fora da concessão da operação.');
          const pieces = await Promise.all(ids.map(p => this.production.automationProject(org, brand, p)));
          return pieces.filter(p => p.status !== 'PAUSED').slice(0, config.dailyLimit).map(p => ({ id: p.id, revision: p.revision }));
        })();
    if (!planned.length && config.sourceMode === 'APPROVED') {
      await this.repo.event(id, 'NO_APPROVED_BRIEF', { campaignId: config.campaignId }, undefined, user);
      if (origin === 'DAILY') await this.repo.setOperation(org, id, op.revision, { nextAt: this.next(config) });
      return { count: 0, requested: 0, alreadyQueued: 0, notice: 'Nenhuma pauta aprovada para hoje nesta marca e campanha. Nenhum gasto.' };
    }
    const result = await this.repo.queue(org, id, op.revision, planned, scheduledAt, origin);
    // M4: count 0 is "already queued for this revision/day", never a silent
    // success — surface it in the event and the API result.
    const alreadyQueued = planned.length - result.count;
    await this.repo.event(id, 'QUEUED', { created: result.count, alreadyQueued, origin }, undefined, user);
    if (origin === 'DAILY') await this.repo.setOperation(org, id, op.revision, { nextAt: this.next(config) });
    return { ...result, requested: planned.length, alreadyQueued, ...(alreadyQueued ? { notice: 'Peças já enfileiradas para esta revisão/dia não foram duplicadas. Edite a peça ou retome a execução existente.' } : {}) };
  }
  private authorization(content: string, context: string, revision: number, at: Date) { return hash({ content, context, revision, scheduledAt: at.toISOString() }); }
  async pauseRun(org: string, brand: string, id: string, user: string) {
    const run = await this.repo.run(org, id);
    if (!run || run.operation.brandId !== brand) throw new NotFoundException();
    await this.permission(org, user, 'brands', 'update');
    const result = await this.repo.pauseRun(org, id);
    if (!result.count) throw new ConflictException('Concilie resultados incertos; execuções concluídas não podem ser pausadas.');
    await this.repo.event(run.operationId, 'RUN_PAUSED', { inFlightCallsAreNotCancelled: true }, id, user);
    return { paused: true };
  }
  async manualAdvance(org: string, brand: string, id: string, user: string) {
    const run = await this.repo.run(org, id);
    if (!run || run.operation.brandId !== brand) throw new NotFoundException();
    await this.permission(org, user, 'brands', 'update');
    await this.permission(org, user, 'media', 'create');
    return this.advance(org, id);
  }
  async advance(org: string, id: string) {
    const claimed = await this.repo.claim(org, id);
    if (!claimed.run) {
      if (claimed.exhausted || claimed.stale) {
        const row = await this.repo.run(org, id).catch(() => null);
        if (row) await this.notice(org, row.operationId, id, row.operation.createdById, 'Piloto aguardando conferência', claimed.stale ? 'Uma etapa perdeu a concessão e tem resultado incerto. Confira o histórico antes de retomar.' : 'Uma etapa atingiu o limite de tentativas e foi bloqueada. Retome seletivamente com horário futuro.', row.operation.brandId);
      }
      return { skipped: true, ...(claimed.exhausted ? { exhausted: true } : {}), ...(claimed.stale ? { stale: true } : {}) };
    }
    const run = claimed.run, leaseToken = run.leaseToken!;
    let stage = run.stage;
    // H2: heartbeat renews the lease during long stages so the tick does not
    // stale-mark a live worker UNCERTAIN.
    const heartbeat = setInterval(() => { void this.repo.renewLease(id, leaseToken).catch(() => undefined); }, 60000);
    heartbeat.unref?.();
    try {
      // H4: a render that outlives the wait deadline blocks visibly with a
      // notice instead of polling (or stranding) forever.
      if (stage === 'WAIT_EXPORT' && run.waitDeadline && run.waitDeadline <= new Date()) {
        await this.repo.saveClaimed(id, leaseToken, { status: 'BLOCKED', leaseUntil: null, leaseToken: null });
        await this.repo.event(run.operationId, 'BLOCKED', { stage, reason: 'A exportação não terminou dentro do prazo de espera. Confira o render no estúdio e retome com horário futuro.' }, id);
        await this.notice(org, run.operationId, id, run.operation.createdById, 'Piloto aguardando conferência', 'A exportação demorou além do prazo de espera e a etapa foi bloqueada. Confira o render antes de retomar.', run.operation.brandId);
        return { blocked: true, waitDeadline: true };
      }
      const { config, context } = await this.gate(org, run.operation);
      if (run.operationRevision !== run.operation.revision) throw new ConflictException('A configuração mudou; a execução exige nova seleção.');
      const brief = await this.checkBrief(org, run.operation.brandId, config, run);
      const pendingScript = !run.projectId && !!run.strategyKey;
      if (!pendingScript) {
        const project = await this.production.automationProject(org, run.operation.brandId, run.projectId);
        if (project.revision !== run.projectRevision || project.status === 'PAUSED') throw new ConflictException('A peça mudou ou foi pausada.');
      }
      if (run.scheduledAt <= new Date(Date.now() + 5 * 60000)) throw new ConflictException('Horário vencido ou próximo demais. Retome seletivamente com data futura.');
      const brand = run.operation.brandId, user = run.operation.createdById;
      await this.repo.assertClaimed(org, id, leaseToken);
      if (stage === 'PREPARE' && pendingScript) {
        if (config.sourceMode === 'POOL' || !config.actions.writeScript) throw new ConflictException('A fonte por receita não está mais autorizada.');
        const recipe = config.recipeId
          ? await this.production.automationRecipe(org, brand, config.recipeId)
          : { ...defaultProductionRecipe, name: 'Editorial do piloto', format: config.format, instructions: 'Linguagem clara, conteúdo original, uma ideia por cena. Use tipografia da marca.' };
        if (config.assetIds.length) await this.production.automationAssets(org, brand, config.assetIds);
        const input = projectSchema.parse({
          title: brief?.title || config.name, goal: brief?.goal || '', hook: brief?.hypothesis || '',
          caption: '', sources: brief?.provenance || '', recipe,
          scenes: [{ id: 'scene-1', narration: '', text: '', direction: '', sourceNote: '', durationMs: 5000, visualId: null, audioId: null, trimMs: 0, audioTrimMs: 0, timing: 'ESTIMATED' }],
        });
        await this.quality.requireProvider(org, config);
        const cents = pilotTariffCents(config.ai.tariff!);
        await this.gate(org, (await this.repo.operation(org, run.operationId))!);
        const spend = await this.repo.reserve(org, id, 'write:' + hash({ ai: config.ai, recipeId: config.recipeId }), context.keys, config.ai.tariff!, cents);
        let written = spend.result as any;
        if (!written) {
          try {
            written = await this.quality.write(org, brand, input, config, brief?.evidence);
            const completed = await this.repo.completeSpend(spend.id, json(written));
            if (!completed.count) { await this.repo.event(run.operationId, 'SPEND_TRANSITION_LOST', { spendId: spend.id, purpose: 'script' }, id).catch(() => undefined); throw new ConflictException('A reserva foi conciliada durante a chamada. Confira o histórico antes de repetir.'); }
          } catch (error) { const marked = await this.repo.spendStatus(spend.id, 'UNKNOWN').catch(() => ({ count: 0 })); if (!marked.count) await this.repo.event(run.operationId, 'SPEND_TRANSITION_LOST', { spendId: spend.id, purpose: 'script' }, id).catch(() => undefined); throw error; }
          await this.repo.event(run.operationId, 'CALL_COMPLETED_AWAITING_BILL', { spendId: spend.id, reservedCents: cents, purpose: 'script' }, id);
        }
        // createBatch is idempotent on this key, so a retry after an uncertain
        // outcome reuses the same piece instead of generating (and paying) again.
        const [piece] = await this.production.create(org, brand, user, 'pilot:' + id, [written], run.briefId ?? undefined, brief ? { revision: run.briefRevision!, campaignId: config.campaignId } : undefined);
        await this.repo.saveClaimed(id, leaseToken, { projectId: piece.id, projectRevision: piece.revision, stage: 'PREPARE', status: 'QUEUED', leaseUntil: null, leaseToken: null, nextAt: new Date() });
        await this.repo.event(run.operationId, 'SCRIPT_CREATED', { projectId: piece.id, revision: piece.revision }, id);
      } else if (stage === 'PREPARE') {
        const output = await this.production.build(org, brand, run.projectId, run.projectRevision, config.format, user);
        await this.repo.saveClaimed(id, leaseToken, { outputId: output.id, stage: 'QUALITY', status: 'QUEUED', leaseUntil: null, leaseToken: null, nextAt: new Date() });
      } else if (stage === 'QUALITY') {
        const report = await this.quality.inspect(org, brand, run.projectId, run.outputId!, config);
        const fingerprint = this.authorization(report.fingerprint, context.fingerprint, run.operationRevision, run.scheduledAt);
        const quality = { contentFingerprint: report.fingerprint, fingerprint, policyFingerprint: context.fingerprint, policies: context.policies, checks: report.checks, pageDigests: report.pageDigests };
        await this.repo.saveClaimed(id, leaseToken, { fingerprint, quality: json(quality) });
        if (!report.checks.some(c => c.status === 'BLOCK') && config.ai.enabled && report.canUseAi && report.checks.some(c => c.status === 'REVIEW')) {
          await this.quality.requireProvider(org, config);
          const cents = pilotTariffCents(config.ai.tariff!);
          await this.gate(org, (await this.repo.operation(org, run.operationId))!);
          const spend = await this.repo.reserve(org, id, 'quality:' + report.fingerprint + ':' + hash(config.ai), context.keys, config.ai.tariff!, cents);
          try { quality.checks = spend.result ? spend.result as any : await this.quality.aiReview(org, report, config); if (!spend.result) { const completed = await this.repo.completeSpend(spend.id, json(quality.checks)); if (!completed.count) { await this.repo.event(run.operationId, 'SPEND_TRANSITION_LOST', { spendId: spend.id, purpose: 'quality' }, id).catch(() => undefined); throw new ConflictException('A reserva foi conciliada durante a chamada. Confira o histórico antes de repetir.'); } } } catch (error) { const marked = await this.repo.spendStatus(spend.id, 'UNKNOWN').catch(() => ({ count: 0 })); if (!marked.count) await this.repo.event(run.operationId, 'SPEND_TRANSITION_LOST', { spendId: spend.id, purpose: 'quality' }, id).catch(() => undefined); throw error; }
          // The provider result is known, but BRL billing is not. Keep the reserve
          // until a provider receipt is reconciled, never infer zero from a response.
          await this.repo.event(run.operationId, 'CALL_COMPLETED_AWAITING_BILL', { spendId: spend.id, reservedCents: cents }, id);
        }
        const pass = quality.checks.every(c => c.status === 'PASS'), human = run.approvedFingerprint === fingerprint;
        await this.repo.saveClaimed(id, leaseToken, { quality: json(quality), stage: pass && (context.mode === 'AUTO' || human) ? 'EXPORT' : 'REVIEW', status: pass && (context.mode === 'AUTO' || human) ? 'QUEUED' : 'REVIEW', leaseUntil: null, leaseToken: null, nextAt: new Date() });
        if (!pass || context.mode !== 'AUTO') await this.notice(org, run.operationId, id, user, 'Revisão do piloto necessária', 'Abra a execução e confira os quatro controles antes de continuar.', brand);
      } else if (stage === 'EXPORT' || stage === 'WAIT_EXPORT' || stage === 'SCHEDULE') {
        const view = await this.production.automationView(org, brand, run.projectId, run.outputId!);
        const fingerprint = this.authorization(view.hash, context.fingerprint, run.operationRevision, run.scheduledAt), quality = run.quality as any;
        if (fingerprint !== run.fingerprint || !quality?.checks?.every((c: any) => c.status === 'PASS') || context.mode !== 'AUTO' && run.approvedFingerprint !== fingerprint) throw new ConflictException('A autorização ou a qualidade mudou. Refaça a revisão.');
        if (stage === 'EXPORT') {
          // M1: kill-switch flip mid-stage must stop export/handoff too,
          // not only scheduling (assertClaimed only checked enabled).
          await this.gate(org, (await this.repo.operation(org, run.operationId))!);
          await this.production.approve(org, brand, run.projectId, run.outputId!, user, view.hash);
          if (config.actions.export) { await this.repo.assertClaimed(org, id, leaseToken); await this.production.render(org, brand, run.projectId, run.outputId!, user, view.doc?.mode === 'video'); }
          else { await this.repo.saveClaimed(id, leaseToken, { stage: 'DONE', status: 'DONE', leaseUntil: null, leaseToken: null, waitDeadline: null }); return { done: true }; }
          await this.repo.saveClaimed(id, leaseToken, { stage: 'WAIT_EXPORT', status: 'WAIT_EXPORT', nextAt: new Date(Date.now() + 30000), leaseUntil: null, leaseToken: null, waitDeadline: new Date(Date.now() + PILOT_WAIT_EXPORT_MS) });
        } else {
          const exported = await this.production.automationArtifacts(org, brand, run.projectId, run.outputId!);
          if (!exported) { await this.repo.saveClaimed(id, leaseToken, { status: 'WAIT_EXPORT', nextAt: new Date(Date.now() + 60000), leaseUntil: null, leaseToken: null, ...(run.waitDeadline ? {} : { waitDeadline: new Date(Date.now() + PILOT_WAIT_EXPORT_MS) }) }); return { waiting: true }; }
          await this.artifacts.verify(org, exported.fileIds, config, quality.pageDigests, view.doc?.mode === 'video');
          if (!config.actions.calendar) { await this.repo.saveClaimed(id, leaseToken, { stage: 'DONE', status: 'DONE', leaseUntil: null, leaseToken: null, waitDeadline: null }); return { done: true }; }
          if (!config.actions.publish) {
            await this.gate(org, (await this.repo.operation(org, run.operationId))!);
            await this.repo.assertClaimed(org, id, leaseToken);
            await this.production.handoff(org, brand, run.projectId, run.outputId!, user);
          } else {
            stage = 'SCHEDULE';
            const postIds: string[] = []; const proofs: Record<string, string> = {};
            for (const destination of config.destinations) {
              await this.gate(org, (await this.repo.operation(org, run.operationId))!);
              await this.repo.assertClaimed(org, id, leaseToken);
              const channel = await this.integrations.getIntegrationById(org, destination.integrationId);
              const created = await this.posts.schedulePilotPost(org, brand, id, destination.integrationId, run.scheduledAt, exported.caption, exported.fileIds, { ...destination.settings, __type: channel!.providerIdentifier }, config.campaignId, user);
              postIds.push(...created);
              for (const postId of created) proofs[postId] = pilotPostProof(await this.posts.getPostById(postId, org));
              await this.repo.saveClaimed(id, leaseToken, { postIds, postProofs: proofs });
            }
          }
          await this.repo.saveClaimed(id, leaseToken, { stage: 'DONE', status: 'DONE', leaseUntil: null, leaseToken: null, waitDeadline: null });
        }
      } else throw new ConflictException('Etapa exige decisão humana.');
      await this.repo.event(run.operationId, 'STAGE_COMPLETED', { stage }, id);
      return { advanced: true, stage };
    } catch (error) {
      // M1: held by policy/disabled/plan — stay QUEUED for a later tick
      // (attempt refunded), never BLOCKED, so unpausing revives the run.
      if (error instanceof PilotHeldError) {
        let leaseLost = false;
        try { await this.repo.saveClaimed(id, leaseToken, { status: run.stage === 'WAIT_EXPORT' ? 'WAIT_EXPORT' : 'QUEUED', stage: run.stage, attempts: Math.max(0, run.attempts - 1), leaseUntil: null, leaseToken: null, nextAt: new Date(Date.now() + 15 * 60000) }); }
        catch { leaseLost = true; }
        await this.repo.event(run.operationId, 'HELD', { stage, leaseLost, reason: error.message }, id).catch(() => undefined);
        return { held: true, ...(leaseLost ? { leaseLost: true } : {}) };
      }
      const uncertain = pilotErrorUncertain(error, stage);
      let leaseLost = false;
      try { await this.repo.saveClaimed(id, leaseToken, { status: uncertain ? 'UNCERTAIN' : 'BLOCKED', leaseUntil: null, leaseToken: null }); }
      catch { leaseLost = true; }
      await this.repo.event(run.operationId, uncertain ? 'OUTCOME_UNCERTAIN' : 'BLOCKED', { stage, leaseLost, reason: 'Revise permissões, contexto, verba, qualidade e operações em trânsito. Nenhum reenvio automático foi autorizado.' }, id).catch(() => undefined);
      await this.notice(org, run.operationId, id, run.operation.createdById, 'Piloto aguardando conferência', 'Uma etapa foi bloqueada ou tem resultado incerto. Confira o histórico antes de retomar.', run.operation.brandId);
      return { blocked: true, uncertain, ...(leaseLost ? { leaseLost: true } : {}) };
    } finally { clearInterval(heartbeat); }
  }
  async attest(org: string, brand: string, runId: string, fingerprint: string, note: string, user: string) {
    const run = await this.repo.run(org, runId);
    if (!run || run.operation.brandId !== brand) throw new NotFoundException();
    await this.permission(org, user, 'brands', 'update'); await this.permission(org, user, 'media', 'read');
    if (!['REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(run.status) || !run.outputId) throw new ConflictException('Aguarde a etapa atual.');
    const { context } = await this.gate(org, run.operation), view = await this.production.automationView(org, brand, run.projectId, run.outputId);
    const expected = this.authorization(view.hash, context.fingerprint, run.operationRevision, run.scheduledAt), quality = run.quality as any;
    if (fingerprint !== expected || run.fingerprint !== expected || !quality?.checks || quality.checks.some((c: any) => c.status === 'BLOCK')) throw new ConflictException('A revisão mudou ou há bloqueio crítico. Corrija no estúdio.');
    const unknown = (await this.repo.spends(org)).some(s => s.runId === runId && s.status === 'UNKNOWN');
    if (unknown) throw new ConflictException('Concilie primeiro a chamada com resultado incerto.');
    const checks = quality.checks.map((c: any) => ({ ...c, status: 'PASS', reviewer: user }));
    await this.repo.decide(runId, run.updatedAt, { approvedFingerprint: expected, approvedById: user, quality: json({ ...quality, checks }), stage: 'EXPORT', status: 'QUEUED', leaseUntil: null, leaseToken: null, waitDeadline: null, dispatchUntil: null, nextAt: new Date() });
    await this.repo.event(run.operationId, 'HUMAN_APPROVED', { fingerprint, note, domains: ['TECHNICAL', 'VISUAL', 'EDITORIAL', 'COMMERCIAL'] }, runId, user);
    return { approved: true };
  }
  async resume(org: string, brand: string, id: string, at: string, user: string) {
    const run = await this.repo.run(org, id);
    if (!run || run.operation.brandId !== brand) throw new NotFoundException();
    const { config } = await this.gate(org, run.operation); await this.permission(org, user, 'brands', 'update');
    const date = new Date(at); if (date < new Date(Date.now() + 15 * 60000) || date > new Date(Date.now() + 31 * 86400000) || (run.postIds as string[]).length) throw new BadRequestException('Escolha horário futuro entre 15 minutos e 31 dias. Envios já criados exigem conferência no calendário.');
    // H2: an UNCERTAIN run may only resume once every paid call is accounted
    // for; an UNKNOWN or result-less SENT spend must be reconciled first, so
    // resuming can never re-send (or double-pay) an unrecorded call.
    if (run.status === 'UNCERTAIN') {
      const open = (await this.repo.runSpends(id)).filter(spend => spend.status === 'UNKNOWN' || spend.status === 'SENT' && !spend.result);
      if (open.length) throw new ConflictException('Concilie primeiro as chamadas com resultado incerto desta execução.');
    }
    const selected = config.sourceMode === 'POOL'
      ? config.projectIds.includes(run.projectId)
      : !!run.strategyKey && (run.config as unknown as PilotConfig).sourceMode === config.sourceMode && (run.config as unknown as PilotConfig).recipeId === config.recipeId;
    if (!selected) throw new ConflictException('A peça ou receita saiu da seleção atual da operação.');
    await this.repo.resume(org, id, date, run.outputId ? 'QUALITY' : 'PREPARE', run.operation.revision);
    await this.repo.event(run.operationId, 'RESUMED_SELECTIVELY', { scheduledAt: date.toISOString() }, id, user);
    return { resumed: true };
  }
  async abandonRun(org: string, brand: string, id: string, note: string, user: string) {
    const run = await this.repo.run(org, id);
    if (!run || run.operation.brandId !== brand) throw new NotFoundException();
    await this.permission(org, user, 'brands', 'update');
    const result = await this.repo.abandonRun(org, id);
    if (!result.count) throw new ConflictException('Somente execuções não concluídas e sem concessão ativa podem ser abandonadas. Recarregue.');
    await this.repo.event(run.operationId, 'RUN_ABANDONED', { note, fromStatus: run.status, stage: run.stage, spendsKeepCountingUntilReconciled: true }, id, user);
    return { abandoned: true };
  }
  async reconcile(org: string, brand: string, id: string, cents: number, receipt: string, note: string, user: string, notCharged: boolean) {
    await this.brands.getBrandStrict(org, brand); await this.permission(org, user, 'organization', 'update');
    if (notCharged && cents !== 0) throw new BadRequestException('Ausência de cobrança exige valor zero.');
    return this.repo.reconcile(org, id, cents, receipt, note, user, notCharged);
  }
  async assertCanSend(org: string, postId: string) {
    const post = await this.posts.getPostById(postId, org);
    if (!post?.productionKey?.startsWith('pilot:')) return;
    const id = post.productionKey.split(':')[1], run = await this.repo.run(org, id);
    if (!run || !run.outputId || run.status !== 'DONE' && run.status !== 'RUNNING') throw new ConflictException('Piloto bloqueou este envio.');
    const { config, context } = await this.gate(org, run.operation);
    await this.checkBrief(org, run.operation.brandId, config, run);
    const view = await this.production.automationView(org, run.operation.brandId, run.projectId, run.outputId);
    const expected = this.authorization(view.hash, context.fingerprint, run.operationRevision, run.scheduledAt);
    if ((run.postProofs as any)?.[postId] !== pilotPostProof(post) || post.brandId !== run.operation.brandId || post.campaignId !== config.campaignId || run.operationRevision !== run.operation.revision || expected !== run.fingerprint || context.mode !== 'AUTO' && run.approvedFingerprint !== expected || !(run.quality as any)?.checks?.every((c: any) => c.status === 'PASS') || !config.actions.publish || !config.destinations.some(d => d.integrationId === post.integrationId) || post.contentRevision !== 0 || !post.publishDate || Math.abs(post.publishDate.getTime() - run.scheduledAt.getTime()) > 1000 || Date.now() > run.scheduledAt.getTime() + 15 * 60000) throw new ConflictException('Política, revisão, destino ou horário mudaram. Revise no calendário.');
  }
  private async notice(org: string, operation: string, run: string, user: string, title: string, message: string, brand?: string) {
    await this.notifications.notify({ orgId: org, category: 'agent', title, message, link: brand ? '/brands/' + brand + '/pilot' : '/brands', targetUserIds: [user], inAppTargetUserId: user, channels: { inApp: true, email: false, push: false }, metadata: { operationId: operation, runId: run } }).catch(() => undefined);
  }
  async sweepOperation(org: string, id: string) {
    const op = await this.repo.operation(org, id); if (!op) return;
    try { const config = this.parse(pilotConfigSchema, op.data); if (config.triggers.includes('DAILY')) await this.queue(org, op.brandId, id, op.createdById, 'DAILY'); else await this.repo.setOperation(org, id, op.revision, { nextAt: this.next(config) }); }
    catch (error) {
      // M1: held (policy paused/MANUAL/plan) or transient failures keep the
      // routine enabled and retry at the next slot; only a hard 4xx config
      // failure (destination/campaign/permission gone) disables it.
      const status = (error as any)?.getStatus?.();
      const hard = !(error instanceof PilotHeldError) && status >= 400 && status < 500;
      let nextAt: Date | undefined;
      try { nextAt = this.next(this.parse(pilotConfigSchema, op.data)); } catch { /* config itself invalid: hard below */ }
      if (hard || !nextAt) {
        await this.repo.setOperation(org, id, op.revision, { enabled: false });
        await this.repo.event(id, 'ROUTINE_DISABLED', { reason: 'Acesso, destino ou contexto inválido. Corrija e reative a rotina.' });
      } else {
        await this.repo.setOperation(org, id, op.revision, { nextAt });
        await this.repo.event(id, 'ROUTINE_HELD', { reason: 'Política, acesso, destino ou contexto pendente. A rotina segue ativa para o próximo horário.' });
      }
    }
  }
}
