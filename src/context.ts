import type { Config } from './config.ts';
import { Db } from './db/index.ts';
import { RpcClient, HttpTransport, type Transport } from './chain/rpc.ts';
import { FakeChain } from './chain/fakechain.ts';
import type { Ctx } from './ctx.ts';

export function createContext(cfg: Config, opts: { transport?: Transport; dbPath?: string } = {}): Ctx {
  const db = new Db(opts.dbPath ?? cfg.dbPath);
  const transport = opts.transport ?? (cfg.rpcUrl ? new HttpTransport(cfg.rpcUrl, cfg.rpcRps) : new FakeChain());
  const rpc = new RpcClient(transport, { cacheMs: cfg.rpcUrl ? 15_000 : 0 });
  (rpc as unknown as { transportData: () => Transport }).transportData = () => transport;
  return { cfg, db, rpc };
}
