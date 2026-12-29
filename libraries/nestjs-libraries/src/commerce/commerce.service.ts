import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { z } from 'zod';
import {
  assignVariant,
  automationRuleSchema,
  buildTrackedUrl,
  canContact,
  canTransitionStage,
  classifyIntent,
  consolidatedMetricsFromAggregates,
  consentStatuses,
  crmStages,
  dedupeSales,
  defaultPersonalization,
  evaluateAutomation,
  experimentResults,
  experimentSchema,
  parseSalesCsv,
  parseSalesJson,
  parseStoredSalesPage,
  parseUtm,
  personalizationSchema,
  salesPageSchema,
  slugify,
  type AutomationContext,
  type ConsentStatus,
  type CrmStage,
} from '@postmill-ai/helpers/organicat/commerce';
import { CommerceRepository } from '../database/prisma/commerce/commerce.repository';
import { NotificationService } from '../database/prisma/notifications/notification.service';
import {
  LEAD_OPT_IN_TOKEN_TTL_HOURS,
  leadOptInSendDecision,
} from '@postmill-ai/helpers/organicat/privacy-observability';
import { BrandsService } from '../brands/brands.service';
import { RolesService } from '../database/prisma/roles/roles.service';
import {
  fetchLogoDataUri,
  PdfBusyError,
  PdfTimeoutError,
  ReportPdfRenderer,
} from './report-pdf';

const json = (data: unknown) => JSON.parse(JSON.stringify(data));
const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );
const brl = (cents: number | null) =>
  cents === null
    ? 'sem dados'
    : (cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });

const contactSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    email: z.string().trim().email().max(200).optional().or(z.literal('')),
    phone: z.string().trim().max(40).optional().or(z.literal('')),
    handle: z.string().trim().max(80).optional().or(z.literal('')),
    origin: z.string().trim().min(1).max(80).default('MANUAL'),
    consentStatus: z.enum(consentStatuses).default('UNKNOWN'),
    ownerId: z.string().trim().max(100).nullable().default(null),
    stage: z.enum(crmStages).default('NOVO'),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  })
  .strict();
// Explicit update schema: .partial() would keep creation defaults and
// silently overwrite origin/consent/stage on a stage-only update.
const contactUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    email: z.string().trim().email().max(200).optional().or(z.literal('')),
    phone: z.string().trim().max(40).optional().or(z.literal('')),
    handle: z.string().trim().max(80).optional().or(z.literal('')),
    origin: z.string().trim().min(1).max(80).optional(),
    consentStatus: z.enum(consentStatuses).optional(),
    ownerId: z.string().trim().max(100).nullable().optional(),
    stage: z.enum(crmStages).optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  })
  .strict();
const interactionSchema = z
  .object({
    source: z.string().trim().min(1).max(80),
    externalId: z.string().trim().max(200).optional().or(z.literal('')),
    author: z.string().trim().max(160).optional().or(z.literal('')),
    content: z.string().trim().min(1).max(4000),
    permitted: z.boolean().default(false),
    contactId: z.string().trim().max(100).nullable().default(null),
    campaignId: z.string().trim().max(100).nullable().default(null),
    occurredAt: z.string().datetime().optional(),
  })
  .strict();
const pageInputSchema = z
  .object({
    slug: z.string().trim().max(80).optional().or(z.literal('')),
    data: salesPageSchema,
  })
  .strict();
const experimentInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    pageId: z.string().trim().max(100).nullable().default(null),
    data: experimentSchema,
  })
  .strict();
const ruleInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    priority: z.number().int().min(1).max(1000).default(100),
    enabled: z.boolean().default(false),
    data: automationRuleSchema,
  })
  .strict();

@Injectable()
export class CommerceService {
  // Shared Chromium pool + semaphore + short cache for report PDFs
  // (see report-pdf.ts). One renderer per process, closed on shutdown.
  private readonly pdfRenderer = new ReportPdfRenderer();

  private readonly logger = new Logger(CommerceService.name);

  constructor(
    private repo: CommerceRepository,
    private brands: BrandsService,
    private roles: RolesService,
    // Single email chokepoint (agents/notifications.md). Optional so unit
    // specs and email-less deployments still construct; without it the
    // double opt-in link simply is not sent (lead stays non-contactable).
    @Optional() private notifications?: NotificationService,
  ) {}

  async onModuleDestroy() {
    await this.pdfRenderer.close();
  }

  private parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (!result.success)
      throw new BadRequestException({
        message: 'Confira os campos.',
        issues: result.error.issues.map((i) => ({
          path: i.path,
          message: i.message,
        })),
      });
    return result.data;
  }
  /** Stored-JSON parse that degrades instead of 500-ing (audit L7): one
   * corrupt experiment/rule/personalization row must not take down the
   * whole workspace/portal/public page. Returns null on corrupt data. */
  private tryParse<T>(schema: z.ZodType<T>, value: unknown): T | null {
    const result = schema.safeParse(value);
    return result.success ? result.data : null;
  }
  private storedPersonalization(
    row: { data: unknown } | null,
    fallbackName: string,
  ) {
    return (
      (row && this.tryParse(personalizationSchema, row.data)) ||
      defaultPersonalization(fallbackName)
    );
  }
  private async permission(
    org: string,
    user: string,
    resource: string,
    action: string,
  ) {
    const effective = await this.roles.getEffectivePermissions(org, user);
    if (
      !effective?.permissions.some(
        (p) => p === resource + ':manage' || p === resource + ':' + action,
      )
    )
      throw new ForbiddenException('Sem permissão para esta ação.');
  }
  private async brand(org: string, brand: string, user: string, write = false) {
    const row = write
      ? await this.brands.getBrandStrict(org, brand)
      : await this.brands.getBrandOwnedStrict(org, brand);
    await this.permission(org, user, 'brands', write ? 'update' : 'read');
    return row;
  }
  /** Hashed visitor id for experiment dedupe; raw key is never stored. */
  private visitorHash(visitorKey?: string) {
    return visitorKey
      ? createHash('sha256').update(visitorKey).digest('hex')
      : null;
  }
  private isUniqueViolation(e: unknown) {
    return (e as { code?: string })?.code === 'P2002';
  }
  /** ownerId must be a member of this org (audit M6: no dangling/cross-tenant). */
  private async assertOwner(org: string, ownerId?: string | null) {
    if (!ownerId) return;
    const effective = await this.roles.getEffectivePermissions(org, ownerId);
    if (!effective)
      throw new BadRequestException(
        'Responsável não é membro desta organização.',
      );
  }
  /** Consent evidence trail kept in contact.data (audit M9): source +
   * timestamp + previous status; revocation never erases the history. */
  private consentHistory(current: any, status: string, source: string) {
    const data =
      current?.data && typeof current.data === 'object'
        ? { ...current.data }
        : {};
    const history = Array.isArray(data.consentHistory)
      ? data.consentHistory
      : [];
    data.consentHistory = [
      ...history.slice(-19),
      {
        status,
        previous: current?.consentStatus ?? null,
        source,
        at: new Date().toISOString(),
      },
    ];
    return data;
  }
  private identityKey(input: {
    email?: string;
    phone?: string;
    handle?: string;
  }) {
    if (input.email) return 'email:' + input.email.toLowerCase();
    if (input.phone) return 'phone:' + input.phone.replace(/\D/g, '');
    if (input.handle)
      return 'handle:' + input.handle.toLowerCase().replace(/^@/, '');
    return null;
  }

  async workspace(org: string, brand: string, user: string) {
    const brandRow = await this.brand(org, brand, user);
    const [
      contacts,
      interactions,
      pages,
      experiments,
      sales,
      rules,
      portalLinks,
      personalization,
      totals,
    ] = await Promise.all([
      this.repo.contacts(org, brand),
      this.repo.interactions(org, brand),
      this.repo.pages(org, brand),
      this.repo.experiments(org, brand),
      this.repo.sales(org, brand),
      this.repo.rules(org, brand),
      this.repo.portalLinks(org, brand),
      this.repo.personalization(org, brand),
      this.repo.listTotals(org, brand),
    ]);
    const eventCounts = await this.repo.experimentEventCounts(
      org,
      experiments.map((e) => e.id),
    );
    const panel = await this.panel(org, brand, user, true);
    // autoReplyAllowed is a snapshot from classification time (audit L5):
    // consent revoked since then must turn it off in the UI, not keep
    // showing "Resposta automática permitida".
    const consents = await this.repo.contactConsents(
      org,
      brand,
      interactions.map((i: any) => i.contactId).filter(Boolean),
    );
    const liveInteractions = interactions.map((item: any) => ({
      ...item,
      data: {
        ...(item.data && typeof item.data === 'object' ? item.data : {}),
        autoReplyAllowed: !!(
          item.data?.autoReplyAllowed &&
          item.contactId &&
          consents.get(item.contactId) === 'GRANTED'
        ),
      },
    }));
    return {
      brand: { id: brandRow.id, name: brandRow.name },
      contacts: contacts.map(({ optInTokenHash: _hash, socialReplyIdentity, ...item }) => ({
        ...item, socialLinked: !!socialReplyIdentity,
      })),
      interactions: liveInteractions,
      rules,
      portalLinks,
      // Bulk payload minimization (M9): sale rows carry buyer e-mail in
      // `data`; the workspace list never renders it, so it never leaves.
      sales: sales.map(({ data: _data, ...sale }: any) => sale),
      // Lists are capped samples; totals + flags say when they are partial
      // instead of presenting them as complete (commerce H4). Panel metrics
      // themselves come from exact SQL aggregates.
      totals,
      truncated: {
        contacts: totals.contacts > contacts.length,
        interactions: totals.interactions > interactions.length,
        pages: totals.pages > pages.length,
        experiments: totals.experiments > experiments.length,
        sales: totals.sales > sales.length,
        rules: totals.rules > rules.length,
        portalLinks: totals.portalLinks > portalLinks.length,
      },
      pages: pages.map((p) => ({
        ...p,
        publicPath: '/share/p/' + p.id + '/' + p.slug,
      })),
      experiments: experiments.map((e) => {
        const parsed = this.tryParse(experimentSchema, e.data);
        return {
          ...e,
          // Corrupt stored experiment degrades to no results (audit L7).
          results: parsed
            ? experimentResults(
                parsed.variants,
                eventCounts.filter((ev) => ev.experimentId === e.id),
              )
            : null,
        };
      }),
      personalization: {
        revision: personalization?.revision ?? 0,
        data: this.storedPersonalization(personalization, brandRow.name ?? ''),
      },
      panel,
      aiRefinement: 'explicit-byok',
    };
  }

  async panel(org: string, brand: string, user: string, brandChecked = false) {
    if (!brandChecked) await this.brand(org, brand, user);
    // Exact SQL aggregates, never metrics over the capped workspace lists
    // presented as totals (commerce H4). Brand-scoped costs only: org-wide
    // pilot spend must never be shown as this brand's cost/net (H2).
    const [aggregates, costsCents] = await Promise.all([
      this.repo.panelAggregates(org, brand),
      this.repo.settledCostsCents(org, brand),
    ]);
    return consolidatedMetricsFromAggregates({ ...aggregates, costsCents });
  }

  /** Agency multi-client overview: every brand of the org, segregated rows. */
  async agencyOverview(org: string, user: string) {
    await this.permission(org, user, 'brands', 'read');
    const brands = await this.brands.getBrands(org);
    // One batched aggregate set for every brand (audit M8): 4 groupBy
    // queries total instead of 4 sequential queries per brand.
    const counts = await this.repo.agencyCounts(
      org,
      brands.slice(0, 100).map((b) => b.id),
    );
    const clients = [];
    for (const brand of brands.slice(0, 100)) {
      const { contactCount, sales, openInteractions } = counts.get(brand.id)!;
      const metrics = consolidatedMetricsFromAggregates({
        contactsByStage: {},
        consented: 0,
        interactionsByIntent: {},
        salesByStatus: sales.salesByStatus,
        buyers: sales.buyers,
        costsCents: null,
        pageEventsByKind: null,
        experiments: { total: 0, running: 0 },
      });
      clients.push({
        brandId: brand.id,
        name: brand.name,
        contactCount,
        openInteractions,
        revenueCents: metrics.revenueCents,
        buyers: metrics.buyers,
        repeatRate: metrics.repeatRate,
        truncated: metrics.truncated,
      });
    }
    // Brand list itself is capped: flag it instead of silently dropping
    // clients beyond the first 100 (commerce H4).
    return {
      clients,
      totalBrands: brands.length,
      truncatedBrands: brands.length > clients.length,
    };
  }

  private async automationRules(org: string, brand: string) {
    // A corrupt stored rule is skipped, never 500s every automation
    // trigger for the brand (audit L7).
    return (await this.repo.rules(org, brand)).flatMap((r) => {
      const data = this.tryParse(automationRuleSchema, r.data);
      return data
        ? [{ id: r.id, priority: r.priority, enabled: r.enabled, data }]
        : [];
    });
  }

  /**
   * `preloaded` lets batch callers (sales import) load rules once and pass
   * the already-fetched contact row instead of re-querying both per row
   * (audit M8). The contact snapshot is mutated in place as actions apply,
   * so a repeated contact in the same batch sees earlier tag/stage changes
   * exactly as the old reload-per-row behaviour did. All contact patches of
   * one evaluation merge into a single updateMany (same final state, same
   * transition checks against the evolving stage).
   */
  private async applyAutomation(
    org: string,
    brand: string,
    ctx: AutomationContext,
    contactId: string | null,
    preloaded?: {
      rules: Awaited<ReturnType<CommerceService['automationRules']>>;
      contact?: {
        id: string;
        stage: string;
        tags: string[];
        ownerId?: string | null;
        data?: unknown;
      } | null;
    },
  ) {
    const rules = preloaded?.rules ?? (await this.automationRules(org, brand));
    const applied = evaluateAutomation(rules, ctx);
    if (contactId) {
      const contact =
        preloaded && 'contact' in preloaded
          ? preloaded.contact
          : await this.repo.contact(org, brand, contactId);
      if (contact) {
        const patch: {
          ownerId?: string;
          stage?: string;
          tags?: string[];
          data?: unknown;
        } = {};
        const contactData = () => {
          const base =
            contact.data && typeof contact.data === 'object'
              ? { ...(contact.data as Record<string, unknown>) }
              : {};
          patch.data = base;
          contact.data = base;
          return base;
        };
        for (const { action } of applied) {
          if (action.type === 'ASSIGN_OWNER' && action.ownerId) {
            // Never assign to a non-member (M6); skip silently in automation.
            if (await this.roles.getEffectivePermissions(org, action.ownerId)) {
              patch.ownerId = action.ownerId;
              contact.ownerId = action.ownerId;
            }
          } else if (
            action.type === 'SET_STAGE' &&
            action.stage &&
            canTransitionStage(contact.stage as CrmStage, action.stage)
          ) {
            patch.stage = action.stage;
            contact.stage = action.stage;
          } else if (
            action.type === 'ADD_TAG' &&
            action.tag &&
            !contact.tags.includes(action.tag)
          ) {
            contact.tags = [...contact.tags, action.tag];
            patch.tags = contact.tags;
          } else if (action.type === 'FLAG_HUMAN') {
            // Implemented (audit M6): flag + timestamp on the contact, shown
            // in the workspace; no external message is ever sent.
            const data = contactData();
            data.humanFlag = {
              at: new Date().toISOString(),
              trigger: ctx.trigger,
              intent: ctx.intent ?? null,
            };
          } else if (action.type === 'ADD_NOTE' && action.note) {
            const data = contactData();
            const notes = Array.isArray(data.automationNotes)
              ? data.automationNotes
              : [];
            data.automationNotes = [
              ...notes.slice(-19),
              {
                note: action.note,
                at: new Date().toISOString(),
                trigger: ctx.trigger,
              },
            ];
          }
        }
        if (Object.keys(patch).length)
          await this.repo.patchContact(org, brand, contactId, json(patch));
      }
    }
    return applied;
  }

  async createContact(
    org: string,
    brand: string,
    user: string,
    input: unknown,
  ) {
    await this.brand(org, brand, user, true);
    const data = this.parse(contactSchema, input);
    await this.assertOwner(org, data.ownerId);
    const identityKey = this.identityKey(data);
    if (identityKey) {
      const existing = await this.repo.contactByIdentity(
        org,
        brand,
        identityKey,
      );
      if (existing) return { contact: existing, duplicate: true };
    }
    let contact;
    try {
      contact = await this.repo.createContact({
        organizationId: org,
        brandId: brand,
        identityKey,
        name: data.name,
        email: data.email || null,
        phone: data.phone || null,
        handle: data.handle || null,
        origin: data.origin,
        consentStatus: data.consentStatus,
        consentAt: data.consentStatus === 'GRANTED' ? new Date() : null,
        ownerId: data.ownerId || user,
        stage: data.stage,
        tags: data.tags,
        data: json(
          this.consentHistory(null, data.consentStatus, 'staff-create'),
        ),
      });
    } catch (e) {
      // Race on the identity unique index (audit M7): duplicate, not 500.
      if (this.isUniqueViolation(e) && identityKey) {
        const existing = await this.repo.contactByIdentity(
          org,
          brand,
          identityKey,
        );
        if (existing) return { contact: existing, duplicate: true };
      }
      throw e;
    }
    // Attribute earlier unattributed sales of this e-mail (audit M4).
    if (data.email)
      await this.repo
        .backfillSaleContact(org, brand, contact.id, data.email.toLowerCase())
        .catch(() => undefined);
    const applied = await this.applyAutomation(
      org,
      brand,
      {
        trigger: 'CONTACT_CREATED',
        stage: data.stage,
        consent: data.consentStatus,
      },
      contact.id,
    );
    return { contact, duplicate: false, automation: applied };
  }

  async updateContact(
    org: string,
    brand: string,
    user: string,
    id: string,
    input: unknown,
    revision: number,
  ) {
    await this.brand(org, brand, user, true);
    const current = await this.repo.contact(org, brand, id);
    if (!current) throw new NotFoundException('Contato não encontrado.');
    const data = this.parse(contactUpdateSchema, input);
    if (
      data.stage &&
      !canTransitionStage(current.stage as CrmStage, data.stage)
    )
      throw new BadRequestException(
        'Transição de etapa não permitida: ' +
          current.stage +
          ' → ' +
          data.stage +
          '.',
      );
    await this.assertOwner(org, data.ownerId);
    const consentChanged =
      data.consentStatus && data.consentStatus !== current.consentStatus;
    // Identity maintenance (audit M7): recompute identityKey from the merged
    // contact so dedupe/attribution follow e-mail/phone/handle changes.
    const merged = {
      email:
        data.email === undefined
          ? (current.email ?? undefined)
          : data.email || undefined,
      phone:
        data.phone === undefined
          ? (current.phone ?? undefined)
          : data.phone || undefined,
      handle:
        data.handle === undefined
          ? (current.handle ?? undefined)
          : data.handle || undefined,
    };
    const identityKey = this.identityKey(merged) ??
      (current.origin === 'SOCIAL_KEYWORD' ? current.identityKey : null);
    if (identityKey && identityKey !== current.identityKey) {
      const clash = await this.repo.contactByIdentity(org, brand, identityKey);
      if (clash && clash.id !== id)
        throw new ConflictException(
          'Já existe um contato com este e-mail/telefone/handle nesta marca.',
        );
    }
    let updated;
    try {
      updated = await this.repo.updateContact(
        org,
        brand,
        id,
        revision,
        json({
          ...data,
          email: data.email === '' ? null : data.email,
          phone: data.phone === '' ? null : data.phone,
          handle: data.handle === '' ? null : data.handle,
          identityKey,
          ...(consentChanged || merged.email !== (current.email ?? undefined)
            ? { socialReplyIdentity: null, socialReplyAuthorizedAt: null, optInConfirmedAt: null, optInTokenHash: null, optInTokenExpiresAt: null }
            : {}),
          ...(consentChanged
            ? {
                // Keep last-granted timestamp + full history (M9); revocation is
                // recorded, not erased.
                consentAt:
                  data.consentStatus === 'GRANTED'
                    ? new Date()
                    : current.consentAt,
                data: this.consentHistory(
                  current,
                  data.consentStatus!,
                  'staff-update',
                ),
              }
            : {}),
        }),
      );
    } catch (e) {
      if (this.isUniqueViolation(e))
        throw new ConflictException(
          'Já existe um contato com este e-mail/telefone/handle nesta marca.',
        );
      throw e;
    }
    if (merged.email)
      await this.repo
        .backfillSaleContact(org, brand, id, merged.email.toLowerCase())
        .catch(() => undefined);
    return updated;
  }

  /** LGPD erasure/export for one contact (audit M9). */
  async deleteContact(org: string, brand: string, user: string, id: string) {
    await this.brand(org, brand, user, true);
    const result = await this.repo.deleteContact(org, brand, id);
    if (!result.count) throw new NotFoundException('Contato não encontrado.');
    return { deleted: true };
  }
  async exportContact(org: string, brand: string, user: string, id: string) {
    await this.brand(org, brand, user);
    const exported = await this.repo.exportContact(org, brand, id);
    if (!exported) throw new NotFoundException('Contato não encontrado.');
    return { exportedAt: new Date().toISOString(), ...exported };
  }

  async addInteraction(
    org: string,
    brand: string,
    user: string,
    input: unknown,
  ) {
    await this.brand(org, brand, user, true);
    const data = this.parse(interactionSchema, input);
    if (data.source.toLowerCase().startsWith('social:')) throw new BadRequestException('Origem reservada para sincronização.');
    let consent: ConsentStatus = 'UNKNOWN';
    let stage: CrmStage | undefined;
    if (data.contactId) {
      const contact = await this.repo.contact(org, brand, data.contactId);
      if (!contact) throw new NotFoundException('Contato não encontrado.');
      consent = contact.consentStatus as ConsentStatus;
      stage = contact.stage as CrmStage;
    }
    if (
      data.campaignId &&
      !(await this.repo.campaignBelongsToBrand(org, brand, data.campaignId))
    )
      throw new BadRequestException('Campanha não pertence a esta marca.');
    const classified = classifyIntent(data.content, {
      permitted: data.permitted,
      consent,
    });
    const { row, duplicate } = await this.repo.createInteraction({
      organizationId: org,
      brandId: brand,
      contactId: data.contactId,
      source: data.source,
      externalId: data.externalId || null,
      author: data.author || null,
      content: data.content,
      intent: classified.intent,
      confidence: classified.confidence,
      route: classified.route,
      status: classified.route === 'IGNORE' ? 'IGNORED' : 'OPEN',
      permitted: data.permitted,
      campaignId: data.campaignId,
      data: json({
        matched: classified.matched,
        autoReplyAllowed: classified.autoReplyAllowed,
        consent,
      }),
      occurredAt: data.occurredAt ? new Date(data.occurredAt) : new Date(),
    });
    if (duplicate) return { duplicate: true, classified };
    const applied = await this.applyAutomation(
      org,
      brand,
      {
        trigger: 'INTERACTION',
        intent: classified.intent,
        stage,
        consent,
        content: data.content,
      },
      data.contactId,
    );
    return {
      interaction: row,
      duplicate: false,
      classified,
      automation: applied,
    };
  }

  /** Unify already-synced social comments of this brand's campaigns. */
  async syncSocial(org: string, brand: string, user: string) {
    await this.brand(org, brand, user, true);
    await this.permission(org, user, 'comments', 'read');
    const comments = await this.repo.brandSocialComments(org, brand);
    // One createMany (skipDuplicates on the interaction unique key) instead
    // of up to 200 sequential inserts (audit M8); counts are identical.
    const rows = comments.map((comment) => {
      // Consent is UNKNOWN: never hardcode permitted (audit M9).
      const classified = classifyIntent(comment.content, {
        permitted: false,
        consent: 'UNKNOWN',
      });
      return {
        organizationId: org,
        brandId: brand,
        contactId: null,
        source: 'social:' + comment.integrationId,
        externalId: comment.platformCommentId,
        author: comment.authorUsername || comment.authorName,
        content: comment.content,
        intent: classified.intent,
        confidence: classified.confidence,
        route: classified.route,
        status: classified.route === 'IGNORE' ? 'IGNORED' : 'OPEN',
        permitted: false,
        campaignId: comment.post.campaignId,
        data: json({
          matched: classified.matched,
          autoReplyAllowed: false,
          consent: 'UNKNOWN',
          socialCommentId: comment.id,
        }),
        occurredAt: comment.platformCreatedAt,
      };
    });
    const created = rows.length
      ? (await this.repo.createInteractions(rows)).count
      : 0;
    return {
      scanned: comments.length,
      created,
      duplicates: comments.length - created,
      note: 'Somente comentários de campanhas desta marca; sem campanha, não importa (segregação).',
    };
  }

  async interactionStatus(
    org: string,
    brand: string,
    user: string,
    id: string,
    status: string,
  ) {
    await this.brand(org, brand, user, true);
    const result = await this.repo.updateInteraction(org, brand, id, {
      status,
    });
    if (!result.count) throw new NotFoundException('Interação não encontrada.');
    return { status };
  }

  async savePage(
    org: string,
    brand: string,
    user: string,
    input: unknown,
    id?: string,
    revision = 0,
  ) {
    await this.brand(org, brand, user, true);
    const parsed = this.parse(pageInputSchema, input);
    const slug = slugify(parsed.slug || parsed.data.title);
    // Slug uniqueness is per brand (audit L3): two agency clients may reuse
    // the same slug; the public path carries the page id. The clash error
    // stays generic and does not confirm where the slug exists.
    const clash = await this.repo.pageBySlug(org, brand, slug);
    if (clash && clash.id !== id)
      throw new BadRequestException(
        'Slug indisponível para esta marca. Escolha outro.',
      );
    if (!id) {
      try {
        const page = await this.repo.createPage({
          organizationId: org,
          brandId: brand,
          slug,
          title: parsed.data.title,
          data: json(parsed.data),
        });
        return { ...page, publicPath: '/share/p/' + page.id + '/' + page.slug };
      } catch (e) {
        if (this.isUniqueViolation(e))
          throw new ConflictException(
            'Slug indisponível para esta marca. Escolha outro.',
          );
        throw e;
      }
    }
    const page = await this.repo.updatePage(org, brand, id, revision, {
      slug,
      title: parsed.data.title,
      data: json(parsed.data),
    });
    return { ...page, publicPath: '/share/p/' + page!.id + '/' + page!.slug };
  }
  async pageStatus(
    org: string,
    brand: string,
    user: string,
    id: string,
    status: string,
    revision: number,
  ) {
    await this.brand(org, brand, user, true);
    const page = await this.repo.page(org, brand, id);
    if (!page) throw new NotFoundException('Página não encontrada.');
    // State machine (audit M5): ARCHIVED must return to DRAFT before publish.
    const allowed: Record<string, string[]> = {
      DRAFT: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      PUBLISHED: ['PUBLISHED', 'DRAFT', 'ARCHIVED'],
      ARCHIVED: ['ARCHIVED', 'DRAFT'],
    };
    if (!allowed[page.status]?.includes(status))
      throw new BadRequestException(
        'Transição de página não permitida: ' +
          page.status +
          ' → ' +
          status +
          '.',
      );
    return this.repo.updatePage(org, brand, id, revision, { status });
  }
  /** Tracked URL + QR payload for a page (rendering is frontend qrcode lib). */
  async pageLink(org: string, brand: string, user: string, id: string) {
    await this.brand(org, brand, user);
    const page = await this.repo.page(org, brand, id);
    if (!page) throw new NotFoundException('Página não encontrada.');
    const data = parseStoredSalesPage(page.data);
    // Origin comes from deployment config, never the caller (audit L2): a
    // caller-supplied origin baked into the tracked/QR URL is a phishing QR.
    let originUrl: URL;
    try {
      originUrl = new URL(
        process.env.FRONTEND_URL || 'https://organicat.local',
      );
    } catch {
      throw new BadRequestException('FRONTEND_URL inválida na configuração.');
    }
    if (!['http:', 'https:'].includes(originUrl.protocol))
      throw new BadRequestException('FRONTEND_URL deve ser http(s).');
    const url = buildTrackedUrl(
      originUrl.origin + '/share/p/' + page.id + '/' + page.slug,
      data.utm,
    );
    return { url, qrPayload: url, utm: data.utm };
  }

  async saveExperiment(
    org: string,
    brand: string,
    user: string,
    input: unknown,
    id?: string,
    revision = 0,
  ) {
    await this.brand(org, brand, user, true);
    const parsed = this.parse(experimentInputSchema, input);
    if (parsed.pageId && !(await this.repo.page(org, brand, parsed.pageId)))
      throw new NotFoundException('Página não encontrada.');
    if (!id)
      return this.repo.createExperiment({
        organizationId: org,
        brandId: brand,
        pageId: parsed.pageId,
        name: parsed.name,
        data: json(parsed.data),
      });
    const current = await this.repo.experiment(org, brand, id);
    if (!current) throw new NotFoundException('Experimento não encontrado.');
    if (current.status === 'RUNNING') {
      // Freeze variant keys while running (audit M5): renaming/adding a
      // variant orphans already-recorded events. Pause/finish first.
      const before = (
        this.tryParse(experimentSchema, current.data)?.variants ?? []
      )
        .map((v) => v.key)
        .sort()
        .join(',');
      const after = parsed.data.variants
        .map((v) => v.key)
        .sort()
        .join(',');
      if (before !== after || parsed.pageId !== current.pageId)
        throw new BadRequestException(
          'Experimento em execução: pause ou encerre antes de trocar variantes/página.',
        );
    }
    return this.repo.updateExperiment(org, brand, id, revision, {
      name: parsed.name,
      pageId: parsed.pageId,
      data: json(parsed.data),
    });
  }
  async experimentStatus(
    org: string,
    brand: string,
    user: string,
    id: string,
    status: string,
    revision: number,
  ) {
    await this.brand(org, brand, user, true);
    const current = await this.repo.experiment(org, brand, id);
    if (!current) throw new NotFoundException('Experimento não encontrado.');
    const allowed: Record<string, string[]> = {
      DRAFT: ['DRAFT', 'RUNNING'],
      RUNNING: ['RUNNING', 'PAUSED', 'DONE'],
      PAUSED: ['PAUSED', 'RUNNING', 'DONE'],
      DONE: ['DONE'],
    };
    if (!allowed[current.status]?.includes(status))
      throw new BadRequestException(
        'Transição de experimento não permitida: ' +
          current.status +
          ' → ' +
          status +
          '.',
      );
    if (status === 'RUNNING' && current.status !== 'RUNNING') {
      // One running experiment per page (audit M5): the rest would starve.
      const other = await this.repo.otherRunningExperiment(
        org,
        brand,
        current.pageId,
        id,
      );
      if (other)
        throw new ConflictException(
          'Já existe um experimento em execução nesta página: ' +
            other.name +
            '. Pause ou encerre ele antes.',
        );
    }
    return this.repo.updateExperiment(org, brand, id, revision, { status });
  }

  async importSales(
    org: string,
    brand: string,
    user: string,
    body: {
      source: string;
      format: 'csv' | 'json';
      csv?: string;
      rows?: unknown[];
    },
  ) {
    await this.brand(org, brand, user, true);
    // A symbol-only source slugifies to the 'pagina' fallback and silently
    // merges distinct imports (audit L7): reject it instead.
    if (
      !/[a-z0-9]/i.test(
        body.source.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
      )
    )
      throw new BadRequestException(
        'Informe uma origem de importação válida (letras ou números).',
      );
    const source = slugify(body.source);
    const parsed =
      body.format === 'csv'
        ? parseSalesCsv(body.csv ?? '')
        : parseSalesJson(body.rows ?? []);
    // Within-batch dedupe only; already-known ids are UPSERTED (audit M3):
    // re-importing PAID -> REFUNDED under the same externalId must apply,
    // not be deduped away. Scope stays per brand+source (commerce H5).
    const { fresh: batch, duplicates: batchDuplicates } = dedupeSales(
      parsed.sales,
      new Set(),
    );
    const existing = await this.repo.existingSales(
      org,
      brand,
      source,
      batch.map((sale) => sale.externalId),
    );
    const contacts = await this.repo.contactsByIdentity(
      org,
      brand,
      batch.filter((sale) => sale.email).map((sale) => 'email:' + sale.email),
    );
    const contactIdOf = (sale: (typeof batch)[number]) =>
      sale.email ? (contacts.get('email:' + sale.email)?.id ?? null) : null;
    const fresh = batch.filter((sale) => !existing.has(sale.externalId));
    const rows = fresh.map((sale) => {
      const contactId = contactIdOf(sale);
      return {
        organizationId: org,
        brandId: brand,
        source,
        externalId: sale.externalId,
        contactId,
        status: sale.status,
        amountCents: sale.amountCents,
        utm: json(sale.utm),
        data: json({
          email: sale.email ?? null,
          attributed: !!contactId,
          import: 'manual-' + body.format,
        }),
        occurredAt: new Date(sale.occurredAt),
      };
    });
    const created = rows.length ? (await this.repo.createSales(rows)).count : 0;
    // Apply status/amount/attribution changes to known sales; unchanged
    // re-imports count as duplicates. Updates are the exception path
    // (refunds), chunked to bound concurrency.
    let updated = 0;
    let duplicates = batchDuplicates;
    const changed = batch.filter((sale) => {
      const row = existing.get(sale.externalId);
      if (!row) return false;
      const contactId = contactIdOf(sale) ?? row.contactId;
      if (
        row.status === sale.status &&
        row.amountCents === sale.amountCents &&
        row.contactId === contactId
      ) {
        duplicates++;
        return false;
      }
      return true;
    });
    for (let i = 0; i < changed.length; i += 20) {
      const results = await Promise.all(
        changed.slice(i, i + 20).map((sale) => {
          const row = existing.get(sale.externalId)!;
          const contactId = contactIdOf(sale) ?? row.contactId;
          return this.repo.updateSale(
            org,
            brand,
            row.id,
            json({
              status: sale.status,
              amountCents: sale.amountCents,
              contactId,
              occurredAt: new Date(sale.occurredAt),
              utm: sale.utm,
              data: {
                email: sale.email ?? null,
                attributed: !!contactId,
                import: 'manual-' + body.format,
                updatedAt: new Date().toISOString(),
              },
            }),
          );
        }),
      );
      updated += results.reduce((sum, r) => sum + r.count, 0);
    }
    const automation = [];
    if (rows.length) {
      // Automation only for newly created sales, never re-applied to
      // duplicates/updates (audit M8). Rules loaded once per import.
      const rules = await this.automationRules(org, brand);
      const contactById = new Map(
        [...contacts.values()].filter(Boolean).map((c) => [c!.id, c!]),
      );
      for (const row of rows.slice(0, 100)) {
        automation.push(
          ...(await this.applyAutomation(
            org,
            brand,
            { trigger: 'SALE', amountCents: row.amountCents },
            row.contactId,
            {
              rules,
              contact: row.contactId
                ? (contactById.get(row.contactId) ?? null)
                : null,
            },
          )),
        );
      }
    }
    return {
      source,
      received: parsed.sales.length,
      invalid: parsed.invalid,
      truncated: parsed.truncated,
      duplicates,
      created,
      updated,
      unattributed: rows.filter((r) => !r.contactId).length,
      automation,
      note: 'Importação manual local; nenhum conector externo foi chamado.',
    };
  }

  async saveRule(
    org: string,
    brand: string,
    user: string,
    input: unknown,
    id?: string,
    revision = 0,
  ) {
    await this.brand(org, brand, user, true);
    const parsed = this.parse(ruleInputSchema, input);
    const outbound = parsed.data.action.type === 'REPLY_COMMENT';
    const social = outbound || parsed.data.action.type === 'CREATE_LEAD';
    if (social && parsed.enabled) {
      await this.permission(org, user, 'comments', 'read');
      if (outbound) await this.permission(org, user, 'comments', 'create');
    }
    const authorizedById = social && parsed.enabled ? user : null;
    if (parsed.data.action.type === 'ASSIGN_OWNER')
      await this.assertOwner(org, parsed.data.action.ownerId);
    if (!id)
      return this.repo.createRule({
        organizationId: org,
        brandId: brand,
        authorizedById,
        name: parsed.name,
        priority: parsed.priority,
        enabled: parsed.enabled,
        data: json(parsed.data),
      });
    return this.repo.updateRule(org, brand, id, revision, {
      authorizedById,
      name: parsed.name,
      priority: parsed.priority,
      enabled: parsed.enabled,
      data: json(parsed.data),
    });
  }

  async savePersonalization(
    org: string,
    brand: string,
    user: string,
    input: unknown,
    revision: number,
  ) {
    await this.brand(org, brand, user, true);
    const data = this.parse(personalizationSchema, input);
    const row = await this.repo.savePersonalization(
      org,
      brand,
      revision,
      json(data),
    );
    return { revision: row.revision, data };
  }

  async createPortalLink(
    org: string,
    brand: string,
    user: string,
    label: string,
    expiresInDays: number,
  ) {
    await this.brand(org, brand, user, true);
    label = (label ?? '').trim();
    if (!label)
      throw new BadRequestException('Informe um rótulo para o link do portal.');
    // Cap active capability links per brand (audit L1): unbounded live
    // tokens are unbounded leak surface; revoke/expire to create more.
    if ((await this.repo.activePortalLinkCount(org, brand)) >= 20)
      throw new BadRequestException(
        'Limite de 20 links ativos do portal por marca. Revogue um link antes de criar outro.',
      );
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const row = await this.repo.createPortalLink({
      organizationId: org,
      brandId: brand,
      tokenHash,
      label,
      createdById: user,
      expiresAt: new Date(Date.now() + expiresInDays * 86400000),
      data: {},
    });
    // Token is shown once; only its hash is stored (same pattern as shares).
    return {
      id: row.id,
      label,
      expiresAt: row.expiresAt,
      portalPath: '/share/portal/' + token,
    };
  }
  async revokePortalLink(org: string, brand: string, user: string, id: string) {
    await this.brand(org, brand, user, true);
    const result = await this.repo.revokePortalLink(org, brand, id);
    if (!result.count)
      throw new NotFoundException('Link não encontrado ou já revogado.');
    return { revoked: true };
  }
  async portalView(token: string) {
    // Validate shape before hashing/lookup (audit L1): tokens are 32 random
    // bytes, base64url (43 chars); anything else is not a portal token.
    if (!/^[A-Za-z0-9_-]{43}$/.test(token ?? ''))
      throw new NotFoundException('Portal indisponível.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const link = await this.repo.portalLinkByHash(tokenHash);
    if (!link || link.revokedAt || link.expiresAt <= new Date())
      throw new NotFoundException('Portal indisponível.');
    const brand = await this.brands.getBrand(link.organizationId, link.brandId);
    if (!brand) throw new NotFoundException('Portal indisponível.');
    // Audit trail for a leaked link (audit L1); failure never blocks access.
    await this.repo.touchPortalLink(link.id).catch(() => undefined);
    const [pages, personalization, fullPanel, totals] = await Promise.all([
      this.repo.pages(link.organizationId, link.brandId),
      this.repo.personalization(link.organizationId, link.brandId),
      this.panel(link.organizationId, link.brandId, link.createdById).catch(
        () => null,
      ),
      this.repo.listTotals(link.organizationId, link.brandId),
    ]);
    // Portal DTO: only what the client portal renders. Internal costs/net,
    // funnel, intents and cohorts stay in the authenticated workspace —
    // a portal link must never carry them (commerce H2).
    const panel = fullPanel
      ? {
          revenueCents: fullPanel.revenueCents,
          contacts: fullPanel.contacts,
          pageViews: fullPanel.pageViews,
          formSubmits: fullPanel.formSubmits,
          truncated: fullPanel.truncated,
        }
      : null;
    return {
      brand: { id: brand.id, name: brand.name },
      personalization: this.storedPersonalization(
        personalization,
        brand.name ?? '',
      ),
      pages: pages
        .filter((p) => p.status === 'PUBLISHED')
        .map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          publicPath: '/share/p/' + p.id + '/' + p.slug,
        })),
      // Page list is capped; say so instead of silently dropping pages (H4).
      truncatedPages: totals.pages > pages.length,
      panel,
      expiresAt: link.expiresAt,
    };
  }

  async publicPage(
    pageId: string,
    visitorKey?: string,
    trackingConsent = false,
    slug?: string,
  ) {
    const page = await this.repo.publishedPageById(pageId);
    // The slug segment is part of the canonical URL (audit L3): a wrong
    // slug does not serve the page under an arbitrary name.
    if (!page || (slug !== undefined && slug !== page.slug))
      throw new NotFoundException('Página indisponível.');
    const data = parseStoredSalesPage(page.data);
    const personalization = await this.repo.personalization(
      page.organizationId,
      page.brandId,
    );
    const experiment = await this.repo.runningExperimentForPage(
      page.organizationId,
      page.id,
    );
    let variant: string | null = null;
    let headline = data.headline;
    // No tracking consent ⇒ the visitor identifier is ignored entirely:
    // no A/B assignment/personalization before opt-in (commerce H3).
    if (experiment && visitorKey && trackingConsent) {
      const expData = this.tryParse(experimentSchema, experiment.data);
      if (expData) {
        variant = assignVariant(experiment.id, visitorKey, expData.variants);
        headline =
          expData.variants.find((v) => v.key === variant)?.headline || headline;
      }
    }
    return {
      id: page.id,
      slug: page.slug,
      title: page.title,
      data: { ...data, headline },
      personalization: this.storedPersonalization(personalization, page.title),
      experimentId: trackingConsent ? (experiment?.id ?? null) : null,
      variant,
    };
  }

  async publicEvent(
    pageId: string,
    kind: 'VIEW' | 'CLICK',
    body: {
      trackingConsent: boolean;
      visitorKey?: string;
      utm?: Record<string, unknown>;
    },
  ) {
    const page = await this.repo.publishedPageById(pageId);
    if (!page) throw new NotFoundException('Página indisponível.');
    // Without tracking consent the visitor identifier is ignored: no variant
    // assignment or experiment attribution is stored, only the aggregate
    // event kind (commerce H3).
    const experiment = body.trackingConsent
      ? await this.repo.runningExperimentForPage(page.organizationId, page.id)
      : null;
    let variant: string | null = null;
    if (experiment && body.visitorKey) {
      const expData = this.tryParse(experimentSchema, experiment.data);
      variant = expData
        ? assignVariant(experiment.id, body.visitorKey, expData.variants)
        : null;
    }
    // Unique-visitor counting (audit M5): same visitor+experiment+kind is
    // recorded once; repeats are acknowledged but not double-counted.
    const visitorHash =
      experiment && body.trackingConsent
        ? this.visitorHash(body.visitorKey)
        : null;
    if (
      experiment &&
      visitorHash &&
      (await this.repo.eventExistsForVisitor(
        page.organizationId,
        experiment.id,
        kind,
        visitorHash,
      ))
    )
      return { recorded: false, duplicate: true, variant };
    await this.repo.createEvent({
      organizationId: page.organizationId,
      pageId: page.id,
      kind,
      variant,
      experimentId: experiment?.id ?? null,
      trackingConsent: body.trackingConsent,
      utm: json(body.trackingConsent ? parseUtm(body.utm ?? {}) : {}),
      data: json(visitorHash ? { visitorHash } : {}),
    });
    return { recorded: true, variant };
  }

  // --- Double opt-in de leads de página pública (decisão 2026-12-28) -------
  // Mandatory: a public-page lead is contactable (consentStatus GRANTED /
  // canContact) ONLY after confirming through the link e-mailed to the
  // address they submitted. The checkbox alone records a pending request.
  // Only the SHA-256 hash of the token is stored; the raw token exists in
  // the e-mail link and nowhere else (never logged, never returned by API).

  private optInTokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Issue (or rotate) the confirmation token for a lead and e-mail the link
   * through the NotificationService chokepoint. Resend is throttled per
   * lead (min interval + daily cap, see leadOptInSendDecision); a throttled
   * call sends nothing and rotates nothing, so the previously e-mailed link
   * keeps working. Never throws into the submit path: a mail failure leaves
   * the lead pending, not contactable.
   */
  private async issueLeadOptIn(
    page: { organizationId: string; brandId: string; title: string },
    contact: any,
    email: string,
  ): Promise<{ sent: boolean; throttled: boolean }> {
    const now = new Date();
    const decision = leadOptInSendDecision(contact ?? {}, now);
    if (!decision.allowed) return { sent: false, throttled: true };
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      now.getTime() + LEAD_OPT_IN_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );
    await this.repo.setOptInToken(
      page.organizationId,
      page.brandId,
      contact.id,
      {
        optInTokenHash: this.optInTokenHash(token),
        optInTokenExpiresAt: expiresAt,
        optInLastSentAt: now,
        optInSendCount: decision.sendCount,
        optInSendWindowStartAt: decision.windowStartAt,
      },
    );
    if (!this.notifications) {
      this.logger.warn(
        'Double opt-in link not sent: email infra unavailable (lead stays pending).',
      );
      return { sent: false, throttled: false };
    }
    const base = (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
    const link = `${base}/share/confirmar/${token}`;
    const brandName = esc(page.title || 'a marca');
    try {
      const result = await this.notifications.sendEmail(
        email,
        'Confirme seu cadastro',
        `<p>Olá!</p><p>Você pediu para ser contatado por <strong>${brandName}</strong>. ` +
          `Para confirmar que este e-mail é seu, clique no link abaixo:</p>` +
          `<p><a href="${esc(link)}">Confirmar meu cadastro</a></p>` +
          `<p>O link vale por ${LEAD_OPT_IN_TOKEN_TTL_HOURS} horas. ` +
          `Se não foi você, ignore esta mensagem: sem a confirmação, nenhum contato será feito.</p>`,
      );
      return { sent: result?.status === 'queued', throttled: false };
    } catch (err) {
      this.logger.warn(
        `Double opt-in e-mail failed (lead stays pending): ${(err as Error)?.message}`,
      );
      return { sent: false, throttled: false };
    }
  }

  /**
   * Confirm a lead double opt-in from the e-mailed link. Single-use and
   * expiring (CAS on the token hash in the repository); an unknown, expired
   * or already-used token gets one generic answer so the endpoint cannot be
   * used to probe which leads exist.
   */
  async confirmLeadOptIn(token: string) {
    const invalid = {
      confirmed: false,
      message:
        'Link inválido ou expirado. Peça um novo link na página onde você se cadastrou.',
    };
    if (!token || token.length > 200) return invalid;
    const contact = await this.repo.contactByOptInTokenHash(
      this.optInTokenHash(token),
    );
    if (!contact) return invalid;
    const now = new Date();
    if (
      !contact.optInTokenExpiresAt ||
      new Date(contact.optInTokenExpiresAt).getTime() <= now.getTime()
    )
      return invalid;
    const data = this.consentHistory(contact, 'GRANTED', 'double-opt-in');
    data.consentRequested = true;
    data.consentSource = 'double-opt-in-confirmado';
    const result = await this.repo.confirmOptIn(
      contact.id,
      this.optInTokenHash(token),
      now,
      json(data),
    );
    if (!result.count) return invalid;
    return {
      confirmed: true,
      message:
        'Cadastro confirmado! A marca já pode entrar em contato com você.',
    };
  }

  /**
   * Resend the confirmation link for a lead of a published page. Always
   * answers generically (no account/lead enumeration); the per-lead
   * throttle inside issueLeadOptIn decides whether anything is sent.
   */
  async resendLeadOptIn(pageId: string, emailRaw: string) {
    const generic = {
      received: true,
      message:
        'Se houver um cadastro pendente para este e-mail, enviaremos um novo link de confirmação.',
    };
    const page = await this.repo.publishedPageById(pageId);
    if (!page) throw new NotFoundException('Página indisponível.');
    const email = (emailRaw || '').trim().toLowerCase();
    if (!email || email.length > 200) return generic;
    const contact = await this.repo.contactByIdentity(
      page.organizationId,
      page.brandId,
      'email:' + email,
    );
    if (!contact || contact.consentStatus === 'GRANTED') return generic;
    const data =
      contact.data && typeof contact.data === 'object' ? contact.data : {};
    // Only leads who actually asked for contact get a link re-sent.
    if ((data as any).consentRequested !== true) return generic;
    await this.issueLeadOptIn(page, contact, email);
    return generic;
  }

  async publicSubmit(
    pageId: string,
    body: {
      fields: Record<string, unknown>;
      consent: boolean;
      trackingConsent: boolean;
      visitorKey?: string;
      utm?: Record<string, unknown>;
    },
  ) {
    const page = await this.repo.publishedPageById(pageId);
    if (!page) throw new NotFoundException('Página indisponível.');
    const data = parseStoredSalesPage(page.data);
    const fields: Record<string, string> = {};
    for (const field of data.formFields) {
      const value = body.fields[field.key];
      if (field.required && (typeof value !== 'string' || !value.trim()))
        throw new BadRequestException('Preencha: ' + field.label);
      if (typeof value === 'string')
        fields[field.key] = value.trim().slice(0, 1000);
    }
    // collectConsent:false pages never record a consent request (audit M9).
    const consentRequested = data.collectConsent ? !!body.consent : false;
    // Identity comes from the field TYPE (audit L7), not a key substring:
    // a phone-only form must populate phone/identity for dedupe, and an
    // e-mail field must actually contain an e-mail.
    const fieldValue = (type: string, keys: string[]) => {
      const byType = data.formFields.find(
        (f) => f.type === type && fields[f.key],
      );
      if (byType) return fields[byType.key];
      const key = keys.find((k) => fields[k]);
      return key ? fields[key] : undefined;
    };
    const emailRaw = fieldValue('email', ['email', 'e-mail', 'mail']);
    const email = emailRaw?.toLowerCase();
    if (
      email &&
      (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    )
      throw new BadRequestException('Informe um e-mail válido.');
    const phoneRaw = fieldValue('phone', [
      'telefone',
      'phone',
      'whatsapp',
      'celular',
    ]);
    const phoneDigits = phoneRaw?.replace(/\D/g, '') ?? '';
    if (phoneRaw && (phoneDigits.length < 8 || phoneDigits.length > 15))
      throw new BadRequestException('Informe um telefone válido.');
    const phone = phoneDigits || undefined;
    const identityKey = email
      ? 'email:' + email
      : phone
        ? 'phone:' + phone
        : null;
    const name =
      fields.nome || fields.name || email || phone || 'Lead da página';
    const utm = body.trackingConsent ? parseUtm(body.utm ?? {}) : {};
    // LGPD (commerce H1): an unauthenticated submit proves nothing about who
    // owns the submitted e-mail, so it NEVER grants consent — not for a new
    // contact and above all never over an existing REVOKED/UNKNOWN one.
    // The checkbox is recorded only as a pending opt-in request; GRANTED
    // requires proof of ownership (double opt-in confirmation) or an
    // authenticated staff action. Existing contacts are left untouched.
    let contact = identityKey
      ? await this.repo.contactByIdentity(
          page.organizationId,
          page.brandId,
          identityKey,
        )
      : null;
    if (!contact) {
      try {
        contact = await this.repo.createContact({
          organizationId: page.organizationId,
          brandId: page.brandId,
          identityKey,
          name,
          email: email ?? null,
          phone: phone ?? null,
          origin: 'pagina:' + page.slug,
          consentStatus: 'UNKNOWN',
          consentAt: null,
          stage: 'NOVO',
          tags: [],
          data: json({
            fields,
            utm,
            consentRequested,
            consentSource: 'public-form-pending-confirmation',
          }),
        });
      } catch (e) {
        // Concurrent submits race the identity index (audit M7): reuse the
        // winner instead of 500; consent rules above still apply.
        if (this.isUniqueViolation(e) && identityKey)
          contact = await this.repo.contactByIdentity(
            page.organizationId,
            page.brandId,
            identityKey,
          );
        if (!contact) throw e;
      }
      if (email)
        await this.repo
          .backfillSaleContact(
            page.organizationId,
            page.brandId,
            contact.id,
            email,
          )
          .catch(() => undefined);
    }
    const effectiveConsent = contact.consentStatus as ConsentStatus;
    // Tracking attribution (variant/experiment/contact link) only with
    // tracking opt-in; otherwise the submit is an aggregate event (H3).
    const experiment = body.trackingConsent
      ? await this.repo.runningExperimentForPage(page.organizationId, page.id)
      : null;
    const expData = experiment
      ? this.tryParse(experimentSchema, experiment.data)
      : null;
    const variant =
      experiment && body.visitorKey && expData
        ? assignVariant(experiment.id, body.visitorKey, expData.variants)
        : null;
    const visitorHash =
      experiment && body.trackingConsent
        ? this.visitorHash(body.visitorKey)
        : null;
    const duplicateSubmit = !!(
      experiment &&
      visitorHash &&
      (await this.repo.eventExistsForVisitor(
        page.organizationId,
        experiment.id,
        'SUBMIT',
        visitorHash,
      ))
    );
    if (!duplicateSubmit)
      await this.repo.createEvent({
        organizationId: page.organizationId,
        pageId: page.id,
        kind: 'SUBMIT',
        variant,
        experimentId: experiment?.id ?? null,
        contactId: body.trackingConsent ? contact.id : null,
        trackingConsent: body.trackingConsent,
        utm: json(utm),
        data: json(visitorHash ? { visitorHash } : {}),
      });
    // Double opt-in obrigatório (2026-12-28): consent requested + e-mail +
    // not already GRANTED ⇒ e-mail the confirmation link (throttled). The
    // lead stays UNKNOWN/REVOKED — i.e. NOT contactable — until confirm.
    // A phone-only lead cannot confirm by e-mail and stays pending.
    let optInEmailSent = false;
    let optInThrottled = false;
    if (consentRequested && email && effectiveConsent !== 'GRANTED') {
      const issued = await this.issueLeadOptIn(page, contact, email);
      optInEmailSent = issued.sent;
      optInThrottled = issued.throttled;
    }
    const applied = await this.applyAutomation(
      page.organizationId,
      page.brandId,
      {
        trigger: 'FORM_SUBMIT',
        consent: effectiveConsent,
        stage: contact.stage as CrmStage,
      },
      contact.id,
    );
    return {
      received: true,
      contactId: contact.id,
      automation: applied,
      consentStatus: effectiveConsent,
      consentPending: consentRequested && effectiveConsent !== 'GRANTED',
      canContact: canContact(effectiveConsent),
      // Double opt-in state for the public page copy: the lead must confirm
      // by e-mail before any contact; never expose the token itself.
      optInRequired:
        consentRequested && effectiveConsent !== 'GRANTED' && !!email,
      optInEmailSent,
      optInThrottled,
    };
  }

  /** Authorized report inputs, shared by the HTML and PDF renders. */
  private async reportData(org: string, brand: string, user: string) {
    const brandRow = await this.brand(org, brand, user);
    const [panel, personalization] = await Promise.all([
      this.panel(org, brand, user),
      this.repo.personalization(org, brand),
    ]);
    const theme = this.storedPersonalization(
      personalization,
      brandRow.name ?? '',
    );
    return { brandRow, panel, theme };
  }

  private renderReportHtml(
    data: Awaited<ReturnType<CommerceService['reportData']>>,
    logoSrc: string | null,
  ) {
    const { brandRow, panel, theme } = data;
    const row = (label: string, value: string) =>
      `<tr><td>${esc(label)}</td><td>${esc(value)}</td></tr>`;
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório · ${esc(theme.displayName)}</title>
<style>body{font-family:Arial,sans-serif;margin:40px;color:#111827}h1{color:${esc(theme.primaryColor)}}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #e5e7eb;padding:8px}.accent{color:${esc(theme.accentColor)}}</style></head>
<body>${logoSrc ? `<img src="${esc(logoSrc)}" alt="" height="48">` : ''}<h1>${esc(theme.displayName || brandRow.name)}</h1>
<p class="accent">Relatório comercial gerado em ${new Date().toLocaleString('pt-BR')}</p>
<table>
${row('Contatos', String(panel.contacts))}
${row('Com consentimento', String(panel.consented))}
${row('Receita confirmada', brl(panel.revenueCents))}
${row('Reembolsos', brl(panel.refundCents))}
${row('Custos confirmados', brl(panel.costsCents))}
${row('Resultado (receita − custos)', brl(panel.netCents))}
${row('Compradores identificados', panel.buyers === null ? 'sem dados' : String(panel.buyers))}
${row('Taxa de recompra', panel.repeatRate === null ? 'sem dados' : (panel.repeatRate * 100).toFixed(1) + '%')}
${row('Visitas às páginas', panel.pageViews === null ? 'sem dados' : String(panel.pageViews))}
${row('Envios de formulário', panel.formSubmits === null ? 'sem dados' : String(panel.formSubmits))}
${row('Experimentos (rodando/total)', panel.experiments.running + '/' + panel.experiments.total)}
</table>
${Object.values(panel.truncated).some(Boolean) ? '<p><strong>Amostra parcial:</strong> parte dos dados excedeu o limite de leitura; os números acima não são totais.</p>' : ''}
<p>Dados ausentes aparecem como “sem dados”, nunca como zero. Sem alegação de atribuição integral.</p>
</body></html>`;
  }

  async reportHtml(org: string, brand: string, user: string) {
    const data = await this.reportData(org, brand, user);
    // HTML is rendered by the caller's own browser, so the logo stays an
    // external <img> there; only the server-side PDF embeds it (below).
    return this.renderReportHtml(data, data.theme.logoUrl || null);
  }

  /**
   * PDF via the shared renderer: pooled Chromium, concurrency semaphore,
   * total timeout, 60s cache + in-flight dedupe keyed by
   * org+brand+report-content hash. Authorization/data load runs on every
   * call (cache hit included); only the Chromium render is cached. The
   * logo is fetched once per cache miss through SSRF-guarded safeFetch
   * and embedded as a data URI — Chromium itself gets no network.
   */
  async reportPdf(org: string, brand: string, user: string): Promise<Buffer> {
    const data = await this.reportData(org, brand, user);
    // Hash the report inputs, not the HTML: the "gerado em" timestamp
    // would make every render a cache miss.
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          panel: data.panel,
          theme: data.theme,
          brand: data.brandRow.name,
        }),
      )
      .digest('hex');
    try {
      return await this.pdfRenderer.render(
        `${org}:${brand}:${hash}`,
        async () => {
          const logo = data.theme.logoUrl
            ? await fetchLogoDataUri(data.theme.logoUrl)
            : null;
          return this.renderReportHtml(data, logo);
        },
      );
    } catch (error) {
      if (error instanceof PdfBusyError)
        throw new ServiceUnavailableException(error.message);
      if (error instanceof PdfTimeoutError)
        throw new GatewayTimeoutException(error.message);
      throw error;
    }
  }
}
