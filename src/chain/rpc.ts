/**
 * Provider-agnostic, READ-ONLY JSON-RPC adapter.
 *
 * Only the methods in READ_METHODS can be sent. There is deliberately no code path in ChainWatch that
 * signs, builds or broadcasts a transaction; write methods are rejected here before reaching any transport.
 */
import { isAddress } from '../util.ts';

export const READ_METHODS: ReadonlySet<string> = new Set([
  'eth_chainId',
  'net_version',
  'eth_blockNumber',
  'eth_getBlockByNumber',
  'eth_getBlockByHash',
  'eth_getTransactionByHash',
  'eth_getTransactionReceipt',
  'eth_getCode',
  'eth_getBalance',
  'eth_getLogs',
  'eth_getStorageAt',
  'eth_getTransactionCount',
  'eth_call',
]);

/** Methods that must never be reachable (kept for the guard test and for documentation). */
export const FORBIDDEN_METHOD_PATTERNS = [/^eth_send/i, /^eth_sign/i, /^personal_/i, /^eth_submit/i, /^eth_accounts$/i, /^eth_requestAccounts$/i, /^wallet_/i, /^debug_/i, /^miner_/i, /^admin_/i, /^txpool_/i, /^engine_/i];

export class ReadOnlyViolation extends Error {
  constructor(method: string) {
    super(`RPC method not permitted (ChainWatch is read-only): ${method}`);
    this.name = 'ReadOnlyViolation';
  }
}
export class RpcError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
    this.name = 'RpcError';
  }
}

export interface Transport {
  send(method: string, params: unknown[]): Promise<unknown>;
}

export interface RpcOptions {
  rps?: number;
  cacheMs?: number;
  now?: () => number;
}

export class RpcClient {
  private transport: Transport;
  private cache = new Map<string, { at: number; value: unknown }>();
  private cacheMs: number;
  private now: () => number;
  public calls = 0;
  public cacheHits = 0;
  constructor(transport: Transport, opts: RpcOptions = {}) {
    this.transport = transport;
    this.cacheMs = opts.cacheMs ?? 15_000;
    this.now = opts.now ?? Date.now;
  }

  async request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    if (!READ_METHODS.has(method) || FORBIDDEN_METHOD_PATTERNS.some((r) => r.test(method))) throw new ReadOnlyViolation(method);
    const key = method + JSON.stringify(params);
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.cacheMs) {
      this.cacheHits++;
      return hit.value as T;
    }
    this.calls++;
    const value = await this.transport.send(method, params);
    this.cache.set(key, { at: this.now(), value });
    if (this.cache.size > 5000) this.cache.delete(this.cache.keys().next().value as string);
    return value as T;
  }

  chainId = async (): Promise<number> => Number(BigInt(await this.request<string>('eth_chainId')));
  blockNumber = async (): Promise<number> => Number(BigInt(await this.request<string>('eth_blockNumber')));
  getBlock = (n: number | 'latest', full = true): Promise<RpcBlock | null> =>
    this.request('eth_getBlockByNumber', [typeof n === 'number' ? '0x' + n.toString(16) : n, full]);
  getTx = (h: string): Promise<RpcTx | null> => this.request('eth_getTransactionByHash', [h]);
  getReceipt = (h: string): Promise<RpcReceipt | null> => this.request('eth_getTransactionReceipt', [h]);
  getCode = (a: string, block: number | 'latest' = 'latest'): Promise<string> => this.request('eth_getCode', [a, tag(block)]);
  getBalance = async (a: string, block: number | 'latest' = 'latest'): Promise<bigint> => BigInt(await this.request<string>('eth_getBalance', [a, tag(block)]));
  getStorageAt = (a: string, slot: string, block: number | 'latest' = 'latest'): Promise<string> => this.request('eth_getStorageAt', [a, slot, tag(block)]);
  getLogs = (f: { address?: string; topics?: (string | null)[]; fromBlock: number; toBlock: number }): Promise<RpcLog[]> =>
    this.request('eth_getLogs', [{ ...f, fromBlock: '0x' + f.fromBlock.toString(16), toBlock: '0x' + f.toBlock.toString(16) }]);
  /** Read-only contract call. Returns null when the call reverts. */
  async call(to: string, data: string, block: number | 'latest' = 'latest'): Promise<string | null> {
    try {
      return await this.request<string>('eth_call', [{ to, data }, tag(block)]);
    } catch (e) {
      if (e instanceof RpcError) return null;
      throw e;
    }
  }
}
const tag = (b: number | 'latest'): string => (b === 'latest' ? 'latest' : '0x' + b.toString(16));

export interface RpcTx { hash: string; blockNumber: string; from: string; to: string | null; value: string; input: string; transactionIndex: string; gas?: string; gasPrice?: string; nonce?: string }
export interface RpcLog { address: string; topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string }
export interface RpcReceipt { transactionHash: string; status: string; gasUsed: string; effectiveGasPrice?: string; contractAddress: string | null; logs: RpcLog[]; blockNumber: string }
export interface RpcBlock { number: string; hash: string; timestamp: string; transactions: RpcTx[] }

/** HTTP JSON-RPC transport with a simple minimum-interval rate limiter. Used only when CW_RPC_URL is configured. */
export class HttpTransport implements Transport {
  private url: string;
  private minIntervalMs: number;
  private last = 0;
  private id = 1;
  constructor(url: string, rps = 2) {
    this.url = url;
    this.minIntervalMs = Math.ceil(1000 / Math.max(rps, 0.1));
  }
  async send(method: string, params: unknown[]): Promise<unknown> {
    if (!READ_METHODS.has(method)) throw new ReadOnlyViolation(method);
    const wait = this.last + this.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    const res = await fetch(this.url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.id++, method, params }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const j = (await res.json()) as { result?: unknown; error?: { code: number; message: string } };
    if (j.error) throw new RpcError(j.error.code, j.error.message);
    return j.result;
  }
}

export const looksLikeAddress = isAddress;
