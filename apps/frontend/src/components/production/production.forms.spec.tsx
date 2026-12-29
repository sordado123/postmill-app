import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { defaultProductionRecipe, emptyProductionScene } from '@postmill-ai/helpers/organicat/production';
import { ProjectForm } from './production.forms';
import type { Asset, Piece, Run, StudioData } from './production.types';

vi.mock('@postmill-ai/react/translation/get.transation.service.client', () => ({
  useT: () => (_key: string, fallback: string) => fallback,
}));
vi.mock('@postmill-ai/frontend/components/media-tools/designer/panels/generation-provider-picker', () => ({
  useGenerationProviders: () => ({ data: { providers: [] as never[] } }),
}));
vi.mock('@postmill-ai/frontend/components/media-tools/designer/use-media-voices', () => ({
  useMediaVoices: () => ({ data: [] as never[] }),
}));
vi.mock('@postmill-ai/frontend/components/media-tools/designer/media-voice-select', () => ({
  MediaVoiceSelect: (): null => null,
}));

// Auditoria 2026-12-28 M3: 30 cenas × 2 selects × 1.000 assets ≈ 60 mil
// <option>. Com busca + teto de 50, o modal fica em ~3 mil no pior caso.
describe('production project modal option cap', () => {
  it('bounds <option> nodes and keeps the selected asset visible', async () => {
    const assets: Asset[] = Array.from({ length: 1000 }, (_, i) => ({
      id: 'asset-' + i, fileId: 'file-' + i, revision: 1, usable: true,
      data: { fileId: 'file-' + i, rights: 'OWNED', note: '', expiresAt: null, active: true },
      file: { id: 'file-' + i, name: 'arquivo-' + i, path: '/x', kind: i % 2 ? 'audio' : 'image' },
    }));
    const piece: Piece = {
      id: 'piece-1', revision: 1, status: 'DRAFT', batchKey: 'k', batchIndex: 0,
      data: {
        title: 'Peça', goal: '', hook: '', caption: '', sources: '',
        recipe: defaultProductionRecipe,
        scenes: Array.from({ length: 30 }, (_, i) => ({
          ...emptyProductionScene('scene-' + i), visualId: 'file-998', audioId: 'file-999',
        })),
      } as Piece['data'],
      outputs: [], tasks: [],
    };
    const data: StudioData = { recipes: [], projects: [piece], assets, costs: { knownCents: 0, unknownItems: 0 } };
    const run = vi.fn<Run>(async () => ({}));
    const { container } = render(
      <ProjectForm piece={piece} data={data} slots={[]} run={run} close={vi.fn()} />
    );
    const options = container.querySelectorAll('option');
    expect(options.length).toBeLessThan(3300);
    // Selecionado fora do teto continua presente nas 30 cenas.
    expect(container.querySelectorAll('option[value="file-998"]').length).toBe(30);
    expect(container.querySelectorAll('option[value="file-999"]').length).toBe(30);
    // Busca filtra as opções do select da primeira cena.
    const searches = container.querySelectorAll('input[name$="-search"]');
    expect(searches.length).toBe(60);
    fireEvent.change(searches[0], { target: { value: 'arquivo-500' } });
    expect(container.querySelector('option[value="file-500"]')).toBeTruthy();
    // Trocar o visual da 1ª cena grava no formulário (não só no DOM).
    const visual = container.querySelector('select[name="scenes.0.visualId"]') as HTMLSelectElement;
    fireEvent.change(visual, { target: { value: 'file-500' } });
    fireEvent.click(container.querySelector('button[type="submit"]') as HTMLButtonElement);
    await vi.waitFor(() => expect(run).toHaveBeenCalled());
    expect(run.mock.calls[0]?.[2]).toMatchObject({ data: { scenes: { 0: { visualId: 'file-500' } } } });
  }, 30000);
});
