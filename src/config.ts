import { randHex } from './util.ts';

export interface Config {
  port: number;
  host: string;
  dbPath: string;
  /** Fixture mode when rpcUrl is empty: the synthetic in-process chain is used. */
  rpcUrl: string;
  chainId: number;
  networkName: string;
  rpcRps: number;
  paidFeatures: boolean;
  sessionSecret: string;
  dataKey: string;
  secureCookies: boolean;
  slitherPath: string;
  trustProxy: boolean;
  quickCheckPerHour: number;
  anonPerMinute: number;
  apiDefaultPerMinute: number;
  maxSourceBytes: number;
  maxUploadBytes: number;
  maxImportBytes: number;
  env: string;
}

const bool = (v: string | undefined, d = false): boolean => (v === undefined ? d : ['1', 'true', 'yes'].includes(v.toLowerCase()));
const int = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v !== undefined && Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const rpcUrl = env.CW_RPC_URL ?? '';
  const live = rpcUrl !== '';
  return {
    port: int(env.CW_PORT, 4480),
    host: env.CW_HOST ?? '127.0.0.1',
    dbPath: env.CW_DB_PATH ?? 'data/chainwatch.db',
    rpcUrl,
    chainId: int(env.CW_CHAIN_ID, live ? 1 : 424242),
    networkName: env.CW_NETWORK_NAME ?? (live ? 'Ethereum mainnet' : 'SYNTHETIC FIXTURE CHAIN'),
    rpcRps: int(env.CW_RPC_RPS, 2),
    paidFeatures: bool(env.CW_PAID_FEATURES, false),
    sessionSecret: env.CW_SESSION_SECRET ?? randHex(32),
    dataKey: env.CW_DATA_KEY ?? '',
    secureCookies: bool(env.CW_SECURE_COOKIES, false),
    slitherPath: env.CW_SLITHER_PATH ?? '',
    trustProxy: bool(env.CW_TRUST_PROXY, false),
    quickCheckPerHour: int(env.CW_QUICK_PER_HOUR, 10),
    anonPerMinute: int(env.CW_ANON_PER_MINUTE, 120),
    apiDefaultPerMinute: int(env.CW_API_PER_MINUTE, 60),
    maxSourceBytes: int(env.CW_MAX_SOURCE_BYTES, 100_000),
    maxUploadBytes: int(env.CW_MAX_UPLOAD_BYTES, 5_000_000),
    maxImportBytes: int(env.CW_MAX_IMPORT_BYTES, 1_000_000),
    env: env.NODE_ENV ?? 'development',
  };
}
