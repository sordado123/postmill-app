import { describe, expect, it } from 'vitest';
import { assetSchema, emptyProductionScene, sceneSchema } from './production';
import { brazilianTemplateDoc } from './brazilian-templates';
import { localAsset } from '../branding';

describe('production helper edges (audit D-14)', () => {
  it('rejects trim offsets at/past the scene duration', () => {
    const scene = emptyProductionScene('s1');
    expect(sceneSchema.parse(scene).id).toBe('s1');
    expect(() => sceneSchema.parse({ ...scene, trimMs: scene.durationMs })).toThrow();
    expect(() => sceneSchema.parse({ ...scene, audioTrimMs: scene.durationMs + 1 })).toThrow();
    expect(sceneSchema.parse({ ...scene, trimMs: scene.durationMs - 1 }).trimMs).toBe(scene.durationMs - 1);
  });
  it('asset rights expiry requires an explicit offset/Z', () => {
    const asset = { fileId: 'f1', rights: 'OWNED' as const, note: 'próprio', active: true };
    expect(assetSchema.parse({ ...asset, expiresAt: '2027-01-01T00:00:00-03:00' }).expiresAt).toContain('-03:00');
    expect(assetSchema.parse({ ...asset, expiresAt: null }).expiresAt).toBeNull();
    expect(() => assetSchema.parse({ ...asset, expiresAt: '2027-01-01T00:00:00' })).toThrow();
  });
});

describe('brazilian templates / branding edges (audit D-14)', () => {
  it('bounds brand name, copy and font', () => {
    const doc: any = brazilianTemplateDoc('brand-1', 'x'.repeat(500),
      { title: 't'.repeat(500), body: 'b', cta: 'c', caption: 'cap' }, [], 'Font;evil{}');
    const children = doc.outputs[0].children;
    const brand = children.find((c: any) => c.id === 'brand');
    const title = children.find((c: any) => c.id === 'title');
    expect(brand.text.length).toBe(120);
    expect(title.text.length).toBe(160);
    expect(brand.fontFamily).toBe('Arial');
    const ok: any = brazilianTemplateDoc('brand-1', 'Loja',
      { title: 'Oi', body: 'b', cta: 'c', caption: 'cap' }, ['#123456'], 'Inter Tight');
    expect(ok.outputs[0].children.find((c: any) => c.id === 'brand').fontFamily).toBe('Inter Tight');
  });
  it('localAsset rejects dot segments and protocol-relative paths', () => {
    expect(localAsset('/logo.svg')).toBe('/logo.svg');
    expect(localAsset('/assets/logo-1.png')).toBe('/assets/logo-1.png');
    expect(localAsset('/../secret')).toBeNull();
    expect(localAsset('/./logo.svg')).toBeNull();
    expect(localAsset('//evil.example/logo.svg')).toBeNull();
    expect(localAsset('https://evil.example/logo.svg')).toBeNull();
    expect(localAsset(undefined)).toBeNull();
  });
});
