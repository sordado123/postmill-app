export const DEFAULT_STRATEGY = { pillars: ['Educação','Bastidores','Produto e uso'], goal: '', seasonality: '', events: [] as Array<{ date: string; title: string }>, metric: 'reach', target: null as number | null, localTime: '09:00', weeklyBudgetCents: null as number | null, estimatedPieceCostCents: null as number | null, strictBudget: false, campaignId: null as string | null };
export const normalizeTopic = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const words = (value: string) => new Set(normalizeTopic(value).split(' ').filter(v => v.length > 2));
export function similarity(a: string, b: string) {
  const x=words(a), y=words(b), union=new Set([...x,...y]); return union.size ? [...x].filter(v=>y.has(v)).length / union.size : 0;
}
export function usableSource(source: { enabled: boolean; authorized: boolean; rights: string; permissionExpiresAt?: Date | string | null }, now = Date.now()) {
  return source.enabled && source.authorized && source.rights !== 'UNVERIFIED' && (!source.permissionExpiresAt || new Date(source.permissionExpiresAt).getTime() > now);
}
export function compareObservations(items: any[]) {
  return items.map(item => {
    const measuredAge = item.publishedAt ? (new Date(item.measuredAt).getTime()-new Date(item.publishedAt).getTime())/3600000 : null;
    const timingValid = item.measurementReliable && item.windowHours > 0 && measuredAge !== null
      && Math.abs(measuredAge-item.windowHours) <= Math.max(2,item.windowHours*0.15);
    const peerRows = timingValid ? items.filter(peer => peer.externalId !== item.externalId && peer.sourceId === item.sourceId && peer.author === item.author && peer.format === item.format
      && peer.windowHours === item.windowHours && peer.measurementReliable && peer.views != null && peer.publishedAt
      && Math.abs((new Date(peer.measuredAt).getTime()-new Date(peer.publishedAt).getTime())/3600000-peer.windowHours) <= Math.max(2,peer.windowHours*0.15)) : [];
    const uniquePeers=new Map<string,number>();
    for(const peer of peerRows)if(!uniquePeers.has(peer.externalId))uniquePeers.set(peer.externalId,peer.views);
    const peers=[...uniquePeers.values()].sort((a,b)=>a-b);
    const median = peers.length >= 3 ? (peers[Math.floor((peers.length-1)/2)] + peers[Math.floor(peers.length/2)])/2 : null;
    return { ...item, comparison: { comparable: !!timingValid && item.views != null && median !== null && median > 0,
      sampleSize: peers.length, median, multiplier: item.views != null && median != null && median > 0 ? Math.round(item.views/median*100)/100 : null,
      reason: !timingValid ? 'WINDOW_UNVERIFIED' : peers.length < 3 ? 'INSUFFICIENT_HISTORY' : median === 0 ? 'ZERO_BASELINE' : item.views == null ? 'METRIC_UNKNOWN' : 'COMPARABLE' } };
  });
}
