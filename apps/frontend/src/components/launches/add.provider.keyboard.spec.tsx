import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  openModal: vi.fn(),
  closeAll: vi.fn(),
  toasterShow: vi.fn(),
  isSuperAdmin: false,
}));

vi.mock('@postmill-ai/frontend/components/layout/use-permissions', () => ({
  usePermissions: () => ({
    isSuperAdmin: h.isSuperAdmin,
    hasPermission: () => true,
  }),
}));

vi.mock('next/image', () => ({
  default: (): null => null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('swr', () => ({
  default: () => ({ data: [] as never[] }),
}));

vi.mock('@postmill-ai/helpers/utils/custom.fetch', () => ({
  useFetch: () => vi.fn().mockResolvedValue({ ok: true, json: async (): Promise<never[]> => [] }),
}));

vi.mock('@postmill-ai/react/translation/get.transation.service.client', () => ({
  useT: () => (key: string, fallback: string, params?: Record<string, string>) =>
    Object.entries(params || {}).reduce(
      (text, [name, value]) => text.replaceAll(`{{${name}}}`, value),
      fallback || key
    ),
}));

vi.mock('@postmill-ai/react/helpers/variable.context', () => ({
  useVariables: () => ({ isGeneral: false, extensionId: 'extension-id' }),
}));

vi.mock('@postmill-ai/react/toaster/toaster', () => ({
  useToaster: () => ({ show: h.toasterShow }),
}));

vi.mock('@postmill-ai/frontend/components/layout/new-modal', () => ({
  useModals: () => ({ openModal: h.openModal, closeAll: h.closeAll }),
}));

import { AddProviderComponent } from './add.provider.component';

const externalProvider = {
  identifier: 'mastodon',
  name: 'Mastodon',
  isExternal: true,
  isWeb3: false,
  platformConfigured: false,
};

describe('Add Channel provider cards keyboard operation (KAN-1263)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.isSuperAdmin = false;
  });

  it('renders each provider card as a focusable, named button', () => {
    render(
      <AddProviderComponent
        social={[externalProvider]}
        article={[]}
        invite={false}
      />
    );

    const card = screen.getByRole('button', { name: 'Mastodon' });

    expect(card.tagName).toBe('BUTTON');
    expect(card.tabIndex).toBe(0);
    expect(card.className).toContain('focus-visible:ring-2');
  });

  it('activates the provider from its card button', () => {
    render(
      <AddProviderComponent
        social={[externalProvider]}
        article={[]}
        invite={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mastodon' }));

    expect(h.openModal).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'URL' })
    );
  });

  it('exposes setup instructions as a keyboard-operable button (instance admin)', () => {
    h.isSuperAdmin = true;
    render(
      <AddProviderComponent
        social={[
          {
            identifier: 'x',
            name: 'X',
            isExternal: false,
            isWeb3: false,
            setupInstructions: 'Create an app in the developer portal.',
          },
        ]}
        article={[]}
        invite={false}
      />
    );

    const setup = screen.getByRole('button', {
      name: 'View setup instructions',
    });

    expect(setup.tagName).toBe('BUTTON');
    expect(setup.className).toContain('z-20');

    fireEvent.click(setup);

    expect(h.openModal).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Setup: X' })
    );
  });

  it('keeps the "use your own app" action above the card button (instance admin)', () => {
    h.isSuperAdmin = true;
    render(
      <AddProviderComponent
        social={[
          {
            identifier: 'x',
            name: 'X',
            isExternal: false,
            isWeb3: false,
            platformConfigured: true,
          },
        ]}
        article={[]}
        invite={false}
      />
    );

    const advanced = screen.getByRole('button', {
      name: 'Advanced: use your own app',
    });

    expect(advanced.tagName).toBe('BUTTON');
    expect(advanced.className).toContain('z-20');

    fireEvent.click(advanced);

    expect(h.closeAll).toHaveBeenCalled();
  });

  it('customer sees one Conectar button, no own-app/setup jargon', () => {
    render(
      <AddProviderComponent
        social={[
          {
            identifier: 'facebook',
            name: 'Facebook',
            isExternal: false,
            isWeb3: false,
            authType: 'oauth2',
            platformConfigured: true,
            setupInstructions: 'Create an app and paste keys.',
          },
        ]}
        article={[]}
        invite={false}
      />
    );
    expect(screen.getByRole('button', { name: 'Conectar Facebook' })).toBeTruthy();
    expect(screen.queryByText(/use your own app/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'View setup instructions' })).toBeNull();
    expect(screen.getByText(/1 Conectar/)).toBeTruthy();
  });

  it('customer sees Em breve disabled when platform has no app', () => {
    render(
      <AddProviderComponent
        social={[
          {
            identifier: 'tiktok',
            name: 'TikTok',
            isExternal: false,
            isWeb3: false,
            authType: 'oauth2',
            platformConfigured: false,
          },
        ]}
        article={[]}
        invite={false}
      />
    );
    const card = screen.getByRole('button', { name: 'TikTok — Em breve' });
    expect((card as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Em breve')).toBeTruthy();
  });
});
