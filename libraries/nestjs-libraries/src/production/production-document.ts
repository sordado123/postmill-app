import { BadRequestException } from '@nestjs/common';
import { ProductionProjectData, productionFormats } from '@postmill-ai/helpers/organicat/production';
import { DESIGNER_DOC_VERSION } from '../media/designer-doc/designer-doc.limits';

export type ProductionFormat = typeof productionFormats[number];
export type ProductionFile = { id: string; path: string; kind: 'image' | 'video' | 'audio' };

/** One native, editable document per format and editorial revision. No media is generated here. */
export function productionDocument(brandId: string, data: ProductionProjectData, format: ProductionFormat, files: Map<string, ProductionFile>) {
  const video = ['REEL', 'STORY', 'CUT', 'LONG'].includes(format);
  const width = format === 'LONG' ? 1920 : 1080;
  const height = format === 'LONG' ? 1080 : video ? 1920 : 1080;
  const color = { type: 'color', color: data.recipe.background };
  const scenes = ['IMAGE', 'COVER'].includes(format) ? data.scenes.slice(0, 1) : data.scenes;
  const label = { fontFamily: data.recipe.font, fontSize: video ? 58 : 64, fontWeight: 700, fill: data.recipe.foreground, align: 'center' };
  const box = { x: 80, y: height * .65, width: width - 160, height: height * .24, rotation: 0, opacity: 1 };
  if (!video) {
    const pages = scenes.map((scene, i) => {
      const file = scene.visualId ? files.get(scene.visualId) : null;
      if (file && file.kind !== 'image') throw new BadRequestException('Para arte, capa e carrossel, selecione imagens do acervo.');
      const base = { locked: false, hidden: false, rotation: 0, opacity: 1 };
      const children = [
        ...(file ? [{ ...base, id: scene.id + '-visual', type: 'image', x: 0, y: 0, width, height, src: file.path, fileId: file.id }] : []),
        { ...base, id: scene.id + '-panel', type: 'shape', shape: 'rect', x: 0, y: height * .6, width, height: height * .4, fill: data.recipe.background },
        { ...base, ...box, ...label, id: scene.id + '-text', type: 'text', text: scene.text || scene.narration, autoFit: true },
      ];
      return { id: scene.id, name: String(i + 1), background: color, children };
    });
    return { version: DESIGNER_DOC_VERSION, mode: 'image', brandProfileId: brandId, outputs: [{ id: format, formatId: 'custom', name: data.title, width, height, background: data.recipe.background, bg: color, children: pages[0].children, ...(format === 'CAROUSEL' ? { pages: pages.slice(1) } : {}) }] };
  }
  let cursor = 0;
  const images: any[] = [], videos: any[] = [], audio: any[] = [], captions: any[] = [], panels: any[] = [];
  for (const scene of scenes) {
    const startMs = cursor, endMs = cursor + scene.durationMs;
    const file = scene.visualId ? files.get(scene.visualId) : null;
    if (file) (file.kind === 'video' ? videos : images).push({ id: scene.id + '-visual', startMs, endMs, src: file.path, fileId: file.id, mediaType: file.kind, x: 0, y: 0, width, height, trimInMs: scene.trimMs, volume: 0 });
    const voice = scene.audioId ? files.get(scene.audioId) : null;
    if (voice) audio.push({ id: scene.id + '-audio', startMs, endMs, src: voice.path, fileId: voice.id, trimInMs: scene.audioTrimMs, volume: data.recipe.volume, fadeInMs: 40, fadeOutMs: 80 });
    panels.push({ id: scene.id + '-panel', startMs, endMs, shape: 'rect', x: 0, y: height * .6, width, height: height * .4, fill: data.recipe.background });
    captions.push({ ...box, ...label, id: scene.id + '-text', startMs, endMs, text: scene.text || scene.narration });
    cursor = endMs;
  }
  return { version: DESIGNER_DOC_VERSION, mode: 'video', brandProfileId: brandId, outputs: [{ id: format, formatId: 'custom', name: data.title, width, height, fps: 30, durationMs: cursor, bg: color,
    tracks: [{ id: 'images', type: 'image', clips: images }, { id: 'videos', type: 'video', clips: videos }, { id: 'panel', type: 'shape', clips: panels }, { id: 'text', type: 'text', clips: captions }, { id: 'voice', type: 'audio', clips: audio, gain: 1 }] }] };
}
