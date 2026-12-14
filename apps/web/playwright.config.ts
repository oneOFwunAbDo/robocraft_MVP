import { defineConfig, devices } from '@playwright/test';

const CORE = 'http://127.0.0.1:3100';
const WEB = 'http://localhost:4173';

/**
 * Browser e2e: the real core (built, with real pg-boss) using the offline demo model and fast
 * escalation timings, plus the web app pointed at it. e2e/start-core.mjs makes a fresh database first.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: WEB, trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: [
    {
      command: 'node --enable-source-maps e2e/start-core.mjs',
      url: `${CORE}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'development',
        PORT: '3100',
        CORS_ORIGINS: WEB,
        ESCALATION_PUSH_AFTER_S: '0',
        ESCALATION_RING_AFTER_S: '3',
        RING_TIMEOUT_S: '60',
        FRIDAY__LLM__ADAPTER: 'demo',
        FRIDAY__LLM__DELAY_MS: '0',
        // Offline and repeatable: orders are recorded, not emailed.
        FRIDAY__SUPPLIER__ADAPTER: 'demo',
      },
      stdout: 'ignore',
    },
    {
      command: 'pnpm exec vite dev --port 4173 --strictPort',
      url: WEB,
      // Vite's first start can be slow on a mounted Windows drive (WSL).
      timeout: 180_000,
      reuseExistingServer: false,
      env: { VITE_API_URL: CORE },
    },
  ],
});
