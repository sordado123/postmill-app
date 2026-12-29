import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaRepository, PrismaTransaction } from '../prisma.service';
import type { Prisma } from '@prisma/client';

/**
 * Total observation storage cap per brand (audit channels M4). Imports used
 * to accept 100/call with no accumulated limit, so storage grew unbounded.
 * 5,000 = 50 sources (the source cap) × 100, well above the 500-row
 * workspace sample; hitting it is reported via `capped`/`truncated`, never
 * silent.
 */
export const RESEARCH_OBSERVATION_CAP_PER_BRAND = 5000;
export const RESEARCH_WORKSPACE_CAPS = { sources: 50, observations: 500, ideas: 1000, slots: 366 } as const;

@Injectable()
export class ResearchRepository {
  approvedForPilot(organizationId: string, brandId: string, localDate: string, campaignId: string | null) {
    return this.db.model.researchStrategySlot.findFirst({
      where: { organizationId, brandId, localDate, campaignId, status: 'APPROVED' },
      select: { id: true, revision: true, title: true },
    });
  }
  productionSlot(organizationId: string, brandId: string, id: string) {
    // M3: only an APPROVED pauta may enter production (PLANNED included
    // before); staleness is re-checked by the service against the brand.
    return this.db.model.researchStrategySlot.findFirst({ where: { id, organizationId, brandId, status: 'APPROVED' } });
  }
  slot(organizationId: string, brandId: string, id: string) {
    return this.db.model.researchStrategySlot.findFirst({ where: { id, organizationId, brandId } });
  }
  // M4: exact lookups by id for reference validation, instead of the capped
  // workspace sample (a reference outside the 500-row window used to read
  // as "source unavailable").
  observationsByIds(organizationId: string, brandId: string, ids: string[]) {
    return this.db.model.researchObservation.findMany({ where: { id: { in: [...new Set(ids)] }, organizationId, brandId, enabled: true }, include: { source: true } });
  }
  slotsInRange(organizationId: string, brandId: string, localDates: string[]) {
    return this.db.model.researchStrategySlot.findMany({ where: { organizationId, brandId, localDate: { in: localDates } } });
  }
  productionReferences(organizationId: string, brandId: string, ids: string[]) {
    return this.db.model.researchObservation.findMany({ where: { id: { in: ids }, organizationId, brandId, enabled: true }, include: { source: true } });
  }

  constructor(private db: PrismaRepository<'researchSource' | 'researchObservation' | 'researchIdea' | 'researchStrategy' | 'researchStrategySlot'>, private transaction: PrismaTransaction) {}
  private locked<T>(org: string, brand: string, work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.transaction.model.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "AIBrandProfile" WHERE id=${brand} AND "organizationId"=${org} FOR UPDATE`;
      return work(tx);
    }, { timeout: 15000 });
  }
  calendar(org: string,brand: string) {
    return this.db.model.researchStrategySlot.findMany({where:{organizationId:org,brandId:brand,status:{not:'DISMISSED'},plannedAt:{gte:new Date(Date.now()-86400000),lte:new Date(Date.now()+31*86400000)}},orderBy:{plannedAt:'asc'},take:32,
      select:{id:true,plannedAt:true,title:true,status:true,pinned:true,contextRevision:true}});
  }
  async workspace(org: string, brand: string) {
    const where = { organizationId: org, brandId: brand };
    const slotWhere = { ...where, plannedAt: { gte: new Date(Date.now()-31*86400000) } };
    const [sources, observations, ideas, strategy, slots, totals] = await Promise.all([
      this.db.model.researchSource.findMany({ where, orderBy: { createdAt: 'desc' }, take: RESEARCH_WORKSPACE_CAPS.sources }),
      this.db.model.researchObservation.findMany({ where: { ...where, enabled: true }, orderBy: { measuredAt: 'desc' }, take: RESEARCH_WORKSPACE_CAPS.observations }),
      this.db.model.researchIdea.findMany({ where, orderBy: { updatedAt: 'desc' }, take: RESEARCH_WORKSPACE_CAPS.ideas }),
      this.db.model.researchStrategy.findUnique({ where: { organizationId_brandId: where } }),
      this.db.model.researchStrategySlot.findMany({ where: slotWhere, orderBy: { plannedAt: 'asc' }, take: RESEARCH_WORKSPACE_CAPS.slots }),
      // Exact totals behind the capped lists so truncation is flagged, not
      // silent (M4): a reference outside the window must not read as
      // "source unavailable" without the caller knowing the list is partial.
      Promise.all([
        this.db.model.researchSource.count({ where }),
        this.db.model.researchObservation.count({ where: { ...where, enabled: true } }),
        this.db.model.researchIdea.count({ where }),
        this.db.model.researchStrategySlot.count({ where: slotWhere }),
      ]).then(([sources, observations, ideas, slots]) => ({ sources, observations, ideas, slots })),
    ]);
    return [sources, observations, ideas, strategy, slots, totals] as const;
  }
  source(org: string, brand: string, id: string) { return this.db.model.researchSource.findFirst({ where: { id, organizationId: org, brandId: brand } }); }
  createSource(org: string, brand: string, data: any) {
    return this.locked(org, brand, async tx => {
      const existing=await tx.researchSource.findUnique({ where: { organizationId_brandId_targetKey: { organizationId: org, brandId: brand, targetKey: data.targetKey } } });
      if(existing) {
        // B9: re-collecting the own library reactivates its source (the
        // caller explicitly asked to use it again); other sources keep
        // their stored policy untouched on re-create.
        if(data.kind==='OWN' && (!existing.enabled || !existing.authorized || existing.rights==='UNVERIFIED')) {
          return tx.researchSource.update({ where: { id: existing.id },
            data: { enabled: true, authorized: true, rights: 'OWNED', permissionExpiresAt: null, revision: { increment: 1 } } });
        }
        return existing;
      }
      if(await tx.researchSource.count({ where: { organizationId: org, brandId: brand } })>=50) throw new BadRequestException('Limite de 50 fontes por marca.');
      return tx.researchSource.create({ data: { ...data, organizationId: org, brandId: brand } });
    });
  }
  async updateSource(org: string, brand: string, id: string, revision: number, data: any) {
    return this.locked(org,brand,async tx=>{
      const updated=await tx.researchSource.updateMany({ where:{id,organizationId:org,brandId:brand,revision},data:{...data,revision:{increment:1}} });
      if(!updated.count)throw new ConflictException('A fonte mudou. Recarregue antes de salvar.');
      return tx.researchSource.findFirst({where:{id,organizationId:org,brandId:brand}});
    });
  }
  recordCollection(org: string, brand: string, id: string, error: string | null) {
    return this.db.model.researchSource.updateMany({ where: { id, organizationId: org, brandId: brand }, data: { lastCollectedAt: new Date(), lastErrorCode: error } });
  }
  importObservations(org: string, brand: string, sourceId: string, data: any[]) {
    return this.locked(org, brand, async tx => {
      const source=await tx.researchSource.findFirst({ where: { id: sourceId, organizationId: org, brandId: brand, enabled: true, authorized: true, rights: { not: 'UNVERIFIED' } } });
      if(!source || source.permissionExpiresAt && source.permissionExpiresAt<=new Date()) throw new BadRequestException('A fonte não tem uma autorização vigente.');
      // Total cap per brand (M4), enforced inside the brand lock so
      // concurrent imports cannot overshoot it. Duplicates (already stored
      // or repeated in the batch, by the source+externalId+window+measuredAt
      // unique key) never consume cap room and are reported separately from
      // rows refused by the cap (`capped`), so a full brand re-importing
      // known rows still reads as duplicates, not truncation.
      const keyOf=(row:any)=>row.externalId+'|'+(row.windowHours??0)+'|'+new Date(row.measuredAt).getTime();
      const existing=await tx.researchObservation.findMany({
        where: { sourceId, externalId: { in: [...new Set(data.map(row=>row.externalId))] } },
        select: { externalId: true, windowHours: true, measuredAt: true },
      });
      const known=new Set(existing.map(keyOf));
      const fresh:any[]=[];
      for(const row of data){ const key=keyOf(row); if(known.has(key)) continue; known.add(key); fresh.push(row); }
      const total=await tx.researchObservation.count({ where: { organizationId: org, brandId: brand } });
      const room=Math.max(0, RESEARCH_OBSERVATION_CAP_PER_BRAND-total);
      const toInsert=fresh.slice(0, room);
      const capped=fresh.length-toInsert.length;
      const result=toInsert.length
        ? await tx.researchObservation.createMany({ data: toInsert.map(row=>({ ...row, organizationId: org, brandId: brand, sourceId })), skipDuplicates: true })
        : { count: 0 };
      return {
        inserted: result.count,
        duplicates: data.length-fresh.length+(toInsert.length-result.count),
        capped, truncated: capped>0,
        cap: RESEARCH_OBSERVATION_CAP_PER_BRAND, total: total+result.count,
      };
    });
  }
  async createIdea(org: string, brand: string, data: any) {
    return this.locked(org,brand,async tx=>{
      if(await tx.researchIdea.count({ where: { organizationId: org, brandId: brand } })>=1000) throw new BadRequestException('Limite de 1.000 ideias por marca.');
      return tx.researchIdea.upsert({ where: { organizationId_brandId_fingerprint: { organizationId: org, brandId: brand, fingerprint: data.fingerprint } }, update: {}, create: { ...data, organizationId: org, brandId: brand } });
    });
  }
  idea(org: string,brand: string,id: string) { return this.db.model.researchIdea.findFirst({ where: { id, organizationId: org, brandId: brand } }); }
  async updateIdea(org: string,brand: string,id: string,revision: number,data: any) {
    const result=await this.db.model.researchIdea.updateMany({ where: { id, organizationId: org, brandId: brand, revision }, data: { ...data, revision: { increment: 1 } } });
    if(!result.count) throw new ConflictException('A ideia mudou. Recarregue antes de continuar.');
    return this.idea(org,brand,id);
  }
  saveStrategy(org: string,brand: string,revision: number,settings: any) {
    return this.locked(org,brand,async tx=>{
      const current=await tx.researchStrategy.findUnique({ where: { organizationId_brandId: { organizationId: org,brandId: brand } } });
      if((current?.revision || 0)!==revision) throw new ConflictException('A estratégia mudou. Recarregue antes de salvar.');
      return current ? tx.researchStrategy.update({ where: { id: current.id }, data: { settings, revision: { increment: 1 } } })
        : tx.researchStrategy.create({ data: { organizationId: org,brandId: brand,settings,revision: 1 } });
    });
  }
  generateSlots(org: string,brand: string,revision: number,slots: any[]) {
    return this.locked(org,brand,async tx=>{
      const strategy=await tx.researchStrategy.findUnique({ where: { organizationId_brandId: { organizationId: org,brandId: brand } } });
      if(!strategy || strategy.revision!==revision) throw new ConflictException('Salve ou recarregue a estratégia antes de planejar.');
      const references=[...new Set(slots.flatMap(slot=>slot.observationIds as string[]))];
      if(references.length){
        const valid=await tx.researchObservation.count({where:{id:{in:references},organizationId:org,brandId:brand,enabled:true,source:{enabled:true,authorized:true,rights:{not:'UNVERIFIED'},OR:[{permissionExpiresAt:null},{permissionExpiresAt:{gt:new Date()}}]}}});
        if(valid!==references.length)throw new ConflictException('Uma fonte mudou durante o planejamento. Recarregue e confira as permissões.');
      }
      let created=0,updated=0,preserved=0;
      for(const slot of slots){
        const existing=await tx.researchStrategySlot.findUnique({ where: { strategyId_localDate: { strategyId: strategy.id,localDate: slot.localDate } } });
        if(existing && (existing.pinned || existing.origin==='MANUAL' || existing.status!=='PLANNED')) { preserved++;continue; }
        if(existing){ await tx.researchStrategySlot.update({ where: { id: existing.id },data: { ...slot,revision: { increment: 1 } } });updated++; }
        else{ await tx.researchStrategySlot.create({ data: { ...slot, strategyId: strategy.id,organizationId: org,brandId: brand } });created++; }
      }
      await tx.researchStrategy.update({ where: { id: strategy.id }, data: { revision: { increment: 1 } } });
      return { created,updated,preserved };
    });
  }
  async updateSlot(org: string,brand: string,id: string,revision: number,data: any){
    return this.locked(org,brand,async tx=>{
      const result=await tx.researchStrategySlot.updateMany({ where: { id,organizationId: org,brandId: brand,revision },data: { ...data,revision: { increment: 1 } } });
      if(!result.count) throw new ConflictException('A pauta mudou. Recarregue antes de salvar.');
      await tx.researchStrategy.updateMany({ where: { organizationId: org,brandId: brand },data: { revision: { increment: 1 } } });
      return { saved: true };
    });
  }
}
