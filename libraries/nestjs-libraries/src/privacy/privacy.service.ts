import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { AuthService } from '@postmill-ai/helpers/auth/auth.service';
import {
  buildErasurePlan, checkErasureRequest, CURRENT_CONSENT_VERSIONS, evaluateConsents,
  planTombstoneReapply, structuredLog, validateConsentChange, type ErasureScope,
  type TombstoneLike,
} from '@postmill-ai/helpers/organicat/privacy-observability';
import { PrismaService } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';
import { DeletionService } from '@postmill-ai/nestjs-libraries/database/prisma/users/deletion.service';
import { completeTombstone, hashIp, tombstoneHash, writeTombstone } from './tombstone';

/**
 * F9-03 privacy surface: versioned consents, erasure with identity/scope
 * verification on top of the existing DeletionService (database/media/queue
 * teardown), and the tombstone list used to reapply erasures after a backup
 * restore. Export stays in DataExportService / OrgPortabilityService.
 */
@Injectable()
export class PrivacyService {
  private readonly _logger = new Logger(PrivacyService.name);
  constructor(
    private readonly _prisma: PrismaService,
    private readonly _deletion: DeletionService
  ) {}

  async consents(userId: string) {
    const [records, user] = await Promise.all([
      (this._prisma as any).consentRecord.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { purpose: true, documentVersion: true, status: true, source: true, createdAt: true },
      }),
      this._prisma.user.findUnique({
        where: { id: userId },
        select: { tosAcceptedAt: true, tosVersion: true },
      }),
    ]);
    // Legacy single-field acceptance (pre-F9-03) counts as an old-version
    // grant, so those users are asked to re-accept the current documents.
    const effective = [...records];
    if (!records.some((r: any) => r.purpose === 'TERMOS') && user?.tosAcceptedAt) {
      effective.push({
        purpose: 'TERMOS',
        documentVersion: user.tosVersion || 'legado',
        status: 'GRANTED',
        source: 'legado',
        createdAt: user.tosAcceptedAt,
      });
    }
    return { ...evaluateConsents(effective), history: effective };
  }

  async recordConsent(input: {
    userId: string;
    organizationId?: string | null;
    purpose: string;
    status: string;
    source?: string;
    ip?: string;
    userAgent?: string;
  }) {
    const check = validateConsentChange(input.purpose, input.status);
    if (check.ok === false) throw new BadRequestException(check.error);
    const record = await (this._prisma as any).consentRecord.create({
      data: {
        userId: input.userId,
        organizationId: input.organizationId ?? null,
        purpose: check.purpose,
        documentVersion: CURRENT_CONSENT_VERSIONS[check.purpose],
        status: check.status,
        source: (input.source || 'app').slice(0, 40),
        ipHash: hashIp(input.ip),
        userAgent: input.userAgent?.slice(0, 300) ?? null,
      },
      select: { id: true, purpose: true, documentVersion: true, status: true, createdAt: true },
    });
    this._logger.log(structuredLog({
      level: 'info', event: 'privacidade.consentimento',
      fields: { userId: input.userId, purpose: check.purpose, status: check.status, version: record.documentVersion },
    }));
    return { record, ...(await this.consents(input.userId)) };
  }

  erasurePlan(scope: ErasureScope) {
    return buildErasurePlan(scope);
  }

  async requestErasure(input: {
    actorId: string;
    organizationId: string;
    scope: ErasureScope;
    confirmation?: string;
    password?: string;
    emailConfirmation?: string;
    impersonating?: boolean;
    correlationId?: string;
  }) {
    const actor = await this._prisma.user.findUnique({
      where: { id: input.actorId },
      select: { id: true, email: true, password: true },
    });
    if (!actor) throw new ForbiddenException('Titular não encontrado.');
    // Step-up: password when the account has one; passwordless (OAuth)
    // accounts re-type their e-mail plus the confirmation phrase.
    const reauthenticated = actor.password
      ? !!input.password && AuthService.comparePassword(input.password, actor.password)
      : !!input.emailConfirmation &&
        input.emailConfirmation.trim().toLowerCase() === actor.email.toLowerCase();

    let actorOrgRole: string | null = null;
    if (input.scope === 'ORGANIZACAO') {
      const membership = await this._prisma.userOrganization.findFirst({
        where: { userId: input.actorId, organizationId: input.organizationId, disabled: false },
        select: { roleRef: { select: { key: true } } },
      });
      actorOrgRole = membership?.roleRef?.key ?? null;
    }
    const check = checkErasureRequest({
      scope: input.scope,
      actorId: input.actorId,
      subjectUserId: input.actorId,
      actorOrgRole,
      impersonating: input.impersonating,
      confirmation: input.confirmation,
      reauthenticated,
    });
    if (check.ok === false) throw new ForbiddenException(check.error);

    const subjectType = input.scope === 'CONTA' ? 'USER' : 'ORGANIZATION';
    const subjectId = input.scope === 'CONTA' ? input.actorId : input.organizationId;
    const tombstoned = await writeTombstone(this._prisma, subjectType, subjectId, input.scope, this._logger);
    if (input.scope === 'CONTA') await this._deletion.deleteUser(input.actorId);
    else await this._deletion.deleteOrganization(input.organizationId, { userId: input.actorId });
    await completeTombstone(this._prisma, subjectType, subjectId);
    this._logger.log(structuredLog({
      level: 'warn', event: 'privacidade.exclusao.concluida', correlationId: input.correlationId,
      fields: { scope: input.scope, tombstone: tombstoned },
    }));
    return { success: true, scope: input.scope, tombstone: tombstoned, plan: buildErasurePlan(input.scope) };
  }

  /** Operator export of the tombstone list — keep it OUTSIDE the backup. */
  async exportTombstones() {
    const rows = await (this._prisma as any).erasureTombstone.findMany({
      orderBy: { requestedAt: 'asc' },
      select: { subjectType: true, subjectHash: true, scope: true, status: true, requestedAt: true, deletedAt: true },
    });
    return {
      exportedAt: new Date().toISOString(),
      schema: 'organicat.erasure-tombstones.v1',
      note: 'Guarde fora do backup. Após restaurar um backup anterior às exclusões, reaplique esta lista (POST /privacy/tombstones/reapply) antes de reabrir o serviço.',
      tombstones: rows,
    };
  }

  /**
   * Reapply erasures after a restore. Matching is by salted hash, so present
   * subjects are found by hashing current ids (beta scale; ids only). Safe to
   * run repeatedly: absent subjects are reported, never an error.
   */
  async reapplyTombstones(list: TombstoneLike[], correlationId?: string) {
    const [users, orgs] = await Promise.all([
      this._prisma.user.findMany({ select: { id: true } }),
      this._prisma.organization.findMany({ select: { id: true } }),
    ]);
    const idByHash = new Map<string, { type: 'USER' | 'ORGANIZATION'; id: string }>();
    for (const u of users) idByHash.set(tombstoneHash('USER', u.id), { type: 'USER', id: u.id });
    for (const o of orgs) idByHash.set(tombstoneHash('ORGANIZATION', o.id), { type: 'ORGANIZATION', id: o.id });
    const plan = planTombstoneReapply(list, [...idByHash.keys()]);
    const erasedAgain: string[] = [];
    for (const tombstone of plan.toEraseAgain) {
      const subject = idByHash.get(tombstone.subjectHash);
      if (!subject) continue;
      await writeTombstone(this._prisma, subject.type, subject.id, subject.type === 'USER' ? 'CONTA' : 'ORGANIZACAO', this._logger);
      if (subject.type === 'USER') await this._deletion.deleteUser(subject.id);
      else await this._deletion.deleteOrganization(subject.id);
      await completeTombstone(this._prisma, subject.type, subject.id, 'REAPPLIED');
      erasedAgain.push(tombstone.subjectHash);
    }
    this._logger.log(structuredLog({
      level: 'warn', event: 'privacidade.tombstone.reaplicado', correlationId,
      fields: { reaplicados: erasedAgain.length, jaAusentes: plan.alreadyAbsent.length },
    }));
    return {
      reaplicados: erasedAgain.length,
      jaAusentes: plan.alreadyAbsent.length,
      hashesReaplicados: erasedAgain,
    };
  }
}
