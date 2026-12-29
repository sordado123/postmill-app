import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaRepository } from '../prisma.service';

type Models =
  | 'crmContact'
  | 'crmInteraction'
  | 'salesPage'
  | 'salesPageEvent'
  | 'abExperiment'
  | 'saleRecord'
  | 'automationRule'
  | 'agencyPortalLink'
  | 'brandPersonalization'
  | 'socialComment'
  | 'pilotSpend'
  | 'campaign';

@Injectable()
export class CommerceRepository {
  constructor(private db: PrismaRepository<Models>) {}
  private get m() {
    return this.db.model;
  }

  /** Current consent per contact id, for live auto-reply display (L5). */
  async contactConsents(org: string, brand: string, ids: string[]) {
    const byId = new Map<string, string>();
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 1000) {
      const rows = await this.m.crmContact.findMany({
        where: {
          organizationId: org,
          brandId: brand,
          id: { in: unique.slice(i, i + 1000) },
        },
        select: { id: true, consentStatus: true },
      });
      for (const row of rows) byId.set(row.id, row.consentStatus);
    }
    return byId;
  }
  contacts(org: string, brand: string) {
    return this.m.crmContact.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
  }
  contact(org: string, brand: string, id: string) {
    return this.m.crmContact.findFirst({
      where: { id, organizationId: org, brandId: brand },
    });
  }
  contactByIdentity(org: string, brand: string, identityKey: string) {
    return this.m.crmContact.findUnique({
      where: {
        organizationId_brandId_identityKey: {
          organizationId: org,
          brandId: brand,
          identityKey,
        },
      },
    });
  }
  /**
   * Batch identity lookup for sales import (audit M8): one `in` query per
   * 1,000 keys instead of one query per imported sale (up to 5,000).
   * Returns a Map identityKey → contact row (same rows contactByIdentity
   * would return one by one).
   */
  async contactsByIdentity(org: string, brand: string, identityKeys: string[]) {
    const byKey = new Map<
      string,
      Awaited<ReturnType<CommerceRepository['contactByIdentity']>>
    >();
    const unique = [...new Set(identityKeys)];
    for (let i = 0; i < unique.length; i += 1000) {
      const rows = await this.m.crmContact.findMany({
        where: {
          organizationId: org,
          brandId: brand,
          identityKey: { in: unique.slice(i, i + 1000) },
        },
      });
      for (const row of rows)
        if (row.identityKey) byKey.set(row.identityKey, row);
    }
    return byKey;
  }
  createContact(data: Prisma.CrmContactUncheckedCreateInput) {
    return this.m.crmContact.create({ data });
  }
  async updateContact(
    org: string,
    brand: string,
    id: string,
    revision: number,
    data: Prisma.CrmContactUncheckedUpdateManyInput,
  ) {
    const result = await this.m.crmContact.updateMany({
      where: { id, organizationId: org, brandId: brand, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('O contato mudou. Recarregue.');
    return this.contact(org, brand, id);
  }
  /**
   * Automation side-effects: no revision check, still org/brand scoped, but
   * revision ALWAYS increments (audit M6) so a user editing from a
   * pre-automation snapshot gets a 409 instead of overwriting automation.
   */
  patchContact(
    org: string,
    brand: string,
    id: string,
    data: Prisma.CrmContactUncheckedUpdateManyInput,
  ) {
    return this.m.crmContact.updateMany({
      where: { id, organizationId: org, brandId: brand },
      data: { ...data, revision: { increment: 1 } },
    });
  }
  /**
   * Double opt-in (decisão 2026-12-28): store ONLY the token hash + expiry +
   * throttle counters on the contact. Consent status is deliberately not
   * touched here — issuing a token never makes a lead contactable.
   */
  setOptInToken(
    org: string,
    brand: string,
    id: string,
    data: {
      optInTokenHash: string;
      optInTokenExpiresAt: Date;
      optInLastSentAt: Date;
      optInSendCount: number;
      optInSendWindowStartAt: Date;
    },
  ) {
    return this.m.crmContact.updateMany({
      where: { id, organizationId: org, brandId: brand },
      data,
    });
  }
  /** Resolve a confirmation token by its hash (the raw token never persists). */
  contactByOptInTokenHash(optInTokenHash: string) {
    return this.m.crmContact.findUnique({ where: { optInTokenHash } });
  }
  /**
   * Confirm double opt-in atomically: the CAS on the token hash makes the
   * link single-use (a replay finds no row with that hash) and only a
   * not-yet-expired token can grant consent.
   */
  confirmOptIn(
    id: string,
    optInTokenHash: string,
    now: Date,
    data: Record<string, unknown>,
  ) {
    return this.m.crmContact.updateMany({
      where: {
        id,
        optInTokenHash,
        optInTokenExpiresAt: { gt: now },
      },
      data: {
        consentStatus: 'GRANTED',
        consentAt: now,
        optInConfirmedAt: now,
        optInTokenHash: null,
        optInTokenExpiresAt: null,
        data: data as any,
        revision: { increment: 1 },
      },
    });
  }
  /** LGPD erasure (audit M9): hard-delete the contact; interactions/sales
   * keep aggregates with contactId SetNull via FK, events keep no contact. */
  async deleteContact(org: string, brand: string, id: string) {
    await this.m.salesPageEvent.updateMany({
      where: { organizationId: org, contactId: id },
      data: { contactId: null },
    });
    return this.m.crmContact.deleteMany({
      where: { id, organizationId: org, brandId: brand },
    });
  }
  /** LGPD export (audit M9): everything stored about one contact. */
  async exportContact(org: string, brand: string, id: string) {
    const contact = await this.contact(org, brand, id);
    if (!contact) return null;
    const [interactions, sales] = await Promise.all([
      this.m.crmInteraction.findMany({
        where: { organizationId: org, brandId: brand, contactId: id },
        orderBy: { occurredAt: 'asc' },
        take: 5000,
      }),
      this.m.saleRecord.findMany({
        where: { organizationId: org, brandId: brand, contactId: id },
        orderBy: { occurredAt: 'asc' },
        take: 5000,
      }),
    ]);
    return {
      contact,
      interactions,
      sales,
      truncated: interactions.length >= 5000 || sales.length >= 5000,
    };
  }
  /** Backfill sale attribution when the contact appears later (audit M4). */
  backfillSaleContact(
    org: string,
    brand: string,
    contactId: string,
    email: string,
  ) {
    return this.m.saleRecord.updateMany({
      where: {
        organizationId: org,
        brandId: brand,
        contactId: null,
        data: { path: ['email'], equals: email },
      },
      data: { contactId },
    });
  }
  /** Campaign must belong to this org+brand (audit M6 cross-tenant check). */
  async campaignBelongsToBrand(org: string, brand: string, campaignId: string) {
    const row = await this.m.campaign.findFirst({
      where: {
        id: campaignId,
        organizationId: org,
        brandId: brand,
        deletedAt: null,
      },
      select: { id: true },
    });
    return !!row;
  }

  interaction(organizationId: string, brandId: string, id: string) {
    return this.m.crmInteraction.findFirst({ where: { id, organizationId, brandId } });
  }
  claimAi(organizationId: string, brandId: string, id: string) {
    return this.m.crmInteraction.updateMany({
      where: { id, organizationId, brandId, status: 'OPEN', aiState: null, replyState: null },
      data: { aiState: 'REQUESTED' },
    });
  }
  socialOrigin(organizationId: string, brandId: string, id: string) {
    return this.m.socialComment.findFirst({
      where: { id, organizationId, deletedAt: null, isOwn: false,
        post: { organizationId, deletedAt: null, campaign: { organizationId, brandId } } },
      select: { id: true, authorId: true, integrationId: true, postId: true, platformCommentId: true,
        platformCreatedAt: true, content: true, status: true, replyCount: true,
        post: { select: { integration: { select: { disabled: true, deletedAt: true } } } } },
    });
  }
  socialLead(organizationId: string, brandId: string, identity: string, name: string, ownerId: string) {
    const identityKey = 'social:' + identity;
    return this.m.crmContact.upsert({
      where: { organizationId_brandId_identityKey: { organizationId, brandId, identityKey } },
      create: { organizationId, brandId, identityKey, name: name.slice(0,160), ownerId,
        origin: 'SOCIAL_KEYWORD', consentStatus: 'UNKNOWN', stage: 'NOVO', tags: ['social'] },
      update: {},
    });
  }
  socialContact(organizationId: string, brandId: string, socialReplyIdentity: string) {
    return this.m.crmContact.findFirst({ where: { organizationId, brandId, socialReplyIdentity,
      consentStatus: 'GRANTED', optInConfirmedAt: { not: null }, socialReplyAuthorizedAt: { not: null } } });
  }
  activeSocialRules(cursor?: string) {
    return this.m.automationRule.findMany({
      where: { enabled: true, authorizedById: { not: null }, ...(cursor ? { id: { gt: cursor } } : {}) },
      select: { id: true, organizationId: true, brandId: true, authorizedById: true },
      orderBy: { id: 'asc' }, take: 100,
    });
  }
  pendingSocial(organizationId: string, brandId: string) {
    return this.m.crmInteraction.findMany({
      where: { organizationId, brandId, source: { startsWith: 'social:' },
        occurredAt: { gte: new Date(Date.now() - 86400000) }, status: 'OPEN', replyState: null,
        OR: [{ aiState: null }, { aiState: 'DONE' }] },
      orderBy: { occurredAt: 'desc' }, take: 200,
    });
  }
  claimReply(organizationId: string, brandId: string, id: string, ruleId: string, contactId: string, aiState: string | null) {
    return this.m.crmInteraction.updateMany({
      where: { id, organizationId, brandId, status: 'OPEN', replyState: null, aiState },
      data: { contactId, permitted: true, replyState: 'SENDING', replyRuleId: ruleId, replyClaimedAt: new Date() },
    });
  }
  markLostReplies(organizationId: string, brandId: string) {
    return this.m.crmInteraction.updateMany({
      where: { organizationId, brandId, replyState: 'SENDING', replyClaimedAt: { lt: new Date(Date.now() - 600000) } },
      data: { replyState: 'UNKNOWN', route: 'HUMAN' },
    });
  }
  interactions(org: string, brand: string) {
    return this.m.crmInteraction.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { occurredAt: 'desc' },
      take: 500,
    });
  }
  async createInteraction(data: Prisma.CrmInteractionUncheckedCreateInput) {
    try {
      return {
        row: await this.m.crmInteraction.create({ data }),
        duplicate: false,
      };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        return { row: null, duplicate: true };
      throw e;
    }
  }
  /**
   * Batch insert for social sync (audit M8): one createMany instead of up to
   * 200 sequential inserts. The (org, brand, source, externalId) unique key
   * makes skipDuplicates count exactly the rows createInteraction would have
   * reported as duplicates via P2002.
   */
  createInteractions(rows: Prisma.CrmInteractionUncheckedCreateInput[]) {
    return this.m.crmInteraction.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }
  updateInteraction(
    org: string,
    brand: string,
    id: string,
    data: Prisma.CrmInteractionUncheckedUpdateManyInput,
  ) {
    return this.m.crmInteraction.updateMany({
      where: { id, organizationId: org, brandId: brand },
      data,
    });
  }
  /** Synced social comments whose post belongs to a campaign of this brand. */
  brandSocialComments(org: string, brand: string) {
    return this.m.socialComment.findMany({
      where: {
        organizationId: org,
        deletedAt: null,
        isOwn: false,
        post: { campaign: { brandId: brand } },
      },
      orderBy: { platformCreatedAt: 'desc' },
      take: 200,
      select: {
        id: true,
        platformCommentId: true,
        integrationId: true,
        authorName: true,
        authorUsername: true,
        content: true,
        platformCreatedAt: true,
        post: { select: { campaignId: true } },
      },
    });
  }

  pages(org: string, brand: string) {
    return this.m.salesPage.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }
  page(org: string, brand: string, id: string) {
    return this.m.salesPage.findFirst({
      where: { id, organizationId: org, brandId: brand },
    });
  }
  pageBySlug(org: string, brand: string, slug: string) {
    // Slug scope is the brand (audit L3), matching the composite unique.
    return this.m.salesPage.findUnique({
      where: {
        organizationId_brandId_slug: {
          organizationId: org,
          brandId: brand,
          slug,
        },
      },
    });
  }
  publishedPageById(id: string) {
    return this.m.salesPage.findFirst({ where: { id, status: 'PUBLISHED' } });
  }
  createPage(data: Prisma.SalesPageUncheckedCreateInput) {
    return this.m.salesPage.create({ data });
  }
  async updatePage(
    org: string,
    brand: string,
    id: string,
    revision: number,
    data: Prisma.SalesPageUncheckedUpdateManyInput,
  ) {
    const result = await this.m.salesPage.updateMany({
      where: { id, organizationId: org, brandId: brand, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('A página mudou. Recarregue.');
    return this.page(org, brand, id);
  }
  createEvent(data: Prisma.SalesPageEventUncheckedCreateInput) {
    return this.m.salesPageEvent.create({ data });
  }
  /** One counted VIEW/SUBMIT per visitor+experiment (audit M5 dedupe). */
  async eventExistsForVisitor(
    org: string,
    experimentId: string,
    kind: string,
    visitorHash: string,
  ) {
    const row = await this.m.salesPageEvent.findFirst({
      where: {
        organizationId: org,
        experimentId,
        kind,
        data: { path: ['visitorHash'], equals: visitorHash },
      },
      select: { id: true },
    });
    return !!row;
  }
  // No capped event-sample reader: panel/experiment metrics use the exact
  // groupBy aggregates below (commerce H4).

  experiments(org: string, brand: string) {
    return this.m.abExperiment.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }
  experiment(org: string, brand: string, id: string) {
    return this.m.abExperiment.findFirst({
      where: { id, organizationId: org, brandId: brand },
    });
  }
  async otherRunningExperiment(
    org: string,
    brand: string,
    pageId: string | null,
    excludeId: string,
  ) {
    if (!pageId) return null;
    return this.m.abExperiment.findFirst({
      where: {
        organizationId: org,
        brandId: brand,
        pageId,
        status: 'RUNNING',
        id: { not: excludeId },
      },
      select: { id: true, name: true },
    });
  }
  runningExperimentForPage(org: string, pageId: string) {
    return this.m.abExperiment.findFirst({
      where: { organizationId: org, pageId, status: 'RUNNING' },
      orderBy: { updatedAt: 'desc' },
    });
  }
  createExperiment(data: Prisma.AbExperimentUncheckedCreateInput) {
    return this.m.abExperiment.create({ data });
  }
  async updateExperiment(
    org: string,
    brand: string,
    id: string,
    revision: number,
    data: Prisma.AbExperimentUncheckedUpdateManyInput,
  ) {
    const result = await this.m.abExperiment.updateMany({
      where: { id, organizationId: org, brandId: brand, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('O experimento mudou. Recarregue.');
    return this.experiment(org, brand, id);
  }

  sales(org: string, brand: string) {
    return this.m.saleRecord.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { occurredAt: 'desc' },
      take: 2000,
    });
  }
  /**
   * Known external ids for THIS brand+source only (audit 2026-12-28,
   * commerce H5): another brand importing the same source/order ids must
   * not lose its sales as "duplicates". Scoped to the batch's ids, so no
   * capped scan can silently miss a known id either.
   */
  async knownSaleIds(
    org: string,
    brand: string,
    source: string,
    externalIds: string[],
  ) {
    if (!externalIds.length) return new Set<string>();
    const rows = await this.m.saleRecord.findMany({
      where: {
        organizationId: org,
        brandId: brand,
        source,
        externalId: { in: externalIds },
      },
      select: { externalId: true },
    });
    return new Set(rows.map((r) => r.externalId));
  }
  createSales(rows: Prisma.SaleRecordUncheckedCreateInput[]) {
    return this.m.saleRecord.createMany({ data: rows, skipDuplicates: true });
  }
  /** Existing rows for a batch (audit M3): re-import updates status/amount
   * (e.g. PAID -> REFUNDED) instead of deduping the change away. */
  async existingSales(
    org: string,
    brand: string,
    source: string,
    externalIds: string[],
  ) {
    const byId = new Map<
      string,
      {
        id: string;
        externalId: string;
        status: string;
        amountCents: number;
        contactId: string | null;
      }
    >();
    for (let i = 0; i < externalIds.length; i += 1000) {
      const rows = await this.m.saleRecord.findMany({
        where: {
          organizationId: org,
          brandId: brand,
          source,
          externalId: { in: externalIds.slice(i, i + 1000) },
        },
        select: {
          id: true,
          externalId: true,
          status: true,
          amountCents: true,
          contactId: true,
        },
      });
      for (const row of rows) byId.set(row.externalId, row);
    }
    return byId;
  }
  updateSale(
    org: string,
    brand: string,
    id: string,
    data: Prisma.SaleRecordUncheckedUpdateManyInput,
  ) {
    return this.m.saleRecord.updateMany({
      where: { id, organizationId: org, brandId: brand },
      data,
    });
  }

  rules(org: string, brand: string) {
    return this.m.automationRule.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      take: 100,
    });
  }
  createRule(data: Prisma.AutomationRuleUncheckedCreateInput) {
    return this.m.automationRule.create({ data });
  }
  async updateRule(
    org: string,
    brand: string,
    id: string,
    revision: number,
    data: Prisma.AutomationRuleUncheckedUpdateManyInput,
  ) {
    const result = await this.m.automationRule.updateMany({
      where: { id, organizationId: org, brandId: brand, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('A regra mudou. Recarregue.');
    return this.m.automationRule.findFirst({
      where: { id, organizationId: org, brandId: brand },
    });
  }

  portalLinks(org: string, brand: string) {
    return this.m.agencyPortalLink.findMany({
      where: { organizationId: org, brandId: brand },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        label: true,
        brandId: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        lastUsedAt: true,
      },
    });
  }
  createPortalLink(data: Prisma.AgencyPortalLinkUncheckedCreateInput) {
    return this.m.agencyPortalLink.create({ data });
  }
  revokePortalLink(org: string, brand: string, id: string) {
    return this.m.agencyPortalLink.updateMany({
      where: { id, organizationId: org, brandId: brand, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  portalLinkByHash(tokenHash: string) {
    return this.m.agencyPortalLink.findUnique({ where: { tokenHash } });
  }
  /** Live (unrevoked, unexpired) portal links, for the per-brand cap (L1). */
  activePortalLinkCount(org: string, brand: string) {
    return this.m.agencyPortalLink.count({
      where: {
        organizationId: org,
        brandId: brand,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }
  /** Last-use audit stamp for a portal capability link (L1). */
  touchPortalLink(id: string) {
    return this.m.agencyPortalLink.update({
      where: { id },
      data: { lastUsedAt: new Date() },
    });
  }

  personalization(org: string, brand: string) {
    return this.m.brandPersonalization.findUnique({
      where: {
        organizationId_brandId: { organizationId: org, brandId: brand },
      },
    });
  }
  async savePersonalization(
    org: string,
    brand: string,
    revision: number,
    data: Prisma.InputJsonValue,
  ) {
    // Atomic conditional update (audit M7): the old read-check-upsert let
    // two concurrent saves both pass and silently overwrite each other.
    if (revision === 0) {
      try {
        return await this.m.brandPersonalization.create({
          data: { organizationId: org, brandId: brand, data },
        });
      } catch (e) {
        if ((e as { code?: string }).code === 'P2002')
          throw new ConflictException('A personalização mudou. Recarregue.');
        throw e;
      }
    }
    const result = await this.m.brandPersonalization.updateMany({
      where: { organizationId: org, brandId: brand, revision },
      data: { data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('A personalização mudou. Recarregue.');
    return this.personalization(org, brand);
  }

  /**
   * Confirmed pilot spend (Phase 7) as known cost for ONE brand; null when
   * nothing settled for that brand. Attribution is PilotSpend → PilotRun →
   * PilotOperation.brandId, so an agency org never sums other clients' costs
   * into this brand's panel/portal (audit 2026-12-28, commerce H2).
   */
  async settledCostsCents(org: string, brand: string): Promise<number | null> {
    const result = await this.m.pilotSpend.aggregate({
      where: {
        organizationId: org,
        status: 'SETTLED',
        run: { operation: { organizationId: org, brandId: brand } },
      },
      _sum: { actualCents: true },
      _count: true,
    });
    if (!result._count) return null;
    return result._sum.actualCents ?? 0;
  }
  /** Exact totals behind the capped workspace lists (truncation flags, H4). */
  async listTotals(org: string, brand: string) {
    const where = { organizationId: org, brandId: brand };
    const [
      contacts,
      interactions,
      pages,
      experiments,
      sales,
      rules,
      portalLinks,
    ] = await Promise.all([
      this.m.crmContact.count({ where }),
      this.m.crmInteraction.count({ where }),
      this.m.salesPage.count({ where }),
      this.m.abExperiment.count({ where }),
      this.m.saleRecord.count({ where }),
      this.m.automationRule.count({ where }),
      this.m.agencyPortalLink.count({ where }),
    ]);
    return {
      contacts,
      interactions,
      pages,
      experiments,
      sales,
      rules,
      portalLinks,
    };
  }

  /** Exact per-variant event counts (no capped event sample, H4). */
  async experimentEventCounts(org: string, experimentIds: string[]) {
    if (!experimentIds.length) return [];
    const rows = await this.m.salesPageEvent.groupBy({
      by: ['experimentId', 'variant', 'kind'],
      where: { organizationId: org, experimentId: { in: experimentIds } },
      _count: true,
    });
    return rows.map((r) => ({
      experimentId: r.experimentId,
      variant: r.variant,
      kind: r.kind,
      count: r._count,
    }));
  }

  private async salesAggregates(org: string, brand: string) {
    const where = { organizationId: org, brandId: brand };
    const [byStatus, buyerRows] = await Promise.all([
      this.m.saleRecord.groupBy({
        by: ['status'],
        where,
        _count: true,
        _sum: { amountCents: true },
      }),
      // One row per identified buyer (count + first/last), not per sale.
      this.m.saleRecord.groupBy({
        by: ['contactId'],
        where: { ...where, status: 'PAID', contactId: { not: null } },
        _count: true,
        _min: { occurredAt: true },
        _max: { occurredAt: true },
      }),
    ]);
    return {
      salesByStatus: Object.fromEntries(
        byStatus.map((r) => [
          r.status,
          { count: r._count, amountCents: r._sum.amountCents ?? 0 },
        ]),
      ),
      buyers: buyerRows
        .filter((r) => r._min.occurredAt && r._max.occurredAt)
        .map((r) => ({
          purchases: r._count,
          firstAt: r._min.occurredAt!,
          lastAt: r._max.occurredAt!,
        })),
    };
  }

  /**
   * Exact panel aggregates for one brand (audit 2026-12-28, commerce H4):
   * SQL count/sum/groupBy instead of metrics over capped list samples
   * (500 contacts / 2,000 sales / 5,000 events) presented as totals.
   */
  async panelAggregates(org: string, brand: string) {
    const where = { organizationId: org, brandId: brand };
    const [
      byStage,
      consented,
      byIntent,
      sales,
      pageCount,
      eventsByKind,
      experimentsTotal,
      experimentsRunning,
    ] = await Promise.all([
      this.m.crmContact.groupBy({ by: ['stage'], where, _count: true }),
      this.m.crmContact.count({
        where: { ...where, consentStatus: 'GRANTED' },
      }),
      this.m.crmInteraction.groupBy({ by: ['intent'], where, _count: true }),
      this.salesAggregates(org, brand),
      this.m.salesPage.count({ where }),
      this.m.salesPageEvent.groupBy({
        by: ['kind'],
        where: {
          organizationId: org,
          page: { organizationId: org, brandId: brand },
        },
        _count: true,
      }),
      this.m.abExperiment.count({ where }),
      this.m.abExperiment.count({ where: { ...where, status: 'RUNNING' } }),
    ]);
    return {
      contactsByStage: Object.fromEntries(
        byStage.map((r) => [r.stage, r._count]),
      ),
      consented,
      interactionsByIntent: Object.fromEntries(
        byIntent.map((r) => [r.intent, r._count]),
      ),
      salesByStatus: sales.salesByStatus,
      buyers: sales.buyers,
      pageEventsByKind: pageCount
        ? Object.fromEntries(eventsByKind.map((r) => [r.kind, r._count]))
        : null,
      experiments: { total: experimentsTotal, running: experimentsRunning },
    };
  }

  /**
   * Agency overview rows for ALL brands in 4 groupBy queries total (audit
   * M8), instead of 4 sequential queries per brand (up to 100 brands).
   * Same exact aggregates brandCounts produced per brand; brands with no
   * rows simply have no group and default to zero/empty.
   */
  async agencyCounts(org: string, brandIds: string[]) {
    const empty = () => ({
      contactCount: 0,
      openInteractions: 0,
      sales: {
        salesByStatus: {} as Record<
          string,
          { count: number; amountCents: number }
        >,
        buyers: [] as { purchases: number; firstAt: Date; lastAt: Date }[],
      },
    });
    const byBrand = new Map(brandIds.map((id) => [id, empty()]));
    if (!brandIds.length) return byBrand;
    const where = { organizationId: org, brandId: { in: brandIds } };
    const [contacts, open, byStatus, buyerRows] = await Promise.all([
      this.m.crmContact.groupBy({ by: ['brandId'], where, _count: true }),
      this.m.crmInteraction.groupBy({
        by: ['brandId'],
        where: { ...where, status: 'OPEN' },
        _count: true,
      }),
      this.m.saleRecord.groupBy({
        by: ['brandId', 'status'],
        where,
        _count: true,
        _sum: { amountCents: true },
      }),
      this.m.saleRecord.groupBy({
        by: ['brandId', 'contactId'],
        where: { ...where, status: 'PAID', contactId: { not: null } },
        _count: true,
        _min: { occurredAt: true },
        _max: { occurredAt: true },
      }),
    ]);
    for (const r of contacts) byBrand.get(r.brandId)!.contactCount = r._count;
    for (const r of open) byBrand.get(r.brandId)!.openInteractions = r._count;
    for (const r of byStatus)
      byBrand.get(r.brandId)!.sales.salesByStatus[r.status] = {
        count: r._count,
        amountCents: r._sum.amountCents ?? 0,
      };
    for (const r of buyerRows)
      if (r._min.occurredAt && r._max.occurredAt)
        byBrand
          .get(r.brandId)!
          .sales.buyers.push({
            purchases: r._count,
            firstAt: r._min.occurredAt,
            lastAt: r._max.occurredAt,
          });
    return byBrand;
  }
}
