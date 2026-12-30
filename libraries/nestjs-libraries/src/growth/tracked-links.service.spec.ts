import { describe, it, expect, beforeEach } from 'vitest';
import {
  TrackedLinksService,
  appendUtm,
  generateSlug,
  hashIp,
  isBotUserAgent,
  normalizeSlug,
  parseBrowser,
  planFirstComment,
  resolveTrackedLinkAuto,
  trackedLinkPlacement,
  parseDevice,
  validateTargetUrl,
} from './tracked-links.service';

// Fake Prisma em memória: implementa só o subconjunto usado pelo serviço,
// incluindo a unicidade de slug (P2002) e increment de clickCount.
function makeFakePrisma() {
  const links: any[] = [];
  const clicks: any[] = [];
  const daily: any[] = [];
  const organizations: any[] = [{ id: 'org-1', trackedLinkAuto: true }, { id: 'org-2', trackedLinkAuto: true }];
  let seq = 0;
  const match = (row: any, where: any = {}): boolean =>
    Object.entries(where).every(([key, value]: [string, any]) => {
      if (key === 'OR') return value.some((w: any) => match(row, w));
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('contains' in value)
          return String(row[key] || '')
            .toLowerCase()
            .includes(String(value.contains).toLowerCase());
        if ('gte' in value && !(new Date(row[key]) >= value.gte)) return false;
        if ('lt' in value) return new Date(row[key]) < value.lt;
        if ('gte' in value) return true;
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
  const groupBy = (rows: any[]) => async ({ by, where, _count, _sum, take, skip = 0 }: any) => {
    const field = by[0];
    const map = new Map<any, any>();
    for (const row of rows.filter((r) => match(r, where))) {
      const key = row[field] ?? null;
      const entry = map.get(key) || { [field]: key, _count: { _all: 0 }, _sum: { clicks: 0, botClicks: 0 } };
      entry._count._all += 1;
      entry._sum.clicks += row.clicks || 0;
      entry._sum.botClicks += row.botClicks || 0;
      map.set(key, entry);
    }
    const out = [...map.values()].sort((a, b) =>
      (_sum ? b._sum.clicks - a._sum.clicks : b._count._all - a._count._all));
    return out.slice(skip, take ? skip + take : undefined);
  };
  return {
    links,
    clicks,
    daily,
    organizations,
    organization: {
      findUnique: async ({ where }: any) => organizations.find((o) => o.id === where.id) || null,
      update: async ({ where, data }: any) => {
        const org = organizations.find((o) => o.id === where.id);
        Object.assign(org, data);
        return org;
      },
    },
    trackedLinkClickDaily: {
      groupBy: groupBy(daily),
      aggregate: async ({ where }: any) => ({
        _sum: {
          clicks: daily.filter((r) => match(r, where)).reduce((a, r) => a + r.clicks, 0),
          botClicks: daily.filter((r) => match(r, where)).reduce((a, r) => a + r.botClicks, 0),
        },
      }),
    },
    $queryRaw: async (strings: any, ...values: any[]) => {
      const sql = strings.join('?');
      const org = values[0];
      const since = values[values.length - 1];
      const linkId = values.length > 2 ? values[1] : undefined;
      const rows = clicks.filter((c) =>
        c.organizationId === org && new Date(c.clickedAt) >= since &&
        (!linkId || c.trackedLinkId === linkId));
      if (sql.includes('COUNT(DISTINCT')) {
        return [{ uniques: new Set(rows.filter((c) => !c.isBot && c.ipHash).map((c) => c.ipHash)).size }];
      }
      const map = new Map<string, any>();
      for (const c of rows) {
        const day = new Date(c.clickedAt).toISOString().slice(0, 10);
        const entry = map.get(day) || { day, clicks: 0, bots: 0 };
        if (c.isBot) entry.bots += 1; else entry.clicks += 1;
        map.set(day, entry);
      }
      return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
    },
    $executeRaw: async (strings: any, ...values: any[]) => {
      // Simula o rollup: DELETE do intervalo + INSERT agregado dos crus.
      const [org, from, toExclusive] = values;
      for (let i = daily.length - 1; i >= 0; i--) {
        const d = daily[i];
        if (d.organizationId === org && new Date(d.day) >= from && new Date(d.day) < toExclusive) daily.splice(i, 1);
      }
      const map = new Map<string, any>();
      for (const c of clicks) {
        if (c.organizationId !== org || new Date(c.clickedAt) < from || new Date(c.clickedAt) >= toExclusive) continue;
        const day = new Date(new Date(c.clickedAt).toISOString().slice(0, 10));
        const dims = [c.trackedLinkId, c.channel || '', c.postId || '', c.variantKey || '', c.productId || ''];
        const key = [day.toISOString(), ...dims].join('|');
        const entry = map.get(key) || {
          id: `daily-${++seq}`, organizationId: org, day,
          trackedLinkId: dims[0], channel: dims[1], postId: dims[2],
          variantKey: dims[3], productId: dims[4], clicks: 0, botClicks: 0,
        };
        if (c.isBot) entry.botClicks += 1; else entry.clicks += 1;
        map.set(key, entry);
      }
      daily.push(...map.values());
      return map.size;
    },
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
      count: async ({ where }: any) => clicks.filter((c) => match(c, where)).length,
      groupBy: groupBy(clicks),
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

describe('toggle + injeção automática', () => {
  let prisma: ReturnType<typeof makeFakePrisma>;
  let service: TrackedLinksService;
  beforeEach(() => {
    prisma = makeFakePrisma();
    service = new TrackedLinksService(prisma as never);
    process.env.TRACKED_LINK_BASE_URL = 'https://go.exemplo.com';
  });

  it('padrão da org é LIGADO; toggle persiste; override do post vence', async () => {
    expect(await service.getAutoSetting('org-1')).toEqual({ trackedLinkAuto: true });
    expect(resolveTrackedLinkAuto(true, undefined)).toBe(true);
    expect(resolveTrackedLinkAuto(false, true)).toBe(true);
    expect(resolveTrackedLinkAuto(true, false)).toBe(false);
    await service.setAutoSetting('org-1', false);
    expect(await service.isAutoEnabledForPost('org-1')).toBe(false);
    expect(await service.isAutoEnabledForPost('org-1', true)).toBe(true);
  });

  it('caption: injeta link curto por canal e republicar não duplica', async () => {
    const input = { postId: 'post-1', integrationId: 'int-1', channel: 'facebook' };
    const first = await service.injectForPost('org-1', 'Veja https://loja.com/p agora', input);
    expect(first.skipped).toBe(false);
    expect(first.text).toMatch(/^Veja https:\/\/go\.exemplo\.com\/l\/[A-Za-z2-9]{7} agora$/);
    const retry = await service.injectForPost('org-1', 'Veja https://loja.com/p agora', input);
    expect(retry.text).toBe(first.text);
    expect(prisma.links).toHaveLength(1);
    // Texto já injetado não é reprocessado.
    const again = await service.injectForPost('org-1', first.text, input);
    expect(again.skipped).toBe(true);
    expect(prisma.links).toHaveLength(1);
  });

  it('desligado (org ou override) não injeta nem cria link', async () => {
    await service.setAutoSetting('org-1', false);
    const off = await service.injectForPost('org-1', 'https://loja.com/p', {
      postId: 'post-2', channel: 'facebook',
    });
    expect(off).toMatchObject({ skipped: true, reason: 'disabled', text: 'https://loja.com/p' });
    const overrideOff = await service.injectForPost('org-2', 'https://loja.com/p', {
      postId: 'post-2', channel: 'facebook', postOverride: false,
    });
    expect(overrideOff.skipped).toBe(true);
    expect(prisma.links).toHaveLength(0);
  });

  it('Instagram: URL sai da legenda e link curto vai p/ o 1º comentário', async () => {
    expect(trackedLinkPlacement('instagram')).toBe('first-comment');
    expect(trackedLinkPlacement('facebook')).toBe('caption');
    const result = await service.injectForPost(
      'org-1',
      'Novidade! Compre em https://loja.com/p #promo',
      { postId: 'post-3', channel: 'instagram', firstCommentSupported: true }
    );
    expect(result.text).toBe('Novidade! Compre em #promo');
    expect(result.firstComment).toMatch(/^🔗 https:\/\/go\.exemplo\.com\/l\/[A-Za-z2-9]{7}$/);
    const retry = await service.injectForPost(
      'org-1',
      'Novidade! Compre em https://loja.com/p #promo',
      { postId: 'post-3', channel: 'instagram', firstCommentSupported: true }
    );
    expect(retry.firstComment).toBe(result.firstComment);
    expect(prisma.links).toHaveLength(1);
  });

  it('Instagram sem suporte a comentário: pula sem tocar no texto', async () => {
    const result = await service.injectForPost('org-1', 'Veja https://loja.com/p', {
      postId: 'post-4', channel: 'instagram', firstCommentSupported: false,
    });
    expect(result).toMatchObject({
      skipped: true, reason: 'first-comment-unsupported',
      text: 'Veja https://loja.com/p', firstComment: null,
    });
    expect(prisma.links).toHaveLength(0);
  });

  it('planFirstComment mescla sem duplicar em retry', () => {
    expect(planFirstComment({ userFirstComment: 'Oi', trackedFirstComment: '🔗 https://go.exemplo.com/l/abc' }))
      .toEqual({ text: 'Oi\n🔗 https://go.exemplo.com/l/abc', postUser: true, postTracked: true });
    expect(planFirstComment({
      userFirstComment: 'Oi', trackedFirstComment: '🔗 https://go.exemplo.com/l/abc',
      userAlreadyPosted: true,
    })).toEqual({ text: '🔗 https://go.exemplo.com/l/abc', postUser: false, postTracked: true });
    expect(planFirstComment({
      userFirstComment: 'Link: https://go.exemplo.com/l/abc',
      trackedFirstComment: '🔗 https://go.exemplo.com/l/abc',
    }).postTracked).toBe(false);
    expect(planFirstComment({})).toEqual({ text: null, postUser: false, postTracked: false });
  });
});

describe('analytics DB + rollup', () => {
  let prisma: ReturnType<typeof makeFakePrisma>;
  let service: TrackedLinksService;
  beforeEach(() => {
    prisma = makeFakePrisma();
    service = new TrackedLinksService(prisma as never);
    process.env.TRACKED_LINK_BASE_URL = 'https://go.exemplo.com';
  });

  const seedClick = async (slug: string, daysAgo: number, ip: string) => {
    await service.resolveRedirect(slug, {
      ip, userAgent: 'Mozilla/5.0 Chrome/120 Safari/537', country: 'BR',
    });
    const click = prisma.clicks[prisma.clicks.length - 1];
    click.clickedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  };

  it('stats agrega no banco por canal/post/variante/produto com paginação', async () => {
    await service.create('org-1', 'u', {
      targetUrl: 'https://loja.com/a', slug: 'prod-a', channel: 'instagram',
      variantKey: 'A', postId: 'post-1', productId: 'prod-1',
    });
    await service.create('org-1', 'u', {
      targetUrl: 'https://loja.com/b', slug: 'prod-b', channel: 'facebook',
      variantKey: 'B', postId: 'post-2', productId: 'prod-2',
    });
    await seedClick('prod-a', 0, '198.51.100.1');
    await seedClick('prod-a', 0, '198.51.100.1');
    await seedClick('prod-b', 0, '198.51.100.2');
    const stats = await service.stats('org-1', { days: 7, page: 1, pageSize: 1 });
    expect(stats.clicksInPeriod).toBe(3);
    expect(stats.uniqueVisitorsApprox).toBe(2);
    expect(stats.byChannel[0]).toEqual({ key: 'instagram', clicks: 2 });
    expect(stats.byProduct[0]).toEqual({ key: 'prod-1', clicks: 2 });
    expect(stats.byVariant[0]).toEqual({ key: 'A', clicks: 2 });
    expect(stats.byPost).toEqual([{ key: 'post-1', clicks: 2 }]); // pageSize=1
    expect(stats.topLinks).toHaveLength(1);
    const page2 = await service.stats('org-1', { days: 7, page: 2, pageSize: 1 });
    expect(page2.byPost).toEqual([{ key: 'post-2', clicks: 1 }]);
    // Dimensões desnormalizadas gravadas no clique.
    expect(prisma.clicks[0]).toMatchObject({ channel: 'instagram', postId: 'post-1', productId: 'prod-1' });
  });

  it('rollup é idempotente e stats usa rollup + cru de hoje', async () => {
    await service.create('org-1', 'u', {
      targetUrl: 'https://loja.com/a', slug: 'rollup-a', channel: 'threads',
      variantKey: 'A', postId: 'post-9', productId: 'prod-9',
    });
    await seedClick('rollup-a', 2, '198.51.100.3');
    await seedClick('rollup-a', 2, '198.51.100.4');
    await seedClick('rollup-a', 0, '198.51.100.3');

    await service.rollupRecentDays('org-1', 3);
    const snapshot = JSON.stringify(prisma.daily.map(({ id, ...rest }: any) => rest));
    await service.rollupRecentDays('org-1', 3);
    expect(JSON.stringify(prisma.daily.map(({ id, ...rest }: any) => rest))).toBe(snapshot);

    const stats = await service.stats('org-1', { days: 7 });
    expect(stats.source).toBe('rollup+raw-today');
    expect(stats.clicksInPeriod).toBe(3);
    expect(stats.byChannel).toEqual([{ key: 'threads', clicks: 3 }]);
    expect(stats.byProduct).toEqual([{ key: 'prod-9', clicks: 3 }]);
    expect(stats.byDay.reduce((a, d) => a + d.clicks, 0)).toBe(3);
  });
});
