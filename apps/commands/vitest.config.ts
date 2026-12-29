import { defineConfig } from 'vitest/config';
import fs from 'fs';
import path from 'path';

// Exact per-provider aliases derived from the packages that actually exist
// (audit D-15): a catch-all regex masked a nonexistent provider package as
// a late resolution error and misresolved subpath imports
// (@postmill-ai/provider-x/sub -> libraries/providers/x/sub/src). Only the
// bare package name resolves here; subpaths fail loudly.
const providersDir = path.resolve(__dirname, '../../libraries/providers');
const providerAliases = fs
  .readdirSync(providersDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'kernel')
  .map((entry) => ({
    find: new RegExp(`^@postmill-ai/provider-${entry.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
    replacement: path.join(providersDir, entry.name, 'src'),
  }));

export default defineConfig({
  resolve: {
    conditions: ['require', 'node', 'import', 'default'],
    alias: [
      { find: '@postmill-ai/commands', replacement: path.resolve(__dirname, 'src') },
      { find: '@postmill-ai/nestjs-libraries', replacement: path.resolve(__dirname, '../../libraries/nestjs-libraries/src') },
      { find: '@postmill-ai/helpers', replacement: path.resolve(__dirname, '../../libraries/helpers/src') },
      { find: '@postmill-ai/react', replacement: path.resolve(__dirname, '../../libraries/react-shared-libraries/src') },
      { find: '@postmill-ai/backend', replacement: path.resolve(__dirname, '../backend/src') },
      { find: '@postmill-ai/provider-kernel', replacement: path.resolve(__dirname, '../../libraries/providers/kernel/src') },
      { find: 'nestjs-command', replacement: path.resolve(__dirname, '../../node_modules/nestjs-command/dist/index.js') },
      ...providerAliases,
    ],
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
