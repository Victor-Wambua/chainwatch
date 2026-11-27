/** Explorer reads: address, token, transaction, holders, history. Pure reads through the read-only adapter + local index. */
import type { Ctx } from '../ctx.ts';
import { selectorOf, ZERO_ADDRESS, hexToBytes, keccakHex, normAddr } from '../util.ts';

export interface IndexCoverage { first: number | null; last: number | null }
export const coverage = (c: Ctx): IndexCoverage => {
  const r = c.db.get<{ first_block: number; last_block: number }>('SELECT first_block, last_block FROM index_state WHERE chain_id=?', c.cfg.chainId);
  return { first: r?.first_block ?? null, last: r?.last_block ?? null };
};

const decodeString = (hex: string | null): string | null => {
  if (!hex || hex.length < 130) return null;
  try {
    const b = hexToBytes(hex);
    const len = Number(BigInt('0x' + Buffer.from(b.slice(32, 64)).toString('hex')));
    if (len > 200) return null;
    return Buffer.from(b.slice(64, 64 + len)).toString('utf8').replace(/[^\x20-\x7e]/g, '?');
  } catch { return null; }
};
const decodeUint = (hex: string | null): bigint | null => (hex && /^0x[0-9a-f]{64}$/i.test(hex) ? BigInt(hex) : null);
const decodeAddr = (hex: string | null): string | null => (hex && /^0x[0-9a-f]{64}$/i.test(hex) ? '0x' + hex.slice(-40).toLowerCase() : null);

export interface TokenInfo { name: string | null; symbol: string | null; decimals: number; totalSupply: string }
export interface OwnerState { hasOwnerFn: boolean; owner: string | null; renounced: boolean }

export async function readToken(c: Ctx, addr: string, block: number | 'latest'): Promise<TokenInfo | null> {
  const [dec, sup, nm, sy] = await Promise.all(['decimals()', 'totalSupply()', 'name()', 'symbol()'].map((s) => c.rpc.call(addr, selectorOf(s), block)));
  const d = decodeUint(dec), s = decodeUint(sup);
  if (d === null || s === null || d > 36n) return null;
  return { name: decodeString(nm), symbol: decodeString(sy), decimals: Number(d), totalSupply: s.toString() };
}

export async function readOwner(c: Ctx, addr: string, block: number | 'latest'): Promise<OwnerState> {
  const r = await c.rpc.call(addr, selectorOf('owner()'), block);
  const owner = decodeAddr(r);
  return { hasOwnerFn: owner !== null, owner, renounced: owner === ZERO_ADDRESS };
}

export interface AddressSummary {
  address: string;
  kind: 'eoa' | 'contract';
  isToken: boolean;
  token: TokenInfo | null;
  balanceWei: string;
  txCount: number;
  codeSize: number;
  codeHash: string | null;
  blockHeight: number;
  coverage: IndexCoverage;
}

export async function addressSummary(c: Ctx, addr: string, block?: number): Promise<AddressSummary> {
  const a = normAddr(addr);
  const head = block ?? (await c.rpc.blockNumber());
  const [code, bal, nonce] = await Promise.all([c.rpc.getCode(a, head), c.rpc.getBalance(a, head), c.rpc.request<string>('eth_getTransactionCount', [a, '0x' + head.toString(16)])]);
  const isContract = code !== '0x' && code.length > 2;
  const token = isContract ? await readToken(c, a, head) : null;
  return {
    address: a, kind: isContract ? 'contract' : 'eoa', isToken: !!token, token, balanceWei: bal.toString(), txCount: Number(BigInt(nonce)),
    codeSize: isContract ? (code.length - 2) / 2 : 0, codeHash: isContract ? keccakHex(hexToBytes(code)) : null, blockHeight: head, coverage: coverage(c),
  };
}

export interface TxRow { hash: string; block: number; ts: number; from: string; to: string | null; value: string; selector: string | null; status: number; contractCreated: string | null }
const mapTx = (r: any): TxRow => ({ hash: r.hash, block: r.block, ts: r.ts, from: r.from_addr, to: r.to_addr, value: r.value, selector: r.selector, status: r.status, contractCreated: r.contract_created }); // eslint-disable-line @typescript-eslint/no-explicit-any

export function addressTxs(c: Ctx, addr: string, upTo: number, limit = 50, offset = 0): { rows: TxRow[]; total: number } {
  const a = normAddr(addr);
  const total = c.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chain_txs WHERE (from_addr=? OR to_addr=? OR contract_created=?) AND block<=?', a, a, a, upTo)!.n;
  const rows = c.db.all('SELECT * FROM chain_txs WHERE (from_addr=? OR to_addr=? OR contract_created=?) AND block<=? ORDER BY block DESC, idx DESC LIMIT ? OFFSET ?', a, a, a, upTo, limit, offset).map(mapTx);
  return { rows, total };
}

export interface TransferRow { txHash: string; block: number; ts: number; token: string; from: string; to: string; amount: string; standard: string }
const mapTr = (r: any): TransferRow => ({ txHash: r.tx_hash, block: r.block, ts: r.ts, token: r.token, from: r.from_addr, to: r.to_addr, amount: r.amount, standard: r.standard }); // eslint-disable-line @typescript-eslint/no-explicit-any

export function addressTransfers(c: Ctx, addr: string, upTo: number, limit = 50, offset = 0): { rows: TransferRow[]; total: number } {
  const a = normAddr(addr);
  const total = c.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chain_transfers WHERE (from_addr=? OR to_addr=? OR token=?) AND block<=?', a, a, a, upTo)!.n;
  const rows = c.db.all('SELECT * FROM chain_transfers WHERE (from_addr=? OR to_addr=? OR token=?) AND block<=? ORDER BY block DESC, log_index DESC LIMIT ? OFFSET ?', a, a, a, upTo, limit, offset).map(mapTr);
  return { rows, total };
}

export function txTransfers(c: Ctx, hash: string): TransferRow[] {
  return c.db.all('SELECT * FROM chain_transfers WHERE tx_hash=? ORDER BY log_index', hash.toLowerCase()).map(mapTr);
}

export interface Counterparty { address: string; txs: number; sentWei: string; receivedWei: string }
export function counterparties(c: Ctx, addr: string, upTo: number, limit = 20): Counterparty[] {
  const a = normAddr(addr);
  const map = new Map<string, Counterparty>();
  for (const t of c.db.all('SELECT from_addr,to_addr,value FROM chain_txs WHERE (from_addr=? OR to_addr=?) AND block<=?', a, a, upTo)) {
    const other: string | null = t.from_addr === a ? t.to_addr : t.from_addr;
    if (!other || other === a) continue;
    const e = map.get(other) ?? { address: other, txs: 0, sentWei: '0', receivedWei: '0' };
    e.txs++;
    if (t.from_addr === a) e.sentWei = (BigInt(e.sentWei) + BigInt(t.value)).toString(); else e.receivedWei = (BigInt(e.receivedWei) + BigInt(t.value)).toString();
    map.set(other, e);
  }
  return [...map.values()].sort((x, y) => y.txs - x.txs || x.address.localeCompare(y.address)).slice(0, limit);
}

export interface Holder { address: string; balance: string; share: number }
export interface HolderSet { holders: Holder[]; supplyIndexed: string; holderCount: number; basis: string; complete: boolean }

/** Balances reconstructed from indexed Transfer logs up to a block. Complete only if the index covers the token's creation. */
export function holders(c: Ctx, token: string, upTo: number, limit = 10): HolderSet {
  const t = normAddr(token);
  const bal = new Map<string, bigint>();
  for (const r of c.db.all('SELECT from_addr,to_addr,amount FROM chain_transfers WHERE token=? AND block<=? AND standard=\'erc20\' ORDER BY block, log_index', t, upTo)) {
    const amt = BigInt(r.amount);
    if (r.from_addr !== ZERO_ADDRESS) bal.set(r.from_addr, (bal.get(r.from_addr) ?? 0n) - amt);
    if (r.to_addr !== ZERO_ADDRESS) bal.set(r.to_addr, (bal.get(r.to_addr) ?? 0n) + amt);
  }
  const positive = [...bal.entries()].filter(([, v]) => v > 0n).sort((x, y) => (x[1] === y[1] ? x[0].localeCompare(y[0]) : x[1] > y[1] ? -1 : 1));
  const total = positive.reduce((s, [, v]) => s + v, 0n);
  const cov = coverage(c);
  const created = c.db.get<{ block: number }>('SELECT block FROM chain_txs WHERE contract_created=?', t);
  const complete = cov.first !== null && (created ? cov.first <= created.block : cov.first === 0);
  return {
    holders: positive.slice(0, limit).map(([address, v]) => ({ address, balance: v.toString(), share: total === 0n ? 0 : Number((v * 10000n) / total) / 100 })),
    supplyIndexed: total.toString(), holderCount: positive.length,
    basis: `Derived from indexed Transfer events (blocks ${cov.first ?? '-'} to ${cov.last ?? '-'}), not from an authoritative holder list.`, complete,
  };
}

export async function getTx(c: Ctx, hash: string): Promise<{ tx: TxRow; transfers: TransferRow[]; methodSelector: string | null; fromIndex: boolean } | null> {
  const h = hash.toLowerCase();
  const r = c.db.get('SELECT * FROM chain_txs WHERE hash=?', h);
  if (r) return { tx: mapTx(r), transfers: txTransfers(c, h), methodSelector: r.selector, fromIndex: true };
  const t = await c.rpc.getTx(h);
  if (!t) return null;
  const rc = await c.rpc.getReceipt(h);
  const blk = await c.rpc.getBlock(Number(BigInt(t.blockNumber)), false);
  return {
    tx: { hash: h, block: Number(BigInt(t.blockNumber)), ts: blk ? Number(BigInt(blk.timestamp)) : 0, from: t.from.toLowerCase(), to: t.to?.toLowerCase() ?? null, value: BigInt(t.value).toString(), selector: t.input.length >= 10 ? t.input.slice(0, 10) : null, status: rc ? Number(BigInt(rc.status)) : 0, contractCreated: rc?.contractAddress?.toLowerCase() ?? null },
    transfers: [], methodSelector: t.input.length >= 10 ? t.input.slice(0, 10) : null, fromIndex: false,
  };
}

export function networkActivity(c: Ctx): { blocks: number; txs: number; transfers: number; first: number | null; last: number | null; busiest: { block: number; txs: number } | null; topContracts: { address: string; txs: number }[] } {
  const cov = coverage(c);
  const n = c.db.get<{ b: number; t: number }>('SELECT COUNT(*) AS b, COALESCE(SUM(tx_count),0) AS t FROM chain_blocks')!;
  const tr = c.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chain_transfers')!.n;
  const busiest = c.db.get<{ number: number; tx_count: number }>('SELECT number, tx_count FROM chain_blocks ORDER BY tx_count DESC, number ASC LIMIT 1');
  const top = c.db.all<{ to_addr: string; n: number }>('SELECT to_addr, COUNT(*) AS n FROM chain_txs WHERE to_addr IS NOT NULL AND selector IS NOT NULL GROUP BY to_addr ORDER BY n DESC, to_addr ASC LIMIT 5');
  return { blocks: n.b, txs: n.t, transfers: tr, first: cov.first, last: cov.last, busiest: busiest ? { block: busiest.number, txs: busiest.tx_count } : null, topContracts: top.map((x) => ({ address: x.to_addr, txs: x.n })) };
}
