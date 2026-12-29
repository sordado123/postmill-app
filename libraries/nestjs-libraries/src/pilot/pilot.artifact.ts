import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import { PilotConfig } from '@postmill-ai/helpers/organicat/pilot';
import { isHttpMediaUrl, resolveUploadPath } from '@postmill-ai/helpers/utils/media.path';
import { FileService } from '../database/prisma/file/file.service';
import { safeFetch } from '../dtos/webhooks/safe.fetch';
import { readResponseCapped } from '../utils/capped-stream';
import { probeVideoMetadata } from '../media/video-artifact';
const execute = promisify(execFile), LIMIT = 100 * 1024 * 1024;
@Injectable()
export class PilotArtifactService {
  constructor(private files: FileService) {}
  async verify(org: string, ids: string[], config: PilotConfig, expectedDigests: string[], video: boolean) {
    if (config.format === 'TEXT') return;
    if (!ids.length || !video && ids.length !== expectedDigests.length) throw new BadRequestException('A exportação não contém todos os arquivos revisados.');
    for (const [index, id] of ids.entries()) {
      await this.files.assertFileAvailable(org, id);
      const file = await this.files.getFileById(org, id);
      if (!file || file.fileSize && file.fileSize > LIMIT) throw new BadRequestException('Arquivo ausente ou acima de 100 MiB para a conferência automática. Revise manualmente.');
      let bytes: Buffer;
      if (isHttpMediaUrl(file.path)) { const response = await safeFetch(file.path, { method: 'GET', timeoutMs: 30000 }); if (!response.ok) throw new BadRequestException('Exportação indisponível.'); bytes = await readResponseCapped(response, LIMIT); }
      else { const path = resolveUploadPath(file.path); if ((await fs.stat(path)).size > LIMIT) throw new BadRequestException('Arquivo acima do limite de conferência.'); bytes = await fs.readFile(path); }
      if (!video) {
        const image = sharp(bytes, { limitInputPixels: 40000000 }), metadata = await image.metadata();
        if (!metadata.width || !metadata.height || !metadata.format || (await image.stats()).channels.every(c => c.stdev < .1)) throw new BadRequestException('Imagem vazia, uniforme ou inválida.');
        if (createHash('sha256').update(bytes).digest('hex') !== expectedDigests[index]) throw new BadRequestException('O arquivo final difere das páginas revisadas. Refaça a conferência.');
      } else {
        const dir = await fs.mkdtemp(join(tmpdir(), 'organicat-pilot-'));
        try {
          const path = join(dir, 'artifact.mp4'); await fs.writeFile(path, bytes);
          const meta = await probeVideoMetadata(path);
          if (meta.durationMs > config.conditions.maxDurationSeconds * 1000 + 1000) throw new BadRequestException('Vídeo fora da duração autorizada.');
          const result = await execute('ffmpeg', ['-v', 'info', '-i', path, '-vf', 'blackdetect=d=1:pix_th=0.03', '-an', '-f', 'null', '-'], { timeout: 60000, maxBuffer: 262144 });
          if (result.stderr.includes('black_start:')) throw new BadRequestException('Trecho preto detectado no arquivo final. Confira os cortes no estúdio.');
        } finally { await fs.rm(dir, { recursive: true, force: true }); }
      }
    }
  }
}
