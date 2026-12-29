import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PublicOptInConfirm, PublicSalesPage } from './public-pages';

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('@postmill-ai/helpers/utils/custom.fetch', () => ({
  useFetch: () => fetchMock,
}));

const pagePayload = {
  title: 'Loja',
  personalization: {
    logoUrl: '',
    displayName: 'Loja',
    primaryColor: '#111111',
    accentColor: '#222222',
  },
  data: {
    headline: 'Ofertas',
    description: '',
    catalog: [
      { id: 'a', name: 'Produto A', description: '', priceCents: 1000, url: 'https://example.com/a' },
      { id: 'b', name: 'Produto B', description: '', priceCents: null, url: 'javascript:alert(1)' },
    ],
    formFields: [
      { key: 'name', label: 'Nome', type: 'text', required: true },
      { key: 'email', label: 'E-mail', type: 'email', required: true },
      { key: 'note', label: 'Mensagem', type: 'textarea', required: false },
    ],
  },
};

const okJson = (payload: unknown) => ({
  ok: true,
  json: async () => payload,
});

async function renderFilledForm() {
  render(<PublicSalesPage pageId="page-1" />);
  const name = await screen.findByLabelText(/Nome/);
  const email = screen.getByLabelText(/E-mail/);
  fireEvent.change(name, { target: { value: 'Maria' } });
  fireEvent.change(email, { target: { value: 'maria@example.com' } });
  return { name, email };
}

describe('PublicSalesPage submit errors (audit 2026-12-28 frontend H3)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('keeps the form, catalog and typed data when the submit is rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(okJson(pagePayload))
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) });

    const { name, email } = await renderFilledForm();
    expect((name as HTMLInputElement).required).toBe(true);
    expect((email as HTMLInputElement).required).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Confira os campos e tente de novo.'
    );
    // The page did not destroy itself: input and catalog survive for retry.
    expect((screen.getByLabelText(/Nome/) as HTMLInputElement).value).toBe('Maria');
    expect((screen.getByLabelText(/E-mail/) as HTMLInputElement).value).toBe(
      'maria@example.com'
    );
    expect(screen.getByText('Produto A')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled
    ).toBe(false);
  });

  it('keeps typed data on a network failure too', async () => {
    fetchMock
      .mockResolvedValueOnce(okJson(pagePayload))
      .mockRejectedValueOnce(new Error('offline'));

    await renderFilledForm();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível enviar');
    expect((screen.getByLabelText(/Nome/) as HTMLInputElement).value).toBe('Maria');
  });

  it('does not double-submit while a send is in flight', async () => {
    let resolveSubmit: (value: unknown) => void = () => undefined;
    fetchMock
      .mockResolvedValueOnce(okJson(pagePayload))
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveSubmit = resolve; })
      );

    await renderFilledForm();
    const button = screen.getByRole('button', { name: 'Enviar' });
    fireEvent.click(button);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: /Enviando/ }) as HTMLButtonElement).disabled
      ).toBe(true)
    );
    fireEvent.click(screen.getByRole('button', { name: /Enviando/ }));
    fireEvent.submit(button.closest('form')!);

    const submitCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/submit')
    );
    expect(submitCalls).toHaveLength(1);

    resolveSubmit(okJson({}));
    expect((await screen.findByRole('status')).textContent).toContain('Recebido. Obrigado!');
  });

  it('only renders https catalog links (docs D-01)', async () => {
    fetchMock.mockResolvedValueOnce(okJson(pagePayload));
    render(<PublicSalesPage pageId="page-1" />);

    const links = await screen.findAllByRole('link', { name: 'Ver produto' });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/a');
  });
});

describe('Front C — página de confirmação do double opt-in (pt-BR)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('só confirma no clique do botão (POST), nunca ao abrir o link', async () => {
    fetchMock.mockResolvedValue(
      okJson({ confirmed: true, message: 'Cadastro confirmado!' }),
    );
    render(<PublicOptInConfirm token="token-abc" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole('button', { name: /Confirmar meu cadastro/ }),
    );
    expect((await screen.findByRole('status')).textContent).toContain(
      'Cadastro confirmado!',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/public/commerce/opt-in/confirm',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token: 'token-abc' }),
      }),
    );
  });

  it('link expirado mostra a mensagem genérica e mantém o botão', async () => {
    fetchMock.mockResolvedValue(
      okJson({ confirmed: false, message: 'Link inválido ou expirado.' }),
    );
    render(<PublicOptInConfirm token="token-velho" />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Confirmar meu cadastro/ }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Link inválido ou expirado.',
    );
  });
});
