import { describe, it, expect, beforeEach } from 'vitest';
import {
  TrackedLinksService,
  appendUtm,
  generateSlug,
  hashIp,
  isBotUserAgent,
  normalizeSlug,
  parseBrowser,
  parseDevice,
  validateTargetUrl,
} from './tracked-links.service';

// Fake Prisma em memória: implementa só o subconjunto usado pelo serviço,
// incluindo a unicidade de slug (P2002) e increment de clickCount.
function makeFakePrisma() {
  const links: any[] = [];
  const clicks: any[] = [];
  let seq = 0;
  const match = (row: any, where: any = {}): boolean =>
    Object.entries(where).every(([key, value]: [string, any]) => {
      if (key === 'OR') return value.some((w: any) => match(row, w));
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('contains' in value)
          return String(row[key] || '')
            .toLowerCase()
            .includes(String(value.contains).toLowerCase());
        if ('gte' in value) return new Date(row[key]) >= value.gte;
        if ('in' in value) return value.in.includes(row[key]);
        return true;
      }
      return (row[key] ?? null) === (value ?? null);
    });
  const sort = (rows: any[], orderBy: any) => {
    if (!orderBy) return rows;
    const [field, dir] = Object.entries(orderBy)[0] as [string, string];
    return [...rows].sort((a, b) => {
      const av = a[field] instanceof Date ? a[field].getTime() : a[field];
      const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
      return (av < bv ? -1 : av > bv ? 1 : 0) * (dir === 'desc' ? -1 : 1);
    });
  };
  return {
    links,
    clicks,
    trackedLink: {
      create: async ({ data }: any) => {
        if (links.some((l) => l.slug === data.slug)) {
          throw Object.assign(new Error('unique'), { code: 'P2002' });
        }
        const row = {
          id: `link-${++seq}`,
          brandId: null, title: null, postId: null, integrationId: null,
          channel: null, productId: null, templateId: null, variantKey: null,
          utmSource: null, utmMedium: null, utmCampaign: null,
          utmContent: null, lastClickedAt: null, expiresAt: null,
          createdById: null, data: {},
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        links.push(row);
        return row;
      },
      findUnique: async ({ where }: any) =>
        links.find((l) => l.slug === where.slug) || null,
      findFirst: async ({ where }: any) => links.find((l) => match(l, where)) || null,
      findMany: async ({ where, orderBy, skip = 0, take }: any) =>
        sort(links.filter((l) => match(l, where)), orderBy).slice(
          skip,
          take ? skip + take : undefined
        ),
      count: async ({ where }: any) => links.filter((l) => match(l, where)).length,
      update: async ({ where, data }: any) => {
        const row = links.find((l) => l.id === where.id);
        for (const [key, value] of Object.entries<any>(data)) {
          row[key] =
            value && typeof value === 'object' && 'increment' in value
              ? row[key] + value.increment
              : value;
        }
        row.updatedAt = new Date();
        return row;
      },
      delete: async ({ where }: any) => {
        const i = links.findIndex((l) => l.id === where.id);
        return links.splice(i, 1)[0];
      },
      aggregate: async ({ where }: any) => ({
        _sum: {
          clickCount: links
            .filter((l) => match(l, where))
            .reduce((sum, l) => sum + l.clickCount, 0),
        },
      }),
    },
    trackedLinkClick: {
      create: async ({ data }: any) => {
        const row = { id: `click-${++seq}`, ...data };
        clicks.push(row);
        return row;
      },
      findMany: async ({ where, orderBy, take }: any) =>
        sort(clicks.filter((c) => match(c, where)), orderBy).slice(0, take),
      deleteMany: async ({ where }: any) => {
        for (let i = clicks.length - 1; i >= 0; i--) {
          if (match(clicks[i], where)) clicks.splice(i, 1);
        }
        return { count: 0 };
      },
    },
  };
}

describe('validateTargetUrl', () => {
  it('aceita https público', () => {
    expect(validateTargetUrl('https://loja.exemplo.com.br/produto').hostname).toBe(
      'loja.exemplo.com.br'
    );
  });
  it.each([
    'javascript:alert(1)',
    'data:text/html,oi',
    'ftp://exemplo.com/arquivo',
    'https://usuario:senha@exemplo.com/',
    'http://localhost:3000/admin',
    'http://127.0.0.1/admin',
    'http://2130706433/admin', // 127.0.0.1 em inteiro (normalizado pelo URL)
    'http://10.0.0.5/',
    'http://172.16.0.9/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://[fe80::1]/',
    'http://[fd00::1]/',
    'http://metadata.google.internal/',
    'https://intranet.local/painel',
    'não é url',
    '',
  ])('bloqueia %s', (url) => {
    expect(() => validateTargetUrl(url)).toThrow();
  });
  it('bloqueia loop para o próprio encurtador', () => {
    expect(() =>
      validateTargetUrl('https://organicat.exemplo.com/l/abc1234', 'https://organicat.exemplo.com')
    ).toThrow(/loop/);
  });
});

describe('slug', () => {
  it('normaliza personalizado', () => {
    expect(normalizeSlug('  Promo Verão ')).toBe('promo-verao');
  });
  it.each(['ab', '-comeca-com-hifen', 'tem espaço no meio!', 'api', 'login', 'l'])(
    'rejeita %s',
    (slug) => expect(() => normalizeSlug(slug)).toThrow()
  );
  it('gera slug sem caracteres ambíguos', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateSlug()).toMatch(/^[a-zA-Z2-9]{7}$/);
      expect(generateSlug()).not.toMatch(/[0O1lI]/);
    }
  });
});

describe('appendUtm', () => {
  it('aplica UTMs sem sobrescrever as existentes', () => {
    const out = appendUtm('https://loja.com/p?utm_source=manual&x=1', {
      utmSource: 'instagram',
      utmMedium: 'social',
      utmCampaign: 'lancamento',
    });
    const url = new URL(out);
    expect(url.searchParams.get('utm_source')).toBe('manual');
    expect(url.searchParams.get('utm_medium')).toBe('social');
    expect(url.searchParams.get('utm_campaign')).toBe('lancamento');
    expect(url.searchParams.get('x')).toBe('1');
  });
});

describe('clique: bot/device/browser/ip', () => {
  it('detecta bots e prefetch de redes sociais', () => {
    expect(isBotUserAgent('facebookexternalhit/1.1')).toBe(true);
    expect(isBotUserAgent('WhatsApp/2.23')).toBe(true);
    expect(isBotUserAgent('')).toBe(true);
    expect(
      isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605 Safari/604')
    ).toBe(false);
  });
  it('classifica device e browser', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
    expect(parseDevice(ua)).toBe('celular');
    expect(parseBrowser(ua)).toBe('Chrome');
    expect(parseDevice('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537')).toBe('computador');
  });
  it('hash de IP é estável e não contém o IP', () => {
    const hash = hashIp('203.0.113.10')!;
    expect(hash).toBe(hashIp('203.0.113.10'));
    expect(hash).not.toContain('203');
    expect(hashIp('')).toBeNull();
  });
});

describe('TrackedLinksService', () => {
  let prisma: ReturnType<typeof makeFakePrisma>;
  let service: TrackedLinksService;
  beforeEach(() => {
    prisma = makeFakePrisma();
    service = new TrackedLinksService(prisma as never);
    process.env.TRACKED_LINK_BASE_URL = 'https://go.exemplo.com';
  });

  it('cria com slug gerado, UTM automática do canal e shortUrl', async () => {
    const link = await service.create('org-1', 'user-1', {
      targetUrl: 'https://loja.com/produto',
      channel: 'instagram',
      title: 'Produto X',
    });
    expect(link.slug).toHaveLength(7);
    expect(link.shortUrl).toBe(`https://go.exemplo.com/l/${link.slug}`);
    expect(link.utmSource).toBe('instagram');
    expect(link.utmMedium).toBe('social');
    expect(link.resolvedUrl).toContain('utm_source=instagram');
  });

  it('slug personalizado duplicado -> conflito; outra org não enxerga o link', async () => {
    const link = await service.create('org-1', 'user-1', {
      targetUrl: 'https://loja.com/a',
      slug: 'promo',
    });
    await expect(
      service.create('org-2', 'user-2', { targetUrl: 'https://loja.com/b', slug: 'promo' })
    ).rejects.toThrow(/já está em uso/);
    await expect(service.get('org-2', link.id)).rejects.toThrow(/não encontrado/);
    const list = await service.list('org-2', {});
    expect(list.total).toBe(0);
  });

  it('redirect conta clique humano, ignora bot no contador e respeita desativado/expirado', async () => {
    const link = await service.create('org-1', 'user-1', {
      targetUrl: 'https://loja.com/a',
      slug: 'oferta',
      channel: 'facebook',
    });
    const human = await service.resolveRedirect('oferta', {
      ip: '198.51.100.7',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537',
      country: 'BR',
    });
    expect(human.status).toBe('ok');
    if (human.status === 'ok') {
      expect(human.location).toContain('utm_source=facebook');
      expect(human.isBot).toBe(false);
    }
    const bot = await service.resolveRedirect('oferta', {
      ip: '198.51.100.8',
      userAgent: 'facebookexternalhit/1.1',
    });
    expect(bot.status).toBe('ok');
    const stored = prisma.links[0];
    expect(stored.clickCount).toBe(1); // bot não conta
    expect(prisma.clicks).toHaveLength(2);
    expect(prisma.clicks[0].ipHash).not.toContain('198');
    expect(prisma.clicks[1].isBot).toBe(true);

    await service.setEnabled('org-1', link.id, false);
    expect((await service.resolveRedirect('oferta', {})).status).toBe('disabled');
    expect((await service.resolveRedirect('nao-existe', {})).status).toBe('not_found');
  });

  it('createForPost é idempotente por post x canal x destino', async () => {
    const input = {
      postId: 'post-1',
      integrationId: 'int-1',
      channel: 'instagram',
      targetUrl: 'https://loja.com/produto',
    };
    const first = await service.createForPost('org-1', input);
    const second = await service.createForPost('org-1', input);
    expect(second.id).toBe(first.id);
    expect(first.utmCampaign).toBe('post-post-1');
    const otherChannel = await service.createForPost('org-1', {
      ...input,
      channel: 'threads',
    });
    expect(otherChannel.id).not.toBe(first.id);
  });

  it('rewriteTextForPost troca URLs e preserva pontuação final', async () => {
    const out = await service.rewriteTextForPost(
      'org-1',
      'Veja https://loja.com/produto. E também https://loja.com/outro!',
      { postId: 'post-9', channel: 'instagram' }
    );
    expect(out).toMatch(/^Veja https:\/\/go\.exemplo\.com\/l\/[A-Za-z2-9]{7}\. E também https:\/\/go\.exemplo\.com\/l\/[A-Za-z2-9]{7}!$/);
  });

  it('stats agrega por dia/canal/variante e top links', async () => {
    const link = await service.create('org-1', 'user-1', {
      targetUrl: 'https://loja.com/a',
      slug: 'stats-link',
      channel: 'instagram',
      variantKey: 'A',
      postId: 'post-1',
    });
    await service.resolveRedirect('stats-link', {
      ip: '198.51.100.1',
      userAgent: 'Mozilla/5.0 Chrome/120 Safari/537',
      country: 'BR',
    });
    await service.resolveRedirect('stats-link', {
      ip: '198.51.100.1',
      userAgent: 'Mozilla/5.0 Chrome/120 Safari/537',
    });
    const stats = await service.stats('org-1', { days: 7 });
    expect(stats.clicksInPeriod).toBe(2);
    expect(stats.uniqueVisitorsApprox).toBe(1);
    expect(stats.byChannel).toEqual([{ key: 'instagram', clicks: 2 }]);
    expect(stats.byVariant).toEqual([{ key: 'A', clicks: 2 }]);
    expect(stats.byDay).toHaveLength(7);
    expect(stats.topLinks[0].id).toBe(link.id);
    expect(stats.topLinks[0].clicksInPeriod).toBe(2);
  });

  it('remove apaga cliques junto', async () => {
    const link = await service.create('org-1', 'user-1', {
      targetUrl: 'https://loja.com/a',
      slug: 'apagar',
    });
    await service.resolveRedirect('apagar', {
      userAgent: 'Mozilla/5.0 Chrome/120 Safari/537',
    });
    await service.remove('org-1', link.id);
    expect(prisma.links).toHaveLength(0);
    expect(prisma.clicks).toHaveLength(0);
  });
});
