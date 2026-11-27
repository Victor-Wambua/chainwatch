import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4482', trace: 'off' },
  webServer: {
    command: 'node scripts/e2e-server.ts',
    url: 'http://127.0.0.1:4482/healthz',
    reuseExistingServer: false,
    timeout: 60_000,
    env: { CW_PORT: '4482', CW_API_PER_MINUTE: '6', CW_ANON_PER_MINUTE: '2000', CW_QUICK_PER_HOUR: '500' },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
