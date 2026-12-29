import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { newDayjs } from '@postmill-ai/frontend/components/layout/set.timezone';
import { CriarPostModeloB } from './criar-post';
import { useLaunchStore } from '@postmill-ai/frontend/components/composer/store';
import type { Integrations } from '@postmill-ai/frontend/components/launches/calendar.context';

vi.mock(
  '@postmill-ai/react/translation/get.transation.service.client',
  () => ({
    useT: () => (_key: string, fallback?: string) => fallback || _key,
  })
);
vi.mock('@postmill-ai/frontend/components/layout/user.context', () => ({
  useUser: () => ({ tier: { ai: true } }),
}));
vi.mock(
  '@postmill-ai/frontend/components/layout/use-media-tools-status',
  () => ({
    useMediaToolsStatus: () => ({ operationAvailable: () => true }),
  })
);
vi.mock('@postmill-ai/frontend/components/launches/ai.video', () => ({
  AiVideo: ({ triggerLabel, disabled }: any) => (
    <button type="button" disabled={disabled}>
      {triggerLabel}
    </button>
  ),
}));
vi.mock('@postmill-ai/frontend/components/launches/ai.image', () => ({
  AiImage: ({ triggerLabel, disabled }: any) => (
    <button type="button" disabled={disabled}>
      {triggerLabel}
    </button>
  ),
}));
vi.mock(
  '@postmill-ai/frontend/components/composer/use-remove-channel-from-post',
  () => ({
    useRemoveChannelFromPost: () => vi.fn(async () => true),
  })
);
vi.mock('@postmill-ai/react/helpers/safe.image', () => ({
  default: ({ src, alt, className }: any) => (
    // eslint-disable-next-line @next/next/no-img-element -- test mock
    <img src={src} alt={alt} className={className} />
  ),
}));

const integration = (partial: Partial<Integrations>): Integrations => ({
  id: 'instagram-1',
  name: 'organicat',
  identifier: 'instagram',
  providerName: 'Instagram',
  picture: '/account.png',
  inBetweenSteps: false,
  disabled: false,
  editor: 'normal',
  display: 'organicat',
  type: 'social',
  changeProfilePicture: false,
  additionalSettings: '',
  changeNickName: false,
  time: [],
  ...partial,
});

describe('CriarPostModeloB', () => {
  beforeEach(() => {
    const instagram = integration({});
    const facebook = integration({
      id: 'facebook-1',
      identifier: 'facebook',
      providerName: 'Facebook',
      name: 'Organicat Brasil',
      display: 'Organicat Brasil',
    });
    useLaunchStore.setState({
      integrations: [instagram, facebook],
      selectedIntegrations: [{ integration: instagram, settings: {} }],
      current: 'global',
      internal: [],
      global: [
        {
          id: 'post-1',
          key: 'key-1',
          content: '<p>Nova linha orgânica 💚</p><p>#orgânico #ecolife</p>',
          delay: 0,
          media: [{ id: 'media-1', path: '/foto.jpg' } as never],
        },
      ],
      locked: false,
    });
  });

  afterEach(() => cleanup());

  it('renders the reference sections, channel toggles and live preview', () => {
    const hashtagsRef = { current: '' };
    const onSchedule = vi.fn();
    render(
      <CriarPostModeloB
        editor={<div>editor</div>}
        channelTabs={<div>tabs</div>}
        topActions={<div>actions</div>}
        extras={<div>extras</div>}
        providers={<div>providers</div>}
        date={newDayjs('2026-11-05T14:30', 'America/Sao_Paulo')}
        timezone="America/Sao_Paulo"
        onPickDate={vi.fn()}
        submitMode="schedule"
        onSubmitModeChange={vi.fn()}
        loading={false}
        locked={false}
        onSchedule={onSchedule}
        onDraft={vi.fn()}
        hashtagsRef={hashtagsRef}
        onMergeHashtags={vi.fn()}
      />
    );

    expect(screen.getByRole('heading', { name: 'Criar post' })).toBeTruthy();
    expect(screen.getByText('Legenda')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Gerar com IA — vídeo' })
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Gerar com IA — foto' })
    ).toBeTruthy();

    const instagramToggle = screen.getByRole('switch', {
      name: /Instagram/,
    });
    expect(instagramToggle.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Perfil: @organicat')).toBeTruthy();
    expect(screen.getByText('Página: Organicat Brasil')).toBeTruthy();

    // Hashtags field is seeded from the caption's trailing block and the
    // phone preview shows caption + blue hashtags + scheduled pill.
    const hashtagsInput = screen.getByLabelText('Hashtags') as HTMLInputElement;
    expect(hashtagsInput.value).toBe('#orgânico #ecolife');
    expect(screen.getByText('Prévia ao vivo')).toBeTruthy();
    expect(screen.getByText(/Nova linha orgânica/)).toBeTruthy();
    expect(screen.getByText(/Agendado para 05\/11 • 14:30/)).toBeTruthy();

    fireEvent.change(hashtagsInput, { target: { value: '#nova' } });
    expect(hashtagsRef.current).toBe('#nova');

    fireEvent.click(screen.getByRole('button', { name: /Agendar Post/ }));
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'Salvar como rascunho' })
    ).toBeTruthy();
  });
});
