/** Starts ChainWatch on the synthetic fixture chain with throw-away local test accounts for the Playwright suite. */
import { rmSync, writeFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { loadConfig } from '../src/config.ts';
import { createContext } from '../src/context.ts';
import { createApp } from '../src/app.ts';
import { seedFixture } from '../src/services/seed.ts';
import * as auth from '../src/services/auth.ts';

export const E2E_PASSWORD = 'e2e-local-test-passphrase';
const dbPath = 'data/e2e.db';
for (const s of ['', '-wal', '-shm']) rmSync(dbPath + s, { force: true });
const cfg = loadConfig({ ...process.env, CW_DB_PATH: dbPath, NODE_ENV: 'test' });
const ctx = createContext(cfg);
await seedFixture(ctx);
for (const [email, role] of [['e2e-researcher@example.test', 'researcher'], ['e2e-developer@example.test', 'developer'], ['e2e-user@example.test', 'user']] as const) {
  await auth.register(ctx, email, E2E_PASSWORD, role);
}
const admin = await auth.register(ctx, 'e2e-admin@example.test', E2E_PASSWORD, 'platform_admin');
const secret = auth.beginTotp(ctx, admin.user!.id);
auth.confirmTotp(ctx, admin.user!.id, (await import('../src/security/password.ts')).totpAt(secret, Date.now()));
writeFileSync('data/e2e-admin-totp.txt', secret); // lets the browser suite sign in as the admin deterministically
console.log(JSON.stringify({ e2eAdminTotpSecret: secret })); // local throw-away secret for the test run only
const app = createApp(ctx, { log: () => {} });
serve({ fetch: app.fetch, port: cfg.port, hostname: '127.0.0.1' });
