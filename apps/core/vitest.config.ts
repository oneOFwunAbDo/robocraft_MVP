import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../../packages/tooling/vitest.shared.ts';

export default mergeConfig(
  shared,
  defineConfig({
    test: {
      include: ['src/**/*.test.ts', 'test/**/*.e2e.test.ts'],
      testTimeout: 30_000,
      hookTimeout: 120_000,
    },
  }),
);
