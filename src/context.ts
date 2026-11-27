import type { Config } from './config.ts';
import { Db } from './db/index.ts';
import { RpcClient, HttpTransport, type Transport } from './chain/rpc.ts';
import { FakeChain } from './chain/fakechain.ts';
import type { Ctx } from './ctx.ts';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randHex } from './util.ts';

/** Persistent data-encryption key: CW_DATA_KEY, else a generated 0600 key file beside the database (kept out of git). */
function resolveDataKey(cfg: Config, dbPath: string): string {
  if (cfg.dataKey) return cfg.dataKey;
  if (dbPath === ':memory:') return randHex(32);
  const f = join(dirname(dbPath), '.datakey');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  mkdirSync(dirname(f), { recursive: true });
  const k = randHex(32);
  writeFileSync(f, k + '\n', { mode: 0o600 });
  return k;
}

export function createContext(cfg: Config, opts: { transport?: Transport; dbPath?: string } = {}): Ctx {
  const dbPath = opts.dbPath ?? cfg.dbPath;
  const db = new Db(dbPath);
  cfg = { ...cfg, dataKey: resolveDataKey(cfg, dbPath) };
  const transport = opts.transport ?? (cfg.rpcUrl ? new HttpTransport(cfg.rpcUrl, cfg.rpcRps) : new FakeChain());
  const rpc = new RpcClient(transport, { cacheMs: cfg.rpcUrl ? 15_000 : 0 });
  (rpc as unknown as { transportData: () => Transport }).transportData = () => transport;
  return { cfg, db, rpc };
}
