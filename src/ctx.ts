import type { Config } from './config.ts';
import type { Db } from './db/index.ts';
import type { RpcClient } from './chain/rpc.ts';

export interface Ctx {
  cfg: Config;
  db: Db;
  rpc: RpcClient;
}
