/**
 * Fund-flow path tracing over indexed top-level value transfers and ERC-20/721 Transfer events.
 * Limits: depth, minimum amount, node and edge caps. Internal (contract-to-contract) transfers are NOT visible
 * through the allowed read-only RPC methods, so paths through contract internals can be incomplete.
 * Allocation is chronological: value arriving at a node is matched to that node's later outgoing transfers in time order.
 */
import type { Ctx } from '../ctx.ts';
import { normAddr } from '../util.ts';

export interface TraceOptions {
  direction: 'forward' | 'backward';
  asset: 'native' | string; // 'native' or token address
  maxDepth: number;
  minAmount: bigint;
  maxNodes: number;
  maxEdges: number;
  upTo: number;
}
export const TRACE_DEFAULTS = { maxDepth: 4, maxNodes: 40, maxEdges: 120 } as const;
export const TRACE_CEILING = { maxDepth: 8, maxNodes: 200, maxEdges: 600 } as const;

interface Ev { txHash: string; block: number; order: number; from: string; to: string; amount: bigint }
export interface TraceEdge { from: string; to: string; amount: string; txs: string[]; firstBlock: number }
export interface TraceNode { address: string; depth: number; traced: string; role: 'origin' | 'hop' | 'endpoint' }
export interface TraceResult {
  start: string; options: Omit<TraceOptions, 'minAmount'> & { minAmount: string };
  total: string; nodes: TraceNode[]; edges: TraceEdge[];
  endpoints: { address: string; amount: string; sharePct: number; reason: 'no-further-transfers' | 'depth-limit' | 'node-limit' | 'below-minimum' }[];
  unallocated: string; truncated: string[]; notes: string[];
}

export function clampOptions(o: Partial<TraceOptions> & { upTo: number }): TraceOptions {
  return {
    direction: o.direction === 'backward' ? 'backward' : 'forward', asset: o.asset ?? 'native',
    maxDepth: Math.max(1, Math.min(o.maxDepth ?? TRACE_DEFAULTS.maxDepth, TRACE_CEILING.maxDepth)),
    minAmount: o.minAmount ?? 0n, maxNodes: Math.max(2, Math.min(o.maxNodes ?? TRACE_DEFAULTS.maxNodes, TRACE_CEILING.maxNodes)),
    maxEdges: Math.max(1, Math.min(o.maxEdges ?? TRACE_DEFAULTS.maxEdges, TRACE_CEILING.maxEdges)), upTo: o.upTo,
  };
}

function eventsFor(c: Ctx, addr: string, o: TraceOptions, dir: 'out' | 'in'): Ev[] {
  const col = dir === 'out' ? 'from_addr' : 'to_addr';
  if (o.asset === 'native') {
    return c.db.all(`SELECT hash,block,idx,from_addr,to_addr,value FROM chain_txs WHERE ${col}=? AND status=1 AND to_addr IS NOT NULL AND CAST(value AS TEXT) != '0' AND block<=? ORDER BY block, idx`, addr, o.upTo)
      .map((r) => ({ txHash: r.hash, block: r.block, order: r.idx, from: r.from_addr, to: r.to_addr, amount: BigInt(r.value) }));
  }
  return c.db.all(`SELECT tx_hash,block,log_index,from_addr,to_addr,amount FROM chain_transfers WHERE ${col}=? AND token=? AND standard='erc20' AND block<=? ORDER BY block, log_index`, addr, normAddr(o.asset), o.upTo)
    .map((r) => ({ txHash: r.tx_hash, block: r.block, order: r.log_index, from: r.from_addr, to: r.to_addr, amount: BigInt(r.amount) }));
}

export function traceFunds(c: Ctx, startRaw: string, opts: Partial<TraceOptions> & { upTo: number }): TraceResult {
  const o = clampOptions(opts);
  const start = normAddr(startRaw);
  const fwd = o.direction === 'forward';
  const first = eventsFor(c, start, o, fwd ? 'out' : 'in').filter((e) => e.amount > 0n);
  const total = first.reduce((s, e) => s + e.amount, 0n);
  const nodes = new Map<string, TraceNode>([[start, { address: start, depth: 0, traced: total.toString(), role: 'origin' }]]);
  const edges = new Map<string, TraceEdge>();
  const truncated: string[] = [];
  const endpoints = new Map<string, { amount: bigint; reason: TraceResult['endpoints'][number]['reason'] }>();
  // frontier entries: node, amount to allocate, time bound (position the value arrived/left)
  let frontier: { addr: string; amount: bigint; bound: [number, number] }[] = [{ addr: start, amount: total, bound: fwd ? [-1, -1] : [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] }];
  let unallocated = 0n;
  for (let depth = 0; depth < o.maxDepth && frontier.length > 0; depth++) {
    const next = new Map<string, { addr: string; amount: bigint; bound: [number, number] }>();
    for (const f of frontier) {
      let remaining = f.amount;
      const evs = eventsFor(c, f.addr, o, fwd ? 'out' : 'in').filter((e) => (fwd ? (e.block > f.bound[0] || (e.block === f.bound[0] && e.order >= f.bound[1])) : (e.block < f.bound[0] || (e.block === f.bound[0] && e.order <= f.bound[1]))));
      if (!fwd) evs.reverse();
      for (const e of evs) {
        if (remaining <= 0n) break;
        const flow = e.amount < remaining ? e.amount : remaining;
        const other = fwd ? e.to : e.from;
        if (flow < o.minAmount) { endpoints.set(f.addr, { amount: (endpoints.get(f.addr)?.amount ?? 0n) + flow, reason: 'below-minimum' }); remaining -= flow; continue; }
        const key = fwd ? `${f.addr}>${other}` : `${other}>${f.addr}`;
        const ex = edges.get(key);
        if (!ex && edges.size >= o.maxEdges) { if (!truncated.includes('edge-limit')) truncated.push('edge-limit'); break; }
        if (!nodes.has(other) && nodes.size >= o.maxNodes) { if (!truncated.includes('node-limit')) truncated.push('node-limit'); endpoints.set(f.addr, { amount: (endpoints.get(f.addr)?.amount ?? 0n) + flow, reason: 'node-limit' }); remaining -= flow; continue; }
        if (ex) { ex.amount = (BigInt(ex.amount) + flow).toString(); if (!ex.txs.includes(e.txHash)) ex.txs.push(e.txHash); ex.firstBlock = Math.min(ex.firstBlock, e.block); }
        else edges.set(key, { from: fwd ? f.addr : other, to: fwd ? other : f.addr, amount: flow.toString(), txs: [e.txHash], firstBlock: e.block });
        remaining -= flow;
        const n = nodes.get(other);
        if (!n) nodes.set(other, { address: other, depth: depth + 1, traced: flow.toString(), role: 'hop' });
        else n.traced = (BigInt(n.traced) + flow).toString();
        if (other !== start) {
          const cur = next.get(other);
          const bound: [number, number] = [e.block, e.order];
          if (cur) { cur.amount += flow; if (fwd ? (bound[0] < cur.bound[0] || (bound[0] === cur.bound[0] && bound[1] < cur.bound[1])) : (bound[0] > cur.bound[0] || (bound[0] === cur.bound[0] && bound[1] > cur.bound[1]))) cur.bound = bound; }
          else next.set(other, { addr: other, amount: flow, bound });
        }
      }
      if (remaining > 0n) { if (f.addr === start) unallocated += remaining; else endpoints.set(f.addr, { amount: (endpoints.get(f.addr)?.amount ?? 0n) + remaining, reason: 'no-further-transfers' }); }
    }
    frontier = [...next.values()];
    if (depth === o.maxDepth - 1 && frontier.length > 0) {
      truncated.push('depth-limit');
      for (const f of frontier) endpoints.set(f.addr, { amount: (endpoints.get(f.addr)?.amount ?? 0n) + f.amount, reason: 'depth-limit' });
    }
  }
  // Nodes that have an outgoing (forward) / incoming (backward) traced edge are hops; others are endpoints.
  for (const n of nodes.values()) if (n.role !== 'origin') n.role = endpoints.has(n.address) ? 'endpoint' : 'hop';
  const endList = [...endpoints.entries()].map(([address, v]) => ({ address, amount: v.amount.toString(), sharePct: total === 0n ? 0 : Number((v.amount * 10000n) / total) / 100, reason: v.reason }))
    .sort((a, b) => (BigInt(b.amount) > BigInt(a.amount) ? 1 : BigInt(b.amount) < BigInt(a.amount) ? -1 : a.address.localeCompare(b.address)));
  return {
    start, options: { ...o, minAmount: o.minAmount.toString() }, total: total.toString(), nodes: [...nodes.values()].sort((a, b) => a.depth - b.depth || a.address.localeCompare(b.address)),
    edges: [...edges.values()].sort((a, b) => a.firstBlock - b.firstBlock || a.from.localeCompare(b.from) || a.to.localeCompare(b.to)), endpoints: endList, unallocated: unallocated.toString(), truncated,
    notes: ['Internal contract-to-contract transfers are not visible through read-only block/receipt methods; paths through contract internals may be incomplete.', 'Chronological allocation is a modelling choice: it does not prove that specific coins moved along a path.'],
  };
}
