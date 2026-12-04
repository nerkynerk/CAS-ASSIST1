import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/db/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'db',
          include: ['test/db/**/*.test.ts'],
          // Each file boots PGlite and applies the full migration chain.
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
