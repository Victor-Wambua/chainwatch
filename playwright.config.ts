import { defineConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Use an already-installed Chromium build when the one matching this Playwright version is not downloaded (no network needed).
function localChromium(): string | undefined {
  if (process.env.CW_CHROMIUM) return process.env.CW_CHROMIUM;
  const root = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const p = join(root, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  return undefined;
}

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
  projects: [{ name: 'chromium', use: { browserName: 'chromium', launchOptions: { executablePath: localChromium() } } }],
});
