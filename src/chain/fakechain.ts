/**
 * SYNTHETIC deterministic fixture chain. Every address, block, transaction and log here is invented.
 * It serves recorded-shape JSON-RPC responses (read methods only). Contract bytecode is real compiler output
 * from corpus/, but no EVM executes it: logs and storage are authored data. Nothing here describes a real contract.
 */
import { readFileSync } from 'node:fs';
import { keccakHex, bytesToHex, hexToBytes, ZERO_ADDRESS } from '../util.ts';
import { RpcError, type Transport, type RpcBlock, type RpcTx, type RpcReceipt, type RpcLog } from './rpc.ts';
import { EIP1967_IMPL_SLOT, EIP1967_ADMIN_SLOT, UPGRADED_EVENT_TOPIC } from '../analyzer/bytecode.ts';

export const FIXTURE_CHAIN_ID = 424242;
export const TRANSFER_TOPIC = keccakHex('Transfer(address,address,uint256)');
const GENESIS_TS = 1_700_000_000;

const synth = (label: string): string => '0x' + keccakHex('chainwatch-synthetic:' + label).slice(-40);
const pad32 = (hex: string): string => hex.replace(/^0x/, '').padStart(64, '0');
const num = (n: bigint | number): string => '0x' + BigInt(n).toString(16);
const abiWord = (n: bigint): string => '0x' + n.toString(16).padStart(64, '0');
const abiString = (s: string): string => {
  const b = Buffer.from(s, 'utf8').toString('hex');
  return '0x' + pad32('20') + pad32(s.length.toString(16)) + b.padEnd(Math.ceil(b.length / 64) * 64, '0');
};
const E18 = 10n ** 18n;

export interface FixtureContract {
  key: string;
  address: string;
  label: string;
  codeKey: string | null;
  token?: { name: string; symbol: string; decimals: number; supply: bigint; owner: string | null };
  hasSource: boolean;
  note: string;
}

export interface FixtureData {
  chainId: number;
  head: number;
  label: string;
  accounts: Record<string, string>;
  contracts: Record<string, FixtureContract>;
  blocks: RpcBlock[];
  receipts: Map<string, RpcReceipt>;
  txs: Map<string, RpcTx>;
  logs: RpcLog[];
  code: Map<string, string>;
  storage: Map<string, { fromBlock: number; value: string }[]>;
  calls: Map<string, Map<string, string>>;
  sources: Record<string, { file: string; contract: string; source: string }>;
  flowTxs: { victimToVault: string; drain: string };
}

interface CompiledJson { contracts: Record<string, { file: string; contract: string; runtimeHex: string; source: string }> }

export function buildFixture(): FixtureData {
  const compiled = JSON.parse(readFileSync(new URL('../../fixtures/compiled.json', import.meta.url), 'utf8')) as CompiledJson;
  const A: Record<string, string> = {};
  for (const n of ['deployer', 'alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace', 'victim', 'w1', 'w2', 'w3', 'w4', 'treasury']) A[n] = synth('eoa:' + n);

  const C: Record<string, FixtureContract> = {};
  const defC = (key: string, label: string, codeKey: string | null, hasSource: boolean, note: string, token?: FixtureContract['token']): void => {
    C[key] = { key, address: synth('contract:' + key), label, codeKey, token, hasSource, note };
  };
  defC('plain', 'SynthPlain (SYNTH-PLAIN)', 'plain_token', true, 'Fixed-supply token, no privileged functions, distributed holders.', { name: 'Synthetic Plain', symbol: 'SPLN', decimals: 18, supply: 1_000_000n * E18, owner: null });
  defC('mint', 'SynthMintCoin (SYNTH-MINT)', 'mint_owner', true, 'Owner-only mint; one holder holds most supply.', { name: 'Synthetic Mint Coin', symbol: 'SMNT', decimals: 18, supply: 1_000_000n * E18, owner: A.deployer });
  defC('blocklist', 'SynthBlockCoin (SYNTH-BLK)', 'blacklist_pause', true, 'Owner can pause and block addresses.', { name: 'Synthetic Block Coin', symbol: 'SBLK', decimals: 18, supply: 500_000n * E18, owner: A.deployer });
  defC('proxy', 'SynthProxyCoin (SYNTH-PRX)', 'upgradeable_proxy', true, 'Upgradeable proxy; implementation changed twice.', { name: 'Synthetic Proxy Coin', symbol: 'SPRX', decimals: 18, supply: 2_000_000n * E18, owner: A.deployer });
  defC('open', 'SynthOpenMint (SYNTH-OPN)', 'open_mint', true, 'Anyone can mint (synthetic faucet shape).', { name: 'Synthetic Open Mint', symbol: 'SOPN', decimals: 18, supply: 100_000n * E18, owner: null });
  defC('unverified', 'SynthUnverified (SYNTH-UNV)', 'mint_owner', false, 'Same bytecode shape as SynthMintCoin but no source is known.', { name: 'Synthetic Unverified', symbol: 'SUNV', decimals: 18, supply: 750_000n * E18, owner: A.deployer });
  defC('vault', 'SynthVault', 'vault_vuln', true, 'Ether vault with a re-entrancy-shaped withdraw (synthetic).');
  defC('hub', 'SynthHub', 'plain_wallet', true, 'Aggregating wallet contract used as a flow end point.');
  defC('impl1', 'SynthImpl v1', 'plain_token', false, 'First implementation behind SynthProxyCoin.');
  defC('impl2', 'SynthImpl v2', 'mint_owner', false, 'Second implementation behind SynthProxyCoin.');
  defC('impl3', 'SynthImpl v3', 'blacklist_pause', false, 'Current implementation behind SynthProxyCoin.');

  const code = new Map<string, string>();
  const sources: FixtureData['sources'] = {};
  for (const c of Object.values(C)) {
    if (!c.codeKey) continue;
    const art = compiled.contracts[c.codeKey];
    code.set(c.address, art.runtimeHex);
    if (c.hasSource) sources[c.address] = { file: art.file, contract: art.contract, source: art.source };
  }

  type Pending = { block: number; from: string; to: string | null; value: bigint; input: string; logs: Omit<RpcLog, 'blockNumber' | 'transactionHash' | 'logIndex'>[]; deploys?: string };
  const pending: Pending[] = [];
  const tx = (block: number, from: string, to: string | null, value: bigint, input = '0x', logs: Pending['logs'] = [], deploys?: string): void => {
    pending.push({ block, from, to, value, input, logs, deploys });
  };
  const sel = (s: string): string => keccakHex(s).slice(0, 10);
  const transferLog = (token: string, from: string, to: string, amount: bigint): Pending['logs'][number] => ({ address: token, topics: [TRANSFER_TOPIC, '0x' + pad32(from), '0x' + pad32(to)], data: abiWord(amount) });
  const tokenTransfer = (block: number, token: string, from: string, to: string, amount: bigint): void =>
    tx(block, from, token, 0n, sel('transfer(address,uint256)') + pad32(to) + pad32(amount.toString(16)), [transferLog(token, from, to, amount)]);

  // block 1..: deployments (token deploy emits mint-from-zero to the deployer)
  let b = 1;
  for (const c of Object.values(C)) {
    tx(b, A.deployer, null, 0n, '0x6080' + 'ab'.repeat(8), c.token ? [transferLog(c.address, ZERO_ADDRESS, A.deployer, c.token.supply)] : [], c.address);
    b++;
  }
  // distributions (block 12+)
  const holders = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace'];
  const plain = C.plain;
  const shares = [220n, 170n, 150n, 130n, 110n, 90n, 70n]; // per-mille of supply; remaining 60 stays with deployer
  holders.forEach((h, i) => tokenTransfer(12 + i, plain.address, A.deployer, A[h], (plain.token!.supply * shares[i]) / 1000n));
  const mint = C.mint;
  tokenTransfer(20, mint.address, A.deployer, A.alice, (mint.token!.supply * 40n) / 1000n);
  tokenTransfer(20, mint.address, A.deployer, A.bob, (mint.token!.supply * 30n) / 1000n);
  const unv = C.unverified;
  tokenTransfer(21, unv.address, A.deployer, A.carol, (unv.token!.supply * 20n) / 1000n);
  const blk = C.blocklist;
  holders.slice(0, 5).forEach((h, i) => tokenTransfer(21 + i, blk.address, A.deployer, A[h], (blk.token!.supply * BigInt(100 + i * 40)) / 1000n));
  const prx = C.proxy;
  holders.slice(0, 4).forEach((h, i) => tokenTransfer(22 + i, prx.address, A.deployer, A[h], (prx.token!.supply * BigInt(150 - i * 20)) / 1000n));
  const opn = C.open;
  tokenTransfer(23, opn.address, A.deployer, A.erin, (opn.token!.supply * 100n) / 1000n);

  // proxy upgrade events
  const upgraded = (impl: string): Pending['logs'][number] => ({ address: prx.address, topics: [UPGRADED_EVENT_TOPIC, '0x' + pad32(impl)], data: '0x' });
  tx(8, A.deployer, prx.address, 0n, sel('upgradeTo(address)') + pad32(C.impl1.address), [upgraded(C.impl1.address)]);
  tx(30, A.deployer, prx.address, 0n, sel('upgradeTo(address)') + pad32(C.impl2.address), [upgraded(C.impl2.address)]);
  tx(38, A.deployer, prx.address, 0n, sel('upgradeTo(address)') + pad32(C.impl3.address), [upgraded(C.impl3.address)]);

  // ether flow scenario ("path tracing") - victim -> vault -> w1 -> {w2, w3} -> hub / w4
  const vault = C.vault.address;
  tx(26, A.victim, vault, 5n * E18, sel('deposit()'));
  tx(27, A.treasury, vault, 1n * E18, sel('deposit()'));
  tx(31, A.w1, vault, 0n, sel('withdraw(uint256)') + pad32((6n * E18).toString(16)));
  tx(31, vault, A.w1, 6n * E18); // payout shown as a plain value transfer (internal transfers are not visible to eth_getBlock)
  tx(32, A.w1, A.w2, 3n * E18);
  tx(32, A.w1, A.w3, 2n * E18);
  tx(33, A.w2, C.hub.address, 3n * E18);
  tx(34, A.w3, C.hub.address, 3n * E18 / 2n);
  tx(34, A.w3, A.w4, 3n * E18 / 2n / 3n);
  tokenTransfer(35, plain.address, A.alice, A.w2, 5_000n * E18);
  tokenTransfer(36, plain.address, A.w2, C.hub.address, 3_000n * E18);
  tx(37, A.alice, A.bob, 1n * E18);

  pending.sort((x, y) => x.block - y.block);
  const head = 40;
  const blocks: RpcBlock[] = [];
  const receipts = new Map<string, RpcReceipt>();
  const txs = new Map<string, RpcTx>();
  const logs: RpcLog[] = [];
  const nonces = new Map<string, number>();
  let logCounter = 0;
  for (let n = 0; n <= head; n++) {
    const inBlock = pending.filter((p) => p.block === n);
    const list: RpcTx[] = [];
    inBlock.forEach((p, idx) => {
      const nonce = nonces.get(p.from) ?? 0;
      nonces.set(p.from, nonce + 1);
      const hash = keccakHex(`chainwatch-synthetic-tx:${n}:${idx}:${p.from}:${nonce}:${p.to}:${p.value}:${p.input}`);
      const t: RpcTx = { hash, blockNumber: num(n), from: p.from, to: p.to, value: num(p.value), input: p.input, transactionIndex: num(idx), gas: num(100000), gasPrice: num(0), nonce: num(nonce) };
      list.push(t);
      txs.set(hash, t);
      const rl: RpcLog[] = p.logs.map((l) => ({ ...l, blockNumber: num(n), transactionHash: hash, logIndex: num(logCounter++) }));
      logs.push(...rl);
      receipts.set(hash, { transactionHash: hash, status: '0x1', gasUsed: num(21000 + idx * 1000), effectiveGasPrice: num(0), contractAddress: p.deploys ?? null, logs: rl, blockNumber: num(n) });
    });
    blocks.push({ number: num(n), hash: keccakHex(`chainwatch-synthetic-block:${n}`), timestamp: num(GENESIS_TS + n * 12), transactions: list });
  }

  const storage = new Map<string, { fromBlock: number; value: string }[]>();
  const slotKey = (a: string, s: string): string => `${a}:${s}`;
  const w = (a: string): string => '0x' + pad32(a);
  storage.set(slotKey(prx.address, EIP1967_IMPL_SLOT), [{ fromBlock: 8, value: w(C.impl1.address) }, { fromBlock: 30, value: w(C.impl2.address) }, { fromBlock: 38, value: w(C.impl3.address) }]);
  storage.set(slotKey(prx.address, EIP1967_ADMIN_SLOT), [{ fromBlock: 8, value: w(A.deployer) }]);

  const calls = new Map<string, Map<string, string>>();
  for (const c of Object.values(C)) {
    if (!c.token) continue;
    const m = new Map<string, string>();
    m.set(sel('name()'), abiString(c.token.name));
    m.set(sel('symbol()'), abiString(c.token.symbol));
    m.set(sel('decimals()'), abiWord(BigInt(c.token.decimals)));
    m.set(sel('totalSupply()'), abiWord(c.token.supply));
    if (c.token.owner) m.set(sel('owner()'), '0x' + pad32(c.token.owner));
    calls.set(c.address, m);
  }

  const accounts: Record<string, string> = { ...A };
  return {
    chainId: FIXTURE_CHAIN_ID, head, label: 'SYNTHETIC FIXTURE CHAIN - invented data, not a real network', accounts: accounts, contracts: C, blocks, receipts, txs, logs, code, storage, calls, sources,
    flowTxs: { victimToVault: [...txs.values()].find((t) => t.from === A.victim)!.hash, drain: [...txs.values()].find((t) => t.from === vault)!.hash },
  };
}

const hexNum = (v: unknown): number => {
  if (typeof v !== 'string') throw new RpcError(-32602, 'invalid block parameter');
  if (v === 'latest' || v === 'pending' || v === 'safe' || v === 'finalized') return Number.MAX_SAFE_INTEGER;
  if (v === 'earliest') return 0;
  return Number(BigInt(v));
};

/** In-process JSON-RPC transport over the fixture. Implements read methods only; everything else is -32601. */
export class FakeChain implements Transport {
  data: FixtureData;
  requests: string[] = [];
  constructor(data: FixtureData = buildFixture()) {
    this.data = data;
  }

  async send(method: string, params: unknown[]): Promise<unknown> {
    this.requests.push(method);
    const d = this.data;
    switch (method) {
      case 'eth_chainId': return num(d.chainId);
      case 'net_version': return String(d.chainId);
      case 'eth_blockNumber': return num(d.head);
      case 'eth_getBlockByNumber': {
        const n = Math.min(hexNum(params[0]), d.head);
        const blk = d.blocks[n];
        if (!blk) return null;
        return params[1] ? blk : { ...blk, transactions: blk.transactions.map((t) => t.hash) };
      }
      case 'eth_getBlockByHash': return d.blocks.find((x) => x.hash === params[0]) ?? null;
      case 'eth_getTransactionByHash': return d.txs.get(String(params[0]).toLowerCase()) ?? null;
      case 'eth_getTransactionReceipt': return d.receipts.get(String(params[0]).toLowerCase()) ?? null;
      case 'eth_getCode': return d.code.get(String(params[0]).toLowerCase()) ?? '0x';
      case 'eth_getTransactionCount': {
        const a = String(params[0]).toLowerCase();
        let c = 0;
        for (const t of d.txs.values()) if (t.from === a) c++;
        return num(c);
      }
      case 'eth_getBalance': {
        const a = String(params[0]).toLowerCase();
        const at = Math.min(hexNum(params[1] ?? 'latest'), d.head);
        let bal = 0n;
        for (const t of d.txs.values()) {
          if (Number(BigInt(t.blockNumber)) > at) continue;
          if (t.from === a) bal -= BigInt(t.value);
          if (t.to === a) bal += BigInt(t.value);
        }
        // synthetic faucet so synthetic externally-owned accounts are never negative
        return num((bal < 0n ? 0n : bal) + (Object.values(d.accounts).includes(a) ? 100n * E18 : 0n));
      }
      case 'eth_getStorageAt': {
        const key = `${String(params[0]).toLowerCase()}:${String(params[1]).toLowerCase()}`;
        const at = Math.min(hexNum(params[2] ?? 'latest'), d.head);
        const hist = d.storage.get(key) ?? [];
        let v = '0x' + '00'.repeat(32);
        for (const h of hist) if (h.fromBlock <= at) v = h.value;
        return v;
      }
      case 'eth_getLogs': {
        const f = (params[0] ?? {}) as { address?: string | string[]; topics?: (string | null)[]; fromBlock?: string; toBlock?: string };
        const from = hexNum(f.fromBlock ?? '0x0');
        const to = Math.min(hexNum(f.toBlock ?? 'latest'), d.head);
        if (to - from > 5000) throw new RpcError(-32005, 'query returned more than allowed range');
        const addrs = f.address ? (Array.isArray(f.address) ? f.address : [f.address]).map((x) => x.toLowerCase()) : null;
        return d.logs.filter((l) => {
          const bn = Number(BigInt(l.blockNumber));
          if (bn < from || bn > to) return false;
          if (addrs && !addrs.includes(l.address)) return false;
          return (f.topics ?? []).every((t, i) => t === null || t === undefined || (l.topics[i] ?? '').toLowerCase() === t.toLowerCase());
        });
      }
      case 'eth_call': {
        const c = (params[0] ?? {}) as { to?: string; data?: string };
        const to = String(c.to ?? '').toLowerCase();
        const sel = String(c.data ?? '').slice(0, 10);
        const m = d.calls.get(to);
        const out = m?.get(sel);
        if (out === undefined) throw new RpcError(3, 'execution reverted');
        return out;
      }
      default:
        throw new RpcError(-32601, `the method ${method} does not exist/is not available`);
    }
  }
}

export const fixtureCodeHash = (hex: string): string => keccakHex(hexToBytes(hex));
export const _bytesToHex = bytesToHex;
