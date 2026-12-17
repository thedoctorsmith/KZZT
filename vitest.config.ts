import { defineConfig } from 'vitest/config';

// Unit tests of every package (`pnpm test`); no database or network needed
export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/*/src/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
  },
});
