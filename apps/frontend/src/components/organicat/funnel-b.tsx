import type { CSSProperties } from 'react';
import { modeloB, modeloBCard } from './modelo-b/theme';

// Organicat funnel (auth / setup / billing / landing) — modelo B skin.
// The legacy screens are built on the --new-* theme tokens (dark/blue by
// default) and shared primitives (Button/Input) that read those tokens.
// Redefining the tokens on a funnel wrapper restyles every descendant —
// including shared primitives and embedded tabs — to modelo B without
// touching form logic, gates, or the global theme other screens use.
export const funnelBVars = {
  '--new-bgColor': modeloB.bg,
  '--new-bgColorInner': modeloB.surface,
  '--new-border': modeloB.border,
  '--new-sep': modeloB.border,
  '--new-settings': modeloB.surface,
  '--new-bgLineColor': modeloB.border,
  '--new-blockSeparator': modeloB.border,
  '--new-col-color': modeloB.border,
  '--new-table-border': modeloB.border,
  '--new-table-header': modeloB.surfaceMuted,
  '--new-table-text': modeloB.muted,
  '--new-table-text-focused': modeloB.greenDark,
  '--new-textColor': '23 32 26',
  '--new-textItemBlur': modeloB.muted,
  '--new-textItemFocused': modeloB.greenDark,
  '--new-boxFocused': modeloB.greenSoft,
  '--new-box-hover': modeloB.surfaceMuted,
  '--new-btn-primary': modeloB.green,
  '--new-btn-primary-accent': modeloB.greenDark,
  '--new-btn-simple': modeloB.surfaceMuted,
  '--new-btn-text': modeloB.text,
  '--new-gray': modeloB.faint,
  '--new-input-text': modeloB.muted,
  '--new-ai-btn': modeloB.green,
  '--new-danger-text': '#b91c1c',
  '--heading-h1': modeloB.text,
  '--heading-accent': modeloB.greenDark,
} as CSSProperties;

// Page shell: light B background, dark-green-ink text, pill buttons.
// Card-shaped buttons (plan pickers, FAQ headers) opt out locally with an
// important rounded-[16px]! / rounded-[8px]! class.
export const funnelBPage =
  'bg-[#f3f5f3] text-[#17201a] [&_button]:rounded-full';

export const funnelBCard = modeloBCard;

export const funnelBPillPrimary =
  'inline-flex items-center justify-center gap-[8px] rounded-full bg-[#3d9a50] px-[24px] py-[13px] text-[15px] font-[600] text-white transition-colors hover:bg-[#2e7d40] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#3d9a50]/60';

export const funnelBPillSecondary =
  'inline-flex items-center justify-center gap-[8px] rounded-full border border-[#c9d4c9] bg-white px-[24px] py-[13px] text-[15px] font-[600] text-[#17201a] transition-colors hover:bg-[#e6f3e8] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#3d9a50]/60';
