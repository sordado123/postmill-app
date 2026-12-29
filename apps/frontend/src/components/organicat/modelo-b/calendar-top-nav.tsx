'use client';

import React, { FC } from 'react';
import { modeloB } from './theme';

/**
 * Modelo B leaf logo. The calendar screen used to render its own top nav
 * from this module; navigation is now the single app nav in ./app-nav
 * (rendered by the (site) shell), so only the shared logo lives here —
 * canais-screen, instagram-preview and criar-post-phone-preview import it.
 */
export const LeafLogo: FC<{ size?: number }> = ({ size = 44 }) => (
  <span
    className="flex items-center justify-center shrink-0"
    style={{
      width: size,
      height: size,
      borderRadius: 12,
      backgroundColor: modeloB.greenSoft,
    }}
    aria-hidden="true"
  >
    <svg
      width={size * 0.58}
      height={size * 0.58}
      viewBox="0 0 24 24"
      fill="none"
      stroke={modeloB.greenDark}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 20A7 7 0 0 1 4 13c0-4 3-8 8-9 3-.6 6-.5 8 0-.3 2-.8 5-2 8-1.6 4-4 8-7 8Z" />
      <path d="M4 21c4-6 8-10 12-13" />
    </svg>
  </span>
);
