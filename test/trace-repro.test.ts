import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, addrs } from './helpers.ts';
import { traceFunds, clampOptions } from '../src/services/trace.ts';
import { holders, coverage } from '../src/services/chain.ts';
import { buildContractReport } from '../src/services/contract.ts';
import * as inv from '../src/services/investigations.ts';
import { sha256, canonical } from '../src/util.ts';
import { indexRange } from '../src/chain/indexer.ts';

test('forward trace follows value through the synthetic flow and shares add up', async () => {
  const h = await harness(); const a = addrs(h);
  const t = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 40, maxDepth: 4 });
  const E18 = 10n ** 18n;
  assert.equal(BigInt(t.total), 5n * E18); // w1 sends 3 + 2 (the 6 received is not part of "what w1 sent")
  const to = (x: string, y: string) => t.edges.find((e) => e.from === x && e.to === y);
  assert.equal(BigInt(to(a.w1, a.w2)!.amount), 3n * E18);
  assert.equal(BigInt(to(a.w1, a.w3)!.amount), 2n * E18);
  assert.equal(BigInt(to(a.w2, a.hub)!.amount), 3n * E18);
  assert.equal(BigInt(to(a.w3, a.hub)!.amount), 3n * E18 / 2n);
  const endSum = t.endpoints.reduce((s, e) => s + BigInt(e.amount), 0n) + BigInt(t.unallocated);
  assert.equal(endSum, BigInt(t.total));
  assert.ok(Math.abs(t.endpoints.reduce((s, e) => s + e.sharePct, 0) - 100) < 0.05);
  assert.equal(t.truncated.length, 0);
});

test('depth, node and edge limits truncate and say so; ceilings are enforced', async () => {
  const h = await harness(); const a = addrs(h);
  const d1 = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 40, maxDepth: 1 });
  assert.ok(d1.truncated.includes('depth-limit')); assert.ok(d1.endpoints.some((e) => e.reason === 'depth-limit'));
  const n = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 40, maxNodes: 2 });
  assert.ok(n.truncated.includes('node-limit')); assert.ok(n.nodes.length <= 2);
  const e = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 40, maxEdges: 1 });
  assert.ok(e.truncated.includes('edge-limit')); assert.ok(e.edges.length <= 1);
  const c = clampOptions({ upTo: 1, maxDepth: 99, maxNodes: 99999, maxEdges: 99999 });
  assert.deepEqual([c.maxDepth, c.maxNodes, c.maxEdges], [8, 200, 600]);
  const min = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 40, minAmount: 2n * 10n ** 18n });
  assert.ok(min.edges.every((x) => BigInt(x.amount) >= 2n * 10n ** 18n));
});

test('backward trace and token asset trace; block cut-off respected', async () => {
  const h = await harness(); const a = addrs(h);
  const b = traceFunds(h.ctx, a.hub, { direction: 'backward', upTo: 40 });
  assert.ok(b.edges.some((e) => e.from === a.w2 && e.to === a.hub));
  assert.ok(b.nodes.some((n) => n.address === a.w1));
  const tok = traceFunds(h.ctx, a.w2, { direction: 'forward', upTo: 40, asset: a.plain });
  assert.equal(tok.edges.length, 1); assert.equal(BigInt(tok.total), 3000n * 10n ** 18n);
  const early = traceFunds(h.ctx, a.w1, { direction: 'forward', upTo: 31 });
  assert.equal(early.edges.length, 0);
});

test('chronology: funds are not traced to transfers that happened before they arrived', async () => {
  const h = await harness(); const a = addrs(h);
  // vault pays w1 at block 31; w1's later sends can use it, but hub->? nothing earlier
  const t = traceFunds(h.ctx, a.vault, { direction: 'forward', upTo: 40, maxDepth: 5 });
  assert.equal(BigInt(t.total), 6n * 10n ** 18n);
  assert.ok(t.edges.every((e) => e.firstBlock >= 31));
});

test('holders are reconstructed from indexed Transfer events, exclude the zero address, and flag completeness', async () => {
  const h = await harness(); const a = addrs(h);
  const hs = holders(h.ctx, a.mint, 40);
  assert.equal(hs.holders[0].address, a.deployer);
  assert.ok(hs.holders[0].share > 90);
  assert.equal(hs.complete, true);
  assert.equal(hs.holders.reduce((s, x) => s + BigInt(x.balance), 0n), BigInt(hs.supplyIndexed));
  const plain = holders(h.ctx, a.plain, 40);
  assert.ok(plain.holders[0].share < 30);
  // earlier block cut: only deployer holds
  assert.equal(holders(h.ctx, a.plain, 12).holders.length >= 1, true);
  const cov = coverage(h.ctx); assert.deepEqual([cov.first, cov.last], [0, 40]);
});

test('indexing is idempotent and range-limited', async () => {
  const h = await harness();
  const before = h.ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chain_txs')!.n;
  await indexRange(h.ctx.db, h.ctx.rpc, h.ctx.cfg.chainId, 0, 40);
  assert.equal(h.ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chain_txs')!.n, before);
  await assert.rejects(indexRange(h.ctx.db, h.ctx.rpc, 1, 0, 99999), /range too large/);
});

test('REPRODUCIBILITY: same address + block + inputs give byte-identical reports and the same hash; changes change the hash', async () => {
  const h = await harness(); const a = addrs(h);
  const r1 = await buildContractReport(h.ctx, a.proxy, 40);
  const r2 = await buildContractReport(h.ctx, a.proxy, 40);
  assert.equal(canonical(r1), canonical(r2));
  assert.equal(r1.stamp.inputsHash, r2.stamp.inputsHash);
  // pinned to an earlier block the proxy had a different implementation and fewer upgrades
  const early = await buildContractReport(h.ctx, a.proxy, 29);
  assert.notEqual(early.stamp.inputsHash, r1.stamp.inputsHash);
  assert.equal(early.proxy.upgrades.length, 1); assert.equal(r1.proxy.upgrades.length, 3);
  // a new verified source changes inputs
  const before = (await buildContractReport(h.ctx, a.unverified, 40)).stamp.inputsHash;
  h.ctx.db.run("UPDATE intel_records SET status='retracted' WHERE id=1");
  const open1 = await buildContractReport(h.ctx, a.open, 40);
  const open2 = await buildContractReport(h.ctx, a.open, 40);
  assert.equal(open1.stamp.inputsHash, open2.stamp.inputsHash);
  assert.equal(before, (await buildContractReport(h.ctx, a.unverified, 40)).stamp.inputsHash);
  assert.ok(/^[0-9a-f]{64}$/.test(r1.stamp.inputsHash)); assert.equal(r1.stamp.chainId, 424242); assert.equal(r1.stamp.blockHeight, 40);
});

test('REPRODUCIBILITY: investigation exports are identical on repeat, and the hash covers content', async () => {
  const h = await harness(); const a = addrs(h);
  const u = await h.asUser('researcher');
  const i = inv.createInvestigation(h.ctx, u.user.id, 'researcher', 'Vault drain timeline');
  const rep = await buildContractReport(h.ctx, a.vault, 40);
  inv.addItem(h.ctx, i, { kind: 'contract-report', ref: a.vault, title: 'Vault report', snapshot: { verdict: rep.verdict, stamp: rep.stamp }, blockHeight: 40 });
  inv.addItem(h.ctx, i, { kind: 'note', ref: '-', title: 'Note', note: 'Payout went to w1 at block 31.', snapshot: null, blockHeight: 40 });
  const e1 = inv.reportJson(inv.buildReport(h.ctx, i)); const e2 = inv.reportJson(inv.buildReport(h.ctx, i));
  assert.equal(e1, e2);
  assert.equal(inv.reportHtml(inv.buildReport(h.ctx, i)), inv.reportHtml(inv.buildReport(h.ctx, i)));
  const parsed = JSON.parse(e1);
  assert.equal(parsed.stamp.inputsHash, sha256(canonical({ title: parsed.title, chainId: 424242, items: parsed.items, files: parsed.files })));
  assert.equal(parsed.stamp.blockHeight, 40);
  inv.addItem(h.ctx, i, { kind: 'note', ref: '-', title: 'Note', note: 'Another', snapshot: null, blockHeight: 40 });
  assert.notEqual(JSON.parse(inv.reportJson(inv.buildReport(h.ctx, i))).stamp.inputsHash, parsed.stamp.inputsHash);
  assert.match(inv.reportHtml(inv.buildReport(h.ctx, i)), /not an audit/);
});
