import { createHmac } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AutomationsService,
  extractEmail,
  matchesKeyword,
  parseConsent,
} from './automations.service';

vi.mock('../ai/ai-model.provider', () => ({ AIModelProvider: class {} }));
vi.mock('../database/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

const safeFetch = vi.fn();
vi.mock('../dtos/webhooks/safe.fetch', () => ({
  safeFetch: (...args: unknown[]) => safeFetch(...args),
}));

function flowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow1',
    organizationId: 'org1',
    brandId: 'brand1',
    integrationId: 'int1',
    name: 'Quero',
    channel: 'INSTAGRAM',
    triggerType: 'COMMENT_KEYWORD',
    keywords: ['quero'],
    productId: null,
    trackedLinkId: null,
    enabled: true,
    nodes: [
      { id: 'n1', type: 'message', text: 'Oi! Te mando os detalhes na DM.' },
      {
        id: 'n2',
        type: 'buttons',
        text: 'Quer receber o link?',
        buttons: [
          { id: 'sim', title: 'Quero o link' },
          { id: 'nao', title: 'Agora não' },
        ],
      },
      { id: 'n3', type: 'lead_capture', field: 'email', text: 'Qual seu e-mail?' },
      { id: 'n4', type: 'lead_capture', field: 'consent' },
      { id: 'n5', type: 'message', text: 'Pronto! Link: {{link}}' },
      { id: 'n6', type: 'message', text: 'Sem problema!' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2' },
      { id: 'e2', from: 'n2', to: 'n3', when: 'sim' },
      { id: 'e3', from: 'n2', to: 'n6', when: 'nao' },
      { id: 'e4', from: 'n3', to: 'n4' },
      { id: 'e5', from: 'n4', to: 'n5', when: 'yes' },
      { id: 'e6', from: 'n4', to: 'n6', when: 'no' },
    ],
    stats: {},
    data: { trackedUrl: 'https://exemplo.com/oferta' },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeService(flow = flowRow()) {
  const runs: any[] = [];
  const dms: any[] = [];
  const contacts: any[] = [];
  const prisma: any = {
    automationFlow: {
      findFirst: vi.fn(async () => flow),
      findMany: vi.fn(async () => [flow]),
      update: vi.fn(async ({ data }: any) => Object.assign(flow, data)),
      create: vi.fn(async ({ data }: any) => ({ ...flow, ...data })),
      delete: vi.fn(async () => flow),
    },
    automationRun: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => runs),
      groupBy: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `run${runs.length + 1}`, ...data };
        runs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = runs.find((r) => r.id === where.id);
        Object.assign(row, data);
        return row;
      }),
    },
    dmMessage: {
      findFirst: vi.fn(async () => null),
      count: vi.fn(async () => 1),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `dm${dms.length + 1}`, createdAt: new Date(), ...data };
        dms.push(row);
        return row;
      }),
    },
    integration: {
      findFirst: vi.fn(async () => ({
        id: 'int1',
        providerIdentifier: 'instagram',
      })),
      findMany: vi.fn(async () => [
        {
          id: 'int1',
          organizationId: 'org1',
          internalId: 'ig-account',
          providerIdentifier: 'instagram',
          // Token guardado é criptografado; aqui simulamos a descriptografia
          // falhando de propósito NÃO — usamos o formato real via mock abaixo.
          token: 'plain-token',
        },
      ]),
    },
    aIBrandProfile: { findFirst: vi.fn(async () => ({ id: 'brand1' })) },
    crmContact: {
      findFirst: vi.fn(async () => contacts[0] || null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: 'contact1', ...data };
        contacts.push(row);
        return row;
      }),
      update: vi.fn(async ({ data }: any) => Object.assign(contacts[0], data)),
    },
  };
  const service = new AutomationsService(prisma, undefined);
  return { service, prisma, runs, dms, contacts, flow };
}

describe('palavra-chave e consentimento', () => {
  it('casa palavra inteira sem acento/caixa', () => {
    expect(matchesKeyword('EU QUERO!', ['quero'])).toBe('quero');
    expect(matchesKeyword('queroo', ['quero'])).toBeNull();
    expect(matchesKeyword('manda o link por favor', ['manda o link'])).toBe(
      'manda o link',
    );
  });

  it('consentimento só com sim/aceito explícito', () => {
    expect(parseConsent('sim')).toBe('GRANTED');
    expect(parseConsent('Aceito, pode mandar')).toBe('GRANTED');
    expect(parseConsent('não')).toBe('DENIED');
    expect(parseConsent('talvez depois')).toBe('UNKNOWN');
    expect(parseConsent('')).toBe('UNKNOWN');
  });

  it('extrai e-mail', () => {
    expect(extractEmail('meu email é Ana@Exemplo.com ok')).toBe(
      'ana@exemplo.com',
    );
    expect(extractEmail('sem email')).toBeNull();
  });
});

describe('assinatura do webhook', () => {
  it('valida HMAC sha256 e rejeita adulterado', () => {
    process.env.META_APP_SECRET = 'segredo-teste';
    const { service } = makeService();
    const body = Buffer.from('{"object":"instagram"}');
    const signature =
      'sha256=' +
      createHmac('sha256', 'segredo-teste').update(body).digest('hex');
    expect(service.verifySignature(body, signature)).toBe(true);
    expect(service.verifySignature(body, 'sha256=deadbeef')).toBe(false);
    expect(service.verifySignature(body, undefined)).toBe(false);
    delete process.env.META_APP_SECRET;
  });

  it('challenge só com verify token certo', () => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = 'token-teste';
    const { service } = makeService();
    expect(
      service.verifyWebhookChallenge({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'token-teste',
        'hub.challenge': '12345',
      }),
    ).toBe('12345');
    expect(
      service.verifyWebhookChallenge({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'errado',
        'hub.challenge': '12345',
      }),
    ).toBeNull();
    delete process.env.META_WEBHOOK_VERIFY_TOKEN;
  });
});

describe('simulação (dry-run)', () => {
  it('executa botões, captura e consentimento sem gravar nada', async () => {
    const { service, prisma } = makeService();
    const result: any = await service.simulate('org1', 'flow1', {
      text: 'quero',
      replies: ['sim', 'ana@exemplo.com', 'sim'],
    });
    expect(result.wouldTrigger).toBe(true);
    expect(result.matchedKeyword).toBe('quero');
    expect(result.status).toBe('COMPLETED');
    expect(result.leadPreview.fields.email).toBe('ana@exemplo.com');
    expect(result.leadPreview.consent).toBe('GRANTED');
    const texts = result.transcript.map((t: any) => t.text || '');
    expect(texts.some((t: string) => t.includes('https://exemplo.com/oferta'))).toBe(true);
    expect(prisma.automationRun.create).not.toHaveBeenCalled();
    expect(prisma.crmContact.create).not.toHaveBeenCalled();
    expect(safeFetch).not.toHaveBeenCalled();
  });

  it('ramo "não" do consentimento não concede', async () => {
    const { service } = makeService();
    const result: any = await service.simulate('org1', 'flow1', {
      text: 'quero',
      replies: ['sim', 'ana@exemplo.com', 'não'],
    });
    expect(result.leadPreview.consent).toBe('DENIED');
    const texts = result.transcript.map((t: any) => t.text || '');
    expect(texts).toContain('Sem problema!');
  });
});

describe('webhook de comentário do Instagram', () => {
  it('casa palavra-chave e envia private reply; pausa fora da janela de 24h', async () => {
    const { service, runs, dms } = makeService();
    // Token em claro não é o formato real (v2: criptografado): a
    // descriptografia lança e o envio falha de forma registrada. Aqui
    // trocamos o token por um criptografado de verdade.
    const { AuthService } = await import(
      '@postmill-ai/helpers/auth/auth.service'
    );
    const encrypted = AuthService.fixedEncryption('page-token___user-token');
    (service as any).prisma.integration.findMany = vi.fn(async () => [
      {
        id: 'int1',
        organizationId: 'org1',
        internalId: 'ig-account',
        providerIdentifier: 'instagram',
        token: encrypted,
      },
    ]);
    safeFetch.mockReset();
    safeFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'msg1' }),
    });

    const result = await service.handleMetaWebhook({
      object: 'instagram',
      entry: [
        {
          id: 'ig-account',
          changes: [
            {
              field: 'comments',
              value: {
                id: 'comment-1',
                text: 'Quero!',
                from: { id: 'user-9', username: 'ana' },
              },
            },
          ],
        },
      ],
    });

    expect(result.matched).toBe(1);
    expect(safeFetch).toHaveBeenCalledTimes(1);
    const [url, init] = safeFetch.mock.calls[0];
    expect(url).toContain('/comment-1/private_replies');
    expect(init.headers.Authorization).toBe('Bearer page-token');
    // Segunda mensagem seria DM sem janela de 24h aberta: pausa, não envia.
    expect(runs[0].status).toBe('WAITING_WINDOW');
    expect(dms.some((d: any) => d.direction === 'OUT' && d.status === 'SENT')).toBe(true);
  });

  it('ignora comentário sem palavra-chave e eco da própria conta', async () => {
    const { service } = makeService();
    safeFetch.mockReset();
    const result = await service.handleMetaWebhook({
      object: 'instagram',
      entry: [
        {
          id: 'ig-account',
          changes: [
            {
              field: 'comments',
              value: {
                id: 'comment-2',
                text: 'lindo!',
                from: { id: 'user-9', username: 'ana' },
              },
            },
            {
              field: 'comments',
              value: {
                id: 'comment-3',
                text: 'quero',
                from: { id: 'ig-account', username: 'loja' },
              },
            },
          ],
        },
      ],
    });
    expect(result.matched).toBe(0);
    expect(safeFetch).not.toHaveBeenCalled();
  });
});
