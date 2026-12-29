import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
import { z } from 'zod';
import { assetSchema, projectSchema, recipeSchema, defaultProductionRecipe, emptyProductionScene, ProductionProjectData, productionFormats } from '@postmill-ai/helpers/organicat/production';
import { ProductionRepository } from '../database/prisma/production/production.repository';
import { BrandsService } from '../brands/brands.service';
import { FileService } from '../database/prisma/file/file.service';
import { DesignService } from '../database/prisma/design/design.service';
import { StorageService } from '../database/prisma/storage/storage.service';
import { PostsService } from '../database/prisma/posts/posts.service';
import { RolesService } from '../database/prisma/roles/roles.service';
import { DesignerDocService } from '../media/designer-doc/designer-doc.service';
import { DesignRenderService } from '../media/design-render/design-render.service';
import { VideoRenderService } from '../media/design-render/video-render.service';
import { AiMediaService } from '../ai/governance/media.service';
import { ResearchService } from '../research/research.service';
import { collectDocFileIds, collectDocMediaRefs } from '../media/designer-doc/doc-file-refs';
import { productionDocument, ProductionFile, ProductionFormat } from './production-document';

const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
// H3: thrown by a once() callback when the failure happened before any side
// effect (or partial artifacts were fully cleaned up), so the claim can be
// released and retried after fixing the cause (quota, configuration, ...).
export class ProductionNotSentError extends Error {
  constructor(public cause: unknown) { super('Operação não enviada.'); }
}
const fileKind = (file: { name: string; path: string; type: string }): ProductionFile['kind'] =>
  /\.(mp3|wav|m4a|ogg|aac|flac)(\?|$)/i.test(file.name + '?' + file.path) || file.type.startsWith('audio') ? 'audio' :
  /\.(mp4|mov|webm|mkv|m4v)(\?|$)/i.test(file.name + ' ' + file.path) || file.type.startsWith('video') ? 'video' : 'image';

@Injectable()
export class ProductionService {
  constructor(private repo: ProductionRepository, private brands: BrandsService, private files: FileService,
    private designs: DesignService, private docs: DesignerDocService, private images: DesignRenderService,
    private storage: StorageService, private posts: PostsService, private roles: RolesService,
    private research: ResearchService, @Optional() private video?: VideoRenderService, @Optional() private media?: AiMediaService) {}
  private parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new BadRequestException({ message: 'Confira os campos de produção.', issues: result.error.issues.map(i => ({ path: i.path, message: i.message })) });
    return result.data;
  }
  async permission(org: string, user: { id: string; isSuperAdmin?: boolean }, action: string, resource = 'media') {
    if (user.isSuperAdmin) return;
    const effective = await this.roles.getEffectivePermissions(org, user.id);
    if (!effective?.permissions.some(p => p === resource + ':manage' || p === resource + ':' + action)) throw new ForbiddenException('Sem permissão para esta operação.');
  }
  private async brand(org: string, brand: string, write = false) {
    return write ? this.brands.getBrandStrict(org, brand) : this.brands.getBrandOwnedStrict(org, brand);
  }
  private async project(org: string, brand: string, id: string, revision?: number, active = false) {
    await this.brand(org, brand, active);
    const row = await this.repo.project(org, brand, id);
    if (!row) throw new NotFoundException('Peça não encontrada.');
    if (revision !== undefined && row.revision !== revision) throw new ConflictException('A peça mudou. Recarregue.');
    if (active && row.status === 'PAUSED') throw new ConflictException('Retome a peça antes de produzir.');
    return row;
  }
  approvedForPilot(org: string, brand: string, date: string, campaign: string | null) {
    return this.research.approvedForPilot(org, brand, date, campaign);
  }
  pilotBrief(org: string, brand: string, id: string, revision: number, campaignId: string | null) {
    return this.research.productionBrief(org, brand, id, { revision, campaignId });
  }
  async automationRecipe(org: string, brand: string, id: string) {
    await this.brand(org, brand);
    const recipe = await this.repo.recipeForPilot(org, brand, id);
    if (!recipe) throw new NotFoundException('Receita indisponível.');
    return this.parse(recipeSchema, recipe.data);
  }
  automationProject(org: string, brand: string, id: string) { return this.project(org, brand, id); }
  // M7: pilot assetIds are validated against the brand rights registry at
  // save time (licensed + unexpired + file available), not at build time.
  async automationAssets(org: string, brand: string, ids: string[]) {
    await this.brand(org, brand);
    const { files } = await this.licensed(org, brand, ids);
    for (const file of files.values()) if (file.kind === 'audio') throw new BadRequestException('Os visuais do piloto devem ser imagem ou vídeo, não áudio.');
    return [...files.keys()];
  }
  automationView(org: string, brand: string, id: string, output: string) { return this.snapshot(org, brand, id, output); }
  async automationArtifacts(org: string, brand: string, id: string, outputId: string) {
    const s = await this.snapshot(org, brand, id, outputId, true);
    if (s.output.approvedHash !== s.hash || s.output.renderHash !== s.hash) throw new ConflictException('A exportação mudou ou ainda não foi aprovada.');
    let ids = s.output.artifactIds as string[];
    if (s.output.jobId) {
      const job = await this.video?.getJob(org, s.output.jobId);
      if (job?.status === 'failed') throw new BadRequestException('Render falhou. Revise no estúdio.');
      if (job?.status !== 'completed' || !job.artifactUrl) return null;
      const file = await this.files.getFileByPath(org, job.artifactUrl);
      if (!file) return null;
      ids = [file.id];
    }
    for (const id of ids) await this.files.assertFileAvailable(org, id);
    return { fileIds: ids, caption: s.output.format === 'TEXT' ? [s.data.hook, ...s.data.scenes.map(scene => scene.text || scene.narration), s.data.caption].filter(Boolean).join('\n\n') : s.data.caption, fingerprint: s.hash };
  }
  async workspace(org: string, brand: string, user: { id: string; isSuperAdmin?: boolean }) {
    await this.brand(org, brand); await this.permission(org, user, 'read');
    const [recipes, projects, assets] = await this.repo.workspace(org, brand);
    const records = await this.files.getFileRecordsByIds(org, assets.map(a => a.fileId));
    const byId = new Map(records.map(f => [f.id, f]));
    // M7: one corrupt/legacy JSON row must not 400 the whole workspace.
    // Invalid rows are flagged and replaced with a safe placeholder so the
    // rest of the studio stays usable; costs count them as unknown.
    const safeProject = (row: any) => {
      const parsed = projectSchema.safeParse(row.data);
      if (parsed.success) return { row: { ...row, data: parsed.data }, invalid: false };
      return { row: { ...row, data: { title: 'Peça com dados inválidos', goal: '', hook: '', caption: '', sources: '', recipe: defaultProductionRecipe, scenes: [emptyProductionScene('scene-1')] }, invalid: true }, invalid: true };
    };
    const safeRecipes = recipes.map((row: any) => {
      const parsed = recipeSchema.safeParse(row.data);
      return parsed.success ? { ...row, data: parsed.data } : { ...row, data: { ...defaultProductionRecipe, name: 'Receita com dados inválidos' }, invalid: true };
    });
    const safeProjects = projects.map(safeProject);
    return { recipes: safeRecipes, projects: safeProjects.map(p => p.row), assets: assets.map(a => {
      const file = byId.get(a.fileId); const parsed = assetSchema.safeParse(a.data);
      const rights = parsed.success ? parsed.data : null;
      const usable = !!file && !file.deletedAt && !file.purgeClaimedAt && !!rights?.active && (!rights.expiresAt || new Date(rights.expiresAt) > new Date());
      return { ...a, ...(rights ? {} : { invalid: true, data: { fileId: a.fileId, rights: 'OWNED', note: 'Licença com dados inválidos', expiresAt: null, active: false } }), usable, file: file && !file.deletedAt ? { id: file.id, name: file.originalName || file.name, path: file.path, kind: fileKind(file) } : null };
    }), limits: { seconds: 180, batch: 30, projects: 300 }, costs: { currency: 'BRL', basis: 'USER_ESTIMATE_PER_PIECE', knownCents: safeProjects.reduce((sum, p) => sum + (!p.invalid && p.row.data.recipe.estimatedCostCents || 0), 0), unknownItems: safeProjects.filter(p => p.invalid || p.row.data.recipe.estimatedCostCents === null).length } };
  }
  async saveRecipe(org: string, brand: string, input: unknown, id?: string, revision = 0) {
    await this.brand(org, brand, true); return this.repo.recipe(org, brand, this.parse(recipeSchema, input), id, revision);
  }
  async create(org: string, brand: string, user: string, key: string, items: unknown[], slotId?: string, pilot?: { revision: number; campaignId: string | null }) {
    await this.brand(org, brand, true);
    const data = items.map(i => this.parse(projectSchema, i));
    if (slotId) {
      if (data.length !== 1) throw new BadRequestException('Importe uma pauta por vez.');
      const brief = await this.research.productionBrief(org, brand, slotId, pilot);
      data[0] = { ...data[0], title: brief.title, goal: brief.goal, hook: pilot ? data[0].hook : brief.hypothesis, sources: pilot ? data[0].sources : brief.provenance };
    }
    return this.repo.createBatch(org, brand, user, key, data, slotId);
  }
  async update(org: string, brand: string, id: string, revision: number, input: unknown) {
    const current = await this.project(org, brand, id, revision);
    await this.brand(org, brand, true);
    if (current.status === 'PAUSED') throw new ConflictException('Retome a peça antes de editar.');
    return this.repo.update(org, brand, id, revision, this.parse(projectSchema, input));
  }
  async status(org: string, brand: string, id: string, revision: number, status: 'PAUSED' | 'DRAFT') {
    await this.project(org, brand, id, revision); await this.brand(org, brand, true);
    const result = await this.repo.status(org, brand, id, revision, status);
    if (!result.count) throw new ConflictException('A peça mudou. Recarregue.');
    return { status, note: 'Operações já enviadas continuam no provedor; a pausa bloqueia novas operações.' };
  }
  async asset(org: string, brand: string, revision: number, input: unknown) {
    await this.brand(org, brand, true); const data = this.parse(assetSchema, input);
    await this.files.assertFileAvailable(org, data.fileId);
    return this.repo.asset(org, brand, data.fileId, revision, data);
  }
  private async licensed(org: string, brand: string, ids: string[]) {
    const unique = [...new Set(ids)];
    const assets = await this.repo.assets(org, brand, unique);
    const records = await this.files.getFileRecordsByIds(org, unique);
    const map = new Map<string, ProductionFile>();
    const assetById = new Map(assets.map(a => [a.fileId, a])), recordById = new Map(records.map(f => [f.id, f]));
    for (const id of unique) {
      const asset = assetById.get(id), file = recordById.get(id);
      const rights = asset ? this.parse(assetSchema, asset.data) : null;
      if (!file || file.deletedAt || file.purgeClaimedAt || !rights?.active || rights.expiresAt && new Date(rights.expiresAt) <= new Date()) throw new BadRequestException('Um material está indisponível ou sem licença vigente. Substitua a cena ou confira o acervo.');
      map.set(id, { id, path: file.path, kind: fileKind(file) });
    }
    return { files: map, rights: assets.map(a => ({ id: a.id, revision: a.revision, data: a.data })).sort((a, b) => a.id.localeCompare(b.id)) };
  }
  private async sceneFiles(org: string, brand: string, data: ProductionProjectData) {
    const result = await this.licensed(org, brand, data.scenes.flatMap(s => [s.visualId, s.audioId].filter((id): id is string => !!id)));
    for (const scene of data.scenes) {
      if (scene.visualId && result.files.get(scene.visualId)?.kind === 'audio' || scene.audioId && result.files.get(scene.audioId)?.kind !== 'audio') throw new BadRequestException('Selecione uma imagem/vídeo para o visual e um áudio para a narração.');
    }
    return result;
  }
  private async once(projectId: string, key: string, run: () => Promise<any>, retrySafe = false) {
    const claim = await this.repo.claim(projectId, key, retrySafe);
    if (!claim.claimed) {
      if (claim.task.status === 'DONE') return claim.task.result;
      throw new ConflictException(claim.task.status === 'RUNNING'
        ? 'Operação em andamento. Aguarde e confira o histórico antes de repetir.'
        : 'Operação com resultado incerto. Confira o provedor e o acervo; se nada foi gerado, reabra a operação no histórico da peça.');
    }
    const heartbeat = setInterval(() => { void this.repo.touchTask(claim.task.id).catch(() => undefined); }, 60000);
    heartbeat.unref?.();
    try {
      const result = await run();
      const done = await this.repo.task(claim.task.id, 'DONE', JSON.parse(JSON.stringify(result)));
      if (!done.count) throw new ConflictException('A operação foi reaberta durante a execução. Confira o histórico antes de repetir.');
      return result;
    } catch (error) {
      if (error instanceof ProductionNotSentError) {
        await this.repo.task(claim.task.id, 'RELEASED').catch(() => undefined);
        throw error.cause;
      }
      await this.repo.task(claim.task.id, 'UNKNOWN').catch(() => undefined);
      throw error;
    } finally { clearInterval(heartbeat); }
  }
  async resetTask(org: string, brand: string, id: string, taskId: string, note: string, user: string) {
    await this.project(org, brand, id);
    const task = await this.repo.resetTask(org, brand, id, taskId, user, note);
    if (!task) throw new NotFoundException('Operação não encontrada no histórico desta peça.');
    return { reset: true, taskId: task.id, key: task.key, attempts: task.attempts };
  }
  async build(org: string, brand: string, id: string, revision: number, format: ProductionFormat, user: string) {
    const row = await this.project(org, brand, id, revision, true), data = this.parse(projectSchema, row.data);
    if (row.sourceSlotId) await this.research.productionBrief(org, brand, row.sourceSlotId);
    const { files } = await this.sceneFiles(org, brand, data);
    const output = await this.repo.output(id, revision, format);
    if (output.designId || format === 'TEXT') return output;
    const doc = this.docs.validateStrict(productionDocument(brand, data, format, files));
    return this.once(id, 'build:' + revision + ':' + format, async () => {
      let design;
      try { design = await this.designs.createDesign(org, user, { name: data.title + ' · ' + format, doc }); }
      catch (error) {
        // Validation/permission rejections happen before anything is
        // persisted; release the claim so fixing the cause unblocks build.
        const status = (error as any)?.getStatus?.();
        if (status >= 400 && status < 500) throw new ProductionNotSentError(error);
        throw error;
      }
      return this.repo.saveOutput(output.id, { designId: design.id });
    });
  }
  private async snapshot(org: string, brand: string, id: string, outputId: string, active = false) {
    const project = await this.project(org, brand, id, undefined, active), data = this.parse(projectSchema, project.data);
    const brandContext = await this.brand(org, brand);
    const sourceContext = project.sourceSlotId ? await this.research.productionBrief(org, brand, project.sourceSlotId) : null;
    const output = project.outputs.find(o => o.id === outputId);
    if (!output || output.projectRevision !== project.revision) throw new ConflictException('Use uma versão da revisão atual.');
    const design = output.designId ? await this.designs.getDesign(org, output.designId) : null;
    if (output.format !== 'TEXT' && !design) throw new BadRequestException('Prepare esta versão no editor.');
    const doc = design ? this.docs.validateStrict(design.doc) : null;
    // A document edited in the native Designer can introduce additional sources.
    // Resolve BOTH fileId and path, rejecting foreign/unregistered and embedded sources.
    const ids = [...collectDocFileIds(doc)];
    const sources = collectDocMediaRefs(doc).filter(ref => ['src', 'originalSrc', 'maskSrc'].some(key => ref.startsWith(key + ':'))).map(ref => ref.slice(ref.indexOf(':') + 1));
    for (const path of new Set(sources)) {
      const file = await this.files.getFileByPath(org, path);
      if (!file) throw new BadRequestException('O editor contém uma fonte fora do acervo autorizado. Importe o arquivo e registre a licença.');
      await this.files.assertFileAvailable(org, file.id);
      ids.push(file.id);
    }
    // M3: doc refs and scene files share one licensed() pass.
    const sceneIds = data.scenes.flatMap(s => [s.visualId, s.audioId].filter((id): id is string => !!id));
    const licensed = await this.licensed(org, brand, [...ids, ...sceneIds]);
    for (const scene of data.scenes) {
      if (scene.visualId && licensed.files.get(scene.visualId)?.kind === 'audio' || scene.audioId && licensed.files.get(scene.audioId)?.kind !== 'audio') throw new BadRequestException('Selecione uma imagem/vídeo para o visual e um áudio para a narração.');
    }
    const sceneRights = licensed.rights.filter(r => sceneIds.includes((r.data as any)?.fileId));
    return { project, output, data, doc, hash: hash({ brandRevision: brandContext.updatedAt.toISOString(), sourceContext, revision: project.revision, caption: data.caption, doc, rights: licensed.rights, sceneRights }) };
  }
  async review(org: string, brand: string, id: string, outputId: string) {
    const s = await this.snapshot(org, brand, id, outputId);
    return { id: s.output.id, fingerprint: s.hash, current: s.output.approvedHash === s.hash, rendered: s.output.renderHash === s.hash, designId: s.output.designId, doc: s.doc, caption: s.data.caption, timingReviewRequired: s.data.scenes.some(scene => scene.audioId && scene.timing !== 'REVIEWED') };
  }
  async approve(org: string, brand: string, id: string, outputId: string, user: string, fingerprint: string) {
    const s = await this.snapshot(org, brand, id, outputId, true);
    if (fingerprint !== s.hash) throw new ConflictException("A prévia mudou. Reabra e confira a versão atual.");
    if (!s.data.caption.trim() || s.data.scenes.some(scene => !(scene.text || scene.narration).trim())) throw new BadRequestException('Revise o texto das cenas e a legenda antes de aprovar.');
    if (s.data.scenes.some(scene => scene.audioId && scene.timing !== 'REVIEWED')) throw new BadRequestException('Confira a duração, as pausas e a sincronização de cada cena com áudio.');
    return this.repo.saveOutput(outputId, { approvedHash: s.hash, approvedAt: new Date(), approvedById: user });
  }
  async speech(org: string, brand: string, id: string, revision: number, sceneId: string, user: string) {
    const row = await this.project(org, brand, id, revision, true), data = this.parse(projectSchema, row.data);
    const scene = data.scenes.find(s => s.id === sceneId);
    if (!scene?.narration.trim() || !data.recipe.provider || !data.recipe.voice) throw new BadRequestException('Informe a narração, o provedor explícito e a voz na receita.');
    if (!this.media) throw new ServiceUnavailableException('Geração de áudio indisponível. Use um áudio próprio do acervo.');
    const options = { orgId: org, userId: user, provider: data.recipe.provider, voice: data.recipe.voice, instructions: data.recipe.instructions };
    const key = 'speech:' + sceneId + ':' + hash({ text: scene.narration, provider: options.provider, voice: options.voice, instructions: options.instructions });
    return this.once(id, key, async () => {
      const file = await this.media!.textToSpeechAndSave(scene.narration, options);
      // Keep the saved artifact independently of later editorial changes. The user
      // registers the provider's terms in the rights library before attaching it.
      return { fileId: file.id, name: file.name, path: file.path, sceneId, timing: 'ESTIMATED', rightsRequired: true };
    });
  }
  async render(org: string, brand: string, id: string, outputId: string, user: string, videoRoute = false) {
    const s = await this.snapshot(org, brand, id, outputId, true);
    if ((s.doc?.mode === 'video') !== videoRoute) throw new BadRequestException('Use a rota de exportação do formato correto.');
    if (s.output.approvedHash !== s.hash) throw new ConflictException('Confira a prévia e aprove a revisão atual antes de exportar.');
    if (s.output.renderHash === s.hash && ((s.output.artifactIds as string[]).length || s.output.jobId)) return s.output;
    if (!s.doc) return this.repo.attachRender(outputId, s.hash, null, []);
    if (s.doc.mode === 'video' && !this.video) throw new ServiceUnavailableException('Renderização de vídeo indisponível.');
    const rendered = await this.once(id, 'render:' + outputId + ':' + s.hash, async () => {
      if (s.doc!.mode === 'video') {
        // enqueueRender dedupes on this idempotency key, so reclaiming an
        // UNKNOWN/stale task recovers the same job instead of rendering twice.
        const job = await this.video!.enqueueRender(org, { composition: s.doc!.outputs[0], userId: user, idempotencyKey: 'production:' + outputId + ':' + s.hash, sourceDesignName: s.data.title, normalizeLoudness: true }, user);
        return { jobId: job.id, renderHash: s.hash, artifactIds: [] };
      }
      const output = s.doc!.outputs[0];
      const count = 'pages' in output && output.pages?.length ? output.pages.length + 1 : 1;
      const adapter = await this.storage.getLocalAdapterForOrg(org, true), ids: string[] = [];
      try {
        for (let page = 0; page < count; page++) {
          const buffer = await this.images.renderPage(s.doc!, 0, { orgId: org }, page);
          await this.storage.assertWithinQuota(org, buffer.length);
          const path = await adapter.writeBuffer(buffer, 'image/png');
          try {
            const file = await this.files.saveFile(org, s.data.title + '-' + (page + 1) + '.png', path, undefined, undefined, buffer.length);
            ids.push(file.id);
          } catch (error) { await adapter.removeFile(path).catch(() => undefined); throw error; }
        }
      } catch (error) {
        // Remove partial pages; only if nothing is left behind may the claim
        // be released for a clean retry (e.g. after freeing quota).
        const cleaned = await Promise.all(ids.map(fileId => this.files.deleteFile(org, fileId).then(() => true).catch(() => false)));
        if (cleaned.every(Boolean)) throw new ProductionNotSentError(error);
        throw error;
      }
      return { renderHash: s.hash, artifactIds: ids, jobId: null };
    }, s.doc.mode === 'video');
    return this.repo.attachRender(outputId, s.hash, rendered.jobId, rendered.artifactIds);
  }
  async progress(org: string, brand: string, id: string, outputId: string) {
    const s = await this.snapshot(org, brand, id, outputId);
    if (!s.output.jobId || !this.video) return { output: s.output, current: s.output.approvedHash === s.hash };
    const job = await this.video.getJob(org, s.output.jobId);
    return { output: s.output, current: s.output.approvedHash === s.hash, job: job ? { id: job.id, status: job.status, artifactUrl: job.artifactUrl } : null };
  }
  async handoff(org: string, brand: string, id: string, outputId: string, user: string) {
    const s = await this.snapshot(org, brand, id, outputId, true);
    if (s.output.approvedHash !== s.hash || s.output.renderHash !== s.hash) throw new ConflictException('Aprove e exporte a revisão atual antes de enviar para a agenda.');
    let fileIds = s.output.artifactIds as string[];
    if (s.output.jobId) {
      const job = await this.video?.getJob(org, s.output.jobId);
      if (!job?.artifactUrl || job.status !== 'completed') throw new ConflictException('A exportação ainda não terminou. Confira o progresso.');
      const file = await this.files.getFileByPath(org, job.artifactUrl);
      if (!file) throw new ConflictException('O vídeo exportado ainda não está disponível no acervo.');
      fileIds = [file.id];
    }
    // Posts owns the durable unique key and inserts the immutable draft atomically.
    // A lost response or a retry after 24h cannot create a second calendar entry.
    const post = await this.posts.createProductionDraft(org, brand, 'production:' + outputId + ':' + s.hash, s.output.format === 'TEXT' ? [s.data.hook, ...s.data.scenes.map(scene => scene.text || scene.narration), s.data.caption].filter(Boolean).join('\n\n') : s.data.caption, fileIds, user);
    await this.repo.saveOutput(outputId, { postId: post.id });
    return { postId: post.id, state: post.state, calendar: '/posts', publishingRequiresChannel: true };
  }
}
