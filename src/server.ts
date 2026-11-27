import { serve } from '@hono/node-server';
import { loadConfig } from './config.ts';
import { createContext } from './context.ts';
import { createApp } from './app.ts';
import { seedFixture } from './services/seed.ts';

const cfg = loadConfig();
const ctx = createContext(cfg);
if (!cfg.rpcUrl) {
  const r = await seedFixture(ctx);
  console.log(JSON.stringify({ msg: 'synthetic fixture chain loaded', ...r }));
}
const app = createApp(ctx);
const server = serve({ fetch: app.fetch, port: cfg.port, hostname: cfg.host }, (i) => {
  console.log(JSON.stringify({ msg: 'chainwatch listening', host: cfg.host, port: i.port, network: cfg.networkName, chainId: cfg.chainId, paidFeatures: cfg.paidFeatures }));
});
const stop = (): void => { server.close(); ctx.db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
