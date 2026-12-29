// Organicat — modelo B design tokens (light, green, rounded cards).
// Shared by the modelo-B screens; values sampled from the reference boards
// in ~/workspace/organicat/frontend-direcoes (resultados / visão geral).
export const modeloB = {
  bg: '#f3f5f3',
  surface: '#ffffff',
  surfaceMuted: '#eef1ee',
  border: '#e3e8e3',
  text: '#17201a',
  muted: '#5c6a60',
  faint: '#8a978d',
  green: '#3d9a50',
  greenDark: '#2e7d40',
  greenSoft: '#e6f3e8',
  pink: '#ef5b8f',
  blue: '#3b82d6',
  orange: '#f07f2e',
  radiusCard: 16,
  radiusPill: 999,
  shadowCard: '0 1px 2px rgba(23,32,26,.05), 0 8px 24px rgba(23,32,26,.05)',
  platform: {
    instagram: 'linear-gradient(90deg,#7b5cd6,#d65aa0)',
    facebook: '#3b6fd4',
    tiktok: '#16181d',
    youtube: '#e23b3b',
  } as Record<string, string>,
} as const;

export const modeloBCard =
  'bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] text-[#17201a]';
