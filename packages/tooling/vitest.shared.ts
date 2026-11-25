import { defineConfig } from 'vitest/config';

// Resolve workspace packages to their TypeScript sources (the "development"
// export condition), so tests never need a build of their dependencies first.
export default defineConfig({
  resolve: { conditions: ['development'] },
  ssr: { resolve: { conditions: ['development'] } },
  test: { include: ['src/**/*.test.ts'] },
});
