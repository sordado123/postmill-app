import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Vitest starts in the monorepo root, Next starts in the frontend workspace.
const walletStyles = resolve('apps/frontend/wallet-styles.cjs');

/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    [existsSync(walletStyles) ? walletStyles : resolve('wallet-styles.cjs')]: {},
    '@tailwindcss/postcss': {},
  },
};

export default config;
