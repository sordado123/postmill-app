'use client';

// Organicat modelo B — "Resultados" hero composition.
// Data comes only from the existing analytics overview/posts APIs; any
// metric the API does not return renders an honest pt-BR empty state
// instead of a fabricated number (notably Vendas: no sales metric exists
// in the analytics payload today).
import { FC, ReactNode, useMemo } from 'react';
import { OverviewResponse, Post, KPI } from '../utils';
import { modeloB, modeloBCard } from '@postmill-ai/frontend/components/organicat/modelo-b/theme';

const nfCompact = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const nfInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nfBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});
const pct = (v: number) =>
  `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const dateLabel = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  }).replace('.', '');

const findKpi = (data: OverviewResponse | undefined, metrics: string[]): KPI | undefined => {
  if (!data) return undefined;
  for (const m of metrics) {
    const group = data.groups?.find(
      (g) => g.metric === m || g.metric === `group:${m}` || g.sources?.includes(m)
    );
    if (group)
      return {
        metric: group.metric,
        label: group.label,
        format: group.format,
        total: group.total,
        previousTotal: group.previousTotal,
        percentageChange: group.percentageChange,
        sparkline: group.series,
      };
    const kpi = data.kpis?.find((k) => k.metric === m);
    if (kpi) return kpi;
  }
  return undefined;
};

const Icon: FC<{ bg: string; children: ReactNode }> = ({ bg, children }) => (
  <span
    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] text-white"
    style={{ background: bg }}
    aria-hidden="true"
  >
    {children}
  </span>
);
const svgProps = {
  width: 19,
  height: 19,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

interface KpiCardProps {
  label: string;
  icon: ReactNode;
  value?: string;
  delta?: number | null;
  emptyText: string;
  onClick?: () => void;
}
const KpiCard: FC<KpiCardProps> = ({ label, icon, value, delta, emptyText, onClick }) => (
  <div
    {...(onClick && value
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick,
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick();
            }
          },
        }
      : {})}
    className={`${modeloBCard} p-[18px] mobile:p-[14px] min-w-0 ${onClick && value ? 'cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#3d9a50]/60' : ''}`}
  >
    <div className="flex items-center gap-[10px]">
      {icon}
      <span className="text-[15px] font-medium text-[#2b362e]">{label}</span>
    </div>
    {value ? (
      <>
        <div className="mt-[10px] truncate text-[34px] mobile:text-[28px] font-bold leading-[40px] tracking-tight tabular-nums">
          {value}
        </div>
        {delta != null ? (
          <>
            <div
              className="text-[19px] font-bold leading-[24px] tabular-nums"
              style={{ color: delta >= 0 ? modeloB.green : '#d64545' }}
            >
              {pct(delta)}
            </div>
            <div className="flex items-center gap-[4px] text-[13px] text-[#5c6a60]">
              <span aria-hidden="true" style={{ color: delta >= 0 ? modeloB.green : '#d64545' }}>
                {delta >= 0 ? '↗' : '↘'}
              </span>
              vs período anterior
            </div>
          </>
        ) : (
          <div className="mt-[4px] text-[13px] text-[#8a978d]">Sem comparação com o período anterior</div>
        )}
      </>
    ) : (
      <p className="mt-[12px] text-[14px] leading-[20px] text-[#8a978d]">{emptyText}</p>
    )}
  </div>
);

const EmptyNote: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="flex min-h-[150px] items-center justify-center rounded-[12px] bg-[#f3f5f3] px-[16px] text-center text-[14px] text-[#8a978d]">
    {children}
  </div>
);

const ReachChart: FC<{ points: { date: string; value: number }[] }> = ({ points }) => {
  const clean = points.filter((p) => Number.isFinite(p.value));
  if (clean.length < 2 || clean.every((p) => p.value === 0))
    return <EmptyNote>Ainda não há dados de alcance neste período. Conecte um canal e aguarde a primeira coleta.</EmptyNote>;
  const W = 640;
  const H = 220;
  const padL = 44;
  const padR = 10;
  const padT = 12;
  const padB = 28;
  const max = Math.max(...clean.map((p) => p.value)) * 1.15 || 1;
  const x = (i: number) => padL + (i / (clean.length - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / max) * (H - padT - padB);
  const line = clean.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const labelIdx = [...new Set([0, Math.floor(clean.length / 3), Math.floor((2 * clean.length) / 3), clean.length - 1])];
  return (
    <div className="overflow-x-auto">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px] sm:min-w-0" role="img" aria-label="Gráfico de alcance ao longo do tempo">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e3e8e3" strokeWidth="1" />
          <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8a978d">
            {t === 0 ? '0' : nfCompact.format(t)}
          </text>
        </g>
      ))}
      <path d={`${line} L${x(clean.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={modeloB.green} opacity="0.08" />
      <path d={line} fill="none" stroke={modeloB.green} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {clean.map((p, i) =>
        i % Math.max(1, Math.floor(clean.length / 12)) === 0 || i === clean.length - 1 ? (
          <circle key={p.date + i} cx={x(i)} cy={y(p.value)} r="3" fill="#fff" stroke={modeloB.green} strokeWidth="2">
            <title>{`${dateLabel(p.date)}: ${nfInt.format(p.value)}`}</title>
          </circle>
        ) : null
      )}
      {labelIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#8a978d">
          {dateLabel(clean[i].date)}
        </text>
      ))}
    </svg>
    </div>
  );
};

const PLATFORM_LABEL: Record<string, string> = {
  instagram: 'Instagram',
  'instagram-standalone': 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X',
  threads: 'Threads',
  linkedin: 'LinkedIn',
  'linkedin-page': 'LinkedIn',
  pinterest: 'Pinterest',
};
const platformKey = (id: string) => id.replace('-standalone', '').replace('-page', '');
const platformLabel = (id: string) =>
  PLATFORM_LABEL[id] || id.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');

export const PlatformBadge: FC<{ identifier: string; size?: number }> = ({ identifier, size = 30 }) => {
  const key = platformKey(identifier);
  const bg = modeloB.platform[key] || modeloB.green;
  const glyph =
    key === 'facebook' ? 'f' : key === 'youtube' ? '▶' : key === 'tiktok' ? '♪' : key === 'instagram' ? '◎' : platformLabel(identifier).charAt(0);
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[8px] font-bold text-white"
      style={{ background: bg, width: size, height: size, fontSize: size * 0.52 }}
      aria-hidden="true"
    >
      {glyph}
    </span>
  );
};

interface Props {
  data?: OverviewResponse;
  loading: boolean;
  posts?: Post[];
  postsLoading: boolean;
  /** Optional: caller may wire the overview fetch error + refetch. */
  error?: unknown;
  onRetry?: () => void;
  onSelectMetric?: (metric: string) => void;
  onSelectPost?: (postId: string) => void;
  onSeeAllPosts?: () => void;
}

export const ResultadosModeloB: FC<Props> = ({
  data,
  loading,
  posts,
  postsLoading,
  error,
  onRetry,
  onSelectMetric,
  onSelectPost,
  onSeeAllPosts,
}) => {
  const reach = findKpi(data, ['reach', 'unique_impressions', 'impressions']);
  const engagement = findKpi(data, ['engagement']);
  const followers = findKpi(data, ['followers', 'subscribers_gained']);
  const sales =
    findKpi(data, ['sales', 'revenue', 'vendas']) ||
    data?.kpis?.find((k) => k.format === 'currency');
  const engagementRate = data?.derived?.engagementRate;

  const reachSeries = useMemo(() => {
    if (!data || !reach) return [];
    return (
      data.groups?.find((g) => g.metric === reach.metric)?.series ||
      data.series?.[reach.metric] ||
      reach.sparkline ||
      []
    );
  }, [data, reach]);

  // Taxa de engajamento média por canal: engajamento ÷ impressões (ou
  // alcance) somados por plataforma; cai para a taxa derivada do canal
  // quando os KPIs brutos não vêm. Sem denominador => canal omitido.
  const channelRates = useMemo(() => {
    const byPlatform = new Map<string, { eng: number; base: number; rates: number[] }>();
    for (const ch of data?.byChannel || []) {
      const key = platformKey(ch.identifier);
      const cur = byPlatform.get(key) || { eng: 0, base: 0, rates: [] };
      const get = (m: string) => ch.kpis?.find((k) => k.metric === m)?.total;
      const eng = get('engagement');
      const base = get('impressions') ?? get('reach') ?? get('views');
      if (eng != null && base) {
        cur.eng += eng;
        cur.base += base;
      } else if (ch.derived?.engagementRate != null) {
        cur.rates.push(ch.derived.engagementRate);
      }
      byPlatform.set(key, cur);
    }
    const order = ['instagram', 'facebook', 'tiktok', 'youtube'];
    return [...byPlatform.entries()]
      .map(([key, v]) => ({
        key,
        rate: v.base ? v.eng / v.base : v.rates.length ? v.rates.reduce((a, b) => a + b, 0) / v.rates.length : null,
      }))
      .filter((r): r is { key: string; rate: number } => r.rate != null && Number.isFinite(r.rate))
      .sort((a, b) => {
        const ia = order.indexOf(a.key);
        const ib = order.indexOf(b.key);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || b.rate - a.rate;
      })
      .slice(0, 6);
  }, [data]);

  const topPosts = useMemo(
    () =>
      [...(posts || [])]
        .sort(
          (a, b) =>
            (b.metrics?.engagement ?? b.metrics?.likes ?? 0) -
            (a.metrics?.engagement ?? a.metrics?.likes ?? 0)
        )
        .slice(0, 4),
    [posts]
  );

  const followersValue =
    followers && followers.previousTotal != null
      ? `${followers.total - followers.previousTotal >= 0 ? '+' : '−'}${nfInt.format(Math.abs(followers.total - followers.previousTotal))}`
      : followers
        ? nfCompact.format(followers.total)
        : undefined;

  if (error && !data)
    return (
      <div className={`${modeloBCard} p-[22px] mobile:p-[16px]`} role="alert">
        <p className="text-[15px] text-[#2b362e]">
          Não foi possível carregar os resultados agora.
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-[12px] min-h-[44px] rounded-[10px] bg-[#3d9a50] px-[18px] text-[14px] font-semibold text-white hover:bg-[#2e7d40]"
          >
            Tentar novamente
          </button>
        )}
      </div>
    );

  if (loading && !data)
    return (
      <div
        className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 xl:grid-cols-4"
        role="status"
        aria-label="Carregando resultados"
        aria-busy="true"
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${modeloBCard} h-[150px] animate-pulse p-[18px]`}>
            <div className="h-[34px] w-[120px] rounded-[9px] bg-[#eef1ee]" />
            <div className="mt-[16px] h-[36px] w-[90px] rounded-[8px] bg-[#eef1ee]" />
          </div>
        ))}
      </div>
    );

  const maxRate = Math.max(...channelRates.map((r) => r.rate), 0.0001);

  return (
    <div className="flex flex-col gap-[20px]">
      <section className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores principais">
        <KpiCard
          label="Alcance"
          icon={<Icon bg={modeloB.green}><svg {...svgProps}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg></Icon>}
          value={reach ? nfCompact.format(reach.total) : undefined}
          delta={reach?.percentageChange}
          emptyText="Sem dados de alcance ainda. Conecte um canal para começar a medir."
          onClick={reach && onSelectMetric ? () => onSelectMetric(reach.metric) : undefined}
        />
        <KpiCard
          label="Engajamento"
          icon={<Icon bg={modeloB.pink}><svg {...svgProps} fill="currentColor" stroke="none"><path d="M12 21s-7.5-4.7-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.4h4C15 6.1 16.4 5 18.4 5c3.4 0 5.3 3.6 3.6 6.7C19.5 16.3 12 21 12 21Z" transform="scale(.92) translate(1,0)" /></svg></Icon>}
          value={
            engagementRate != null
              ? `${(engagementRate * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
              : engagement
                ? nfCompact.format(engagement.total)
                : undefined
          }
          delta={engagement?.percentageChange}
          emptyText="Sem dados de engajamento ainda neste período."
          onClick={engagement && onSelectMetric ? () => onSelectMetric(engagement.metric) : undefined}
        />
        <KpiCard
          label="Seguidores"
          icon={<Icon bg={modeloB.blue}><svg {...svgProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.5 15.4c1.6.7 2.7 2.2 3.1 4.6" /></svg></Icon>}
          value={followersValue}
          delta={followers?.percentageChange}
          emptyText="Sem dados de seguidores ainda neste período."
          onClick={followers && onSelectMetric ? () => onSelectMetric(followers.metric) : undefined}
        />
        <KpiCard
          label="Vendas"
          icon={<Icon bg={modeloB.orange}><svg {...svgProps}><path d="M5 8h14l-1.2 12H6.2L5 8Z" /><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" /></svg></Icon>}
          value={sales ? nfBRL.format(sales.total) : undefined}
          delta={sales?.percentageChange}
          emptyText="Sem dados de vendas conectados. Quando uma fonte de vendas for ligada, o total aparece aqui."
        />
      </section>

      <section className="grid grid-cols-1 gap-[16px] xl:grid-cols-[1.35fr_1fr]">
        <div className={`${modeloBCard} p-[22px] mobile:p-[16px] min-w-0`}>
          <h2 className="text-[21px] font-bold tracking-tight">Alcance ao longo do tempo</h2>
          <p className="mb-[14px] mt-[2px] text-[14px] text-[#5c6a60]">Total de contas alcançadas no período</p>
          <ReachChart points={reachSeries} />
        </div>
        <div className={`${modeloBCard} p-[22px] mobile:p-[16px] min-w-0`}>
          <h2 className="text-[21px] font-bold tracking-tight">Engajamento por canal</h2>
          <p className="mb-[18px] mt-[2px] text-[14px] text-[#5c6a60]">Taxa de engajamento média</p>
          {channelRates.length ? (
            <ul className="flex flex-col gap-[18px]">
              {channelRates.map(({ key, rate }) => (
                <li key={key} className="flex items-center gap-[12px]">
                  <PlatformBadge identifier={key} />
                  <span className="w-[92px] mobile:w-[72px] shrink-0 truncate text-[15px] font-medium">{platformLabel(key)}</span>
                  <span className="h-[22px] min-w-[40px] flex-1 overflow-hidden rounded-[7px] bg-[#eef1ee]">
                    <span
                      className="block h-full rounded-[7px]"
                      style={{ width: `${Math.max(4, (rate / maxRate) * 100)}%`, background: modeloB.platform[key] || modeloB.green }}
                    />
                  </span>
                  <span className="w-[58px] shrink-0 text-right text-[16px] font-bold tabular-nums">
                    {(rate * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>Sem taxa de engajamento por canal ainda. Ela aparece após a primeira coleta dos canais conectados.</EmptyNote>
          )}
        </div>
      </section>

      <section aria-label="Melhores posts">
        <div className="mb-[14px] flex items-center justify-between gap-[12px]">
          <h2 className="text-[26px] font-bold tracking-tight text-[#17201a]">Melhores posts</h2>
          {onSeeAllPosts && topPosts.length > 0 && (
            <button
              type="button"
              onClick={onSeeAllPosts}
              className="inline-flex min-h-[44px] shrink-0 items-center text-[15px] font-semibold text-[#2e7d40] hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#3d9a50]/60 rounded-[6px]"
            >
              Ver todos →
            </button>
          )}
        </div>
        {postsLoading && !topPosts.length ? (
          <div
            className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 xl:grid-cols-4"
            role="status"
            aria-label="Carregando melhores posts"
            aria-busy="true"
          >
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${modeloBCard} h-[260px] animate-pulse`} />
            ))}
          </div>
        ) : topPosts.length ? (
          <div className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 xl:grid-cols-4">
            {topPosts.map((post) => {
              const key = platformKey(post.integration.identifier);
              const likes = post.metrics?.likes ?? post.metrics?.total_likes ?? post.metrics?.reactions;
              const comments = post.metrics?.comments;
              const views = post.metrics?.views ?? post.metrics?.video_views ?? post.metrics?.impressions;
              const reachM = post.metrics?.reach;
              return (
                <article key={post.postId} className={`${modeloBCard} overflow-hidden`}>
                  <button
                    type="button"
                    onClick={() => onSelectPost?.(post.postId)}
                    className="block w-full text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3d9a50]/60"
                    aria-label={`Abrir post: ${post.content?.slice(0, 80) || 'sem título'}`}
                  >
                    {/* A API de analytics não expõe a mídia do post; a capa é um
                        fundo da plataforma com o trecho do conteúdo, sem foto falsa. */}
                    <div
                      className="relative flex h-[150px] items-end p-[14px]"
                      style={{ background: `linear-gradient(135deg, ${key === 'instagram' ? '#7b5cd6,#d65aa0' : key === 'facebook' ? '#3b6fd4,#7aa5e8' : key === 'youtube' ? '#e23b3b,#f08a5d' : key === 'tiktok' ? '#16181d,#3a3f4a' : '#3d9a50,#7fbf8a'})` }}
                    >
                      <span className="absolute left-[12px] top-[12px] rounded-[9px] bg-white/95 p-[3px]">
                        <PlatformBadge identifier={post.integration.identifier} size={24} />
                      </span>
                      <p className="line-clamp-3 text-[15px] font-semibold leading-[20px] text-white [text-shadow:0_1px_8px_rgba(0,0,0,.35)]">
                        {post.content?.trim() || 'Post sem texto'}
                      </p>
                    </div>
                    <div className="p-[16px]">
                      <div className="flex items-start gap-[10px]">
                        <PlatformBadge identifier={post.integration.identifier} size={28} />
                        <h3 className="line-clamp-2 min-h-[40px] text-[15px] font-semibold leading-[20px]">
                          {post.content?.trim() || 'Post sem título'}
                        </h3>
                      </div>
                      <div className="mt-[12px] flex flex-col gap-[6px] text-[14px] text-[#2b362e]">
                        {likes != null && <span>♡ {nfCompact.format(likes)} curtidas</span>}
                        {comments != null && (
                          <span className="w-fit rounded-full bg-[#eef1ee] px-[10px] py-[2px] text-[13px]">▶ {nfCompact.format(comments)} comentários</span>
                        )}
                        {views != null && (
                          <span className="w-fit rounded-full bg-[#eef1ee] px-[10px] py-[2px] text-[13px]">▶ {nfCompact.format(views)} visualizações</span>
                        )}
                        {reachM != null && (
                          <span className="w-fit rounded-full bg-[#eef1ee] px-[10px] py-[2px] text-[13px]">Alcance {nfCompact.format(reachM)}</span>
                        )}
                        {likes == null && comments == null && views == null && reachM == null && (
                          <span className="text-[#8a978d]">Sem métricas coletadas ainda</span>
                        )}
                      </div>
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={`${modeloBCard} p-[22px] mobile:p-[16px] min-w-0`}>
            <EmptyNote>Nenhum post com métricas neste período ainda. Publique ou conecte um canal para ver os melhores posts aqui.</EmptyNote>
          </div>
        )}
      </section>
    </div>
  );
};
