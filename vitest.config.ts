import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// One Vitest run covers every workspace (T009). Each project keeps its own environment.
// Note: Vitest 5 replaced `vitest.workspace.ts` with `test.projects` in the root config.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['packages/*/src/**', 'apps/*/src/**', 'tools/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.test.tsx'],
    },
    projects: [
      {
        test: {
          name: 'shared',
          root: './packages/shared',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'server',
          root: './apps/server',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
          // Integration tests start a real mongod; give the first download time.
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
      {
        test: {
          name: 'desktop',
          root: './apps/desktop',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          root: './apps/web',
          include: ['tests/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['./tests/setup.ts'],
        },
      },
      {
        test: {
          name: 'tools',
          root: './tools',
          include: ['**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
