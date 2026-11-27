import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeIndicators, verdictOf, THRESHOLDS, type IndicatorInput, type IntelRef } from '../src/services/indicators.ts';
import { analyzeSource } from '../src/analyzer/source.ts';
import { analyzeBytecode } from '../src/analyzer/bytecode.ts';
import { readFileSync } from 'node:fs';
import { harness, addrs } from './helpers.ts';
import { buildContractReport } from '../src/services/contract.ts';

const src = (f: string) => analyzeSource(readFileSync(new URL(`../corpus/${f}`, import.meta.url), 'utf8'));
const base = (o: Partial<IndicatorInput> = {}): IndicatorInput => ({ kind: 'contract', isToken: true, verification: 'verified_full', holders: null, owner: { hasOwnerFn: true, owner: '0x' + '11'.repeat(20), renounced: false }, analysis: src('benign_plain_token.sol'), proxy: null, intel: [], headBlock: 100, ...o });
const holders = (shares: number[], complete = true) => ({ holders: shares.map((s, i) => ({ address: '0x' + String(i).padStart(40, '0'), balance: '1', share: s })), supplyIndexed: '100', holderCount: shares.length, basis: 'test', complete });
const ids = (r: ReturnType<typeof computeIndicators>) => r.indicators.map((i) => i.id);
const intel = (o: Partial<IntelRef> = {}): IntelRef => ({ id: 9, rtype: 'reported-scam-contract', title: 't', summary: 'A source states X.', sourceName: 'Source', sourceUrl: 'https://example.test/r', evidenceUrl: null, evidenceNote: 'e', confidence: 'medium', status: 'active', dataClass: 'cited-curated', asOf: '2026-01-01', ...o });

test('verdict rule: many = any critical or >=3 high; some = >=1 high or >=2 medium; else few', () => {
  const c = (o: Partial<Record<string, number>>) => ({ critical: 0, high: 0, medium: 0, low: 0, info: 0, ...o }) as never;
  assert.equal(verdictOf(c({ critical: 1 })), 'many');
  assert.equal(verdictOf(c({ high: 3 })), 'many');
  assert.equal(verdictOf(c({ high: 2 })), 'some');
  assert.equal(verdictOf(c({ high: 1 })), 'some');
  assert.equal(verdictOf(c({ medium: 2 })), 'some');
  assert.equal(verdictOf(c({ medium: 1, low: 9, info: 9 })), 'few');
  assert.equal(verdictOf(c({})), 'few');
});

test('unverified source: none/mismatch -> medium; partial -> info; full -> not observed', () => {
  assert.equal(computeIndicators(base({ verification: 'none' })).indicators.find((i) => i.id === 'CW-IND-UNVERIFIED')!.level, 'medium');
  assert.equal(computeIndicators(base({ verification: 'mismatch' })).indicators.find((i) => i.id === 'CW-IND-UNVERIFIED')!.level, 'medium');
  assert.equal(computeIndicators(base({ verification: 'verified_partial' })).indicators.find((i) => i.id === 'CW-IND-UNVERIFIED')!.level, 'info');
  assert.ok(!ids(computeIndicators(base())).includes('CW-IND-UNVERIFIED'));
});

test('concentration thresholds (boundaries) and caveat when index incomplete', () => {
  const lvl = (s: number[], complete = true) => computeIndicators(base({ holders: holders(s, complete) })).indicators.find((i) => i.id === 'CW-IND-CONCENTRATION')?.level ?? null;
  assert.equal(lvl([THRESHOLDS.top1High, 10]), 'high');
  assert.equal(lvl([49.99, 10]), 'medium');
  assert.equal(lvl([THRESHOLDS.top1Medium, 5]), 'medium');
  assert.equal(lvl([29.99, 20, 10, 5, 5]), null);
  assert.equal(lvl([20, 20, 20, 20, 20]), 'medium'); // top5 = 100 >= 80
  assert.equal(lvl([19, 19, 19, 19, 3]), null);
  assert.match(computeIndicators(base({ holders: holders([60], false) })).indicators.find((i) => i.id === 'CW-IND-CONCENTRATION')!.plain, /may not cover/);
});

test('privileged mint: open = critical, owner active = high, renounced = info, bytecode-only = medium', () => {
  const m = (a: ReturnType<typeof src>, owner = base().owner) => computeIndicators(base({ analysis: a, owner })).indicators.find((i) => i.id === 'CW-IND-MINT');
  assert.equal(m(src('vuln_mint_open.sol'))!.level, 'critical');
  assert.equal(m(src('priv_mint_owner.sol'))!.level, 'high');
  assert.equal(m(src('priv_mint_owner.sol'), { hasOwnerFn: true, owner: '0x' + '0'.repeat(40), renounced: true })!.level, 'info');
  const bc = analyzeBytecode(JSON.parse(readFileSync(new URL('../fixtures/compiled.json', import.meta.url), 'utf8')).contracts.mint_owner.runtimeHex);
  assert.equal(m(bc)!.level, 'medium');
  assert.equal(m(src('benign_plain_token.sol')), undefined);
});

test('admin permissions: medium for blocklist+pause (capability), high with uncapped fee, critical when open', () => {
  const lvl = (f: string, owner = base().owner) => computeIndicators(base({ analysis: src(f), owner })).indicators.find((i) => i.id === 'CW-IND-ADMIN')?.level;
  assert.equal(lvl('priv_blacklist_pause.sol'), 'medium');
  assert.equal(lvl('priv_fee_uncapped.sol'), 'high');
  assert.equal(lvl('vuln_pause_open.sol'), 'critical');
  assert.equal(lvl('benign_fee_capped.sol'), 'medium');
  assert.equal(lvl('priv_blacklist_pause.sol', { hasOwnerFn: true, owner: '0x' + '0'.repeat(40), renounced: true }), undefined);
});

test('proxy: upgradeable (medium), implementation changed (medium / high when recent and repeated)', () => {
  const up = (n: number[]) => ({ isProxy: true, admin: '0x' + '22'.repeat(20), upgrades: n.map((b) => ({ block: b, implementation: '0x' + 'ab'.repeat(20) })) });
  const r1 = computeIndicators(base({ analysis: src('priv_upgradeable.sol'), proxy: up([10]), headBlock: 10_000 }));
  assert.equal(r1.indicators.find((i) => i.id === 'CW-IND-UPGRADEABLE')!.level, 'medium');
  assert.ok(!ids(r1).includes('CW-IND-IMPL-CHANGED'));
  assert.equal(computeIndicators(base({ proxy: up([10, 20]), headBlock: 100_000 })).indicators.find((i) => i.id === 'CW-IND-IMPL-CHANGED')!.level, 'medium');
  assert.equal(computeIndicators(base({ proxy: up([10, 99_990]), headBlock: 100_000 })).indicators.find((i) => i.id === 'CW-IND-IMPL-CHANGED')!.level, 'high');
  assert.equal(computeIndicators(base({ proxy: up([99_990]), headBlock: 100_000 })).indicators.find((i) => i.id === 'CW-IND-IMPL-CHANGED')!.level, 'medium');
});

test('vulnerable patterns follow the worst finding; low-confidence findings are ignored', () => {
  const r = computeIndicators(base({ analysis: src('vuln_delegatecall_user.sol') }));
  assert.equal(r.indicators.find((i) => i.id === 'CW-IND-PATTERNS')!.level, 'critical');
  assert.equal(computeIndicators(base({ analysis: src('vuln_overflow_legacy.sol') })).indicators.find((i) => i.id === 'CW-IND-PATTERNS'), undefined);
});

test('third-party reports: active counted by confidence; disputed/retracted shown but not counted', () => {
  const r = computeIndicators(base({ intel: [intel({ id: 1, confidence: 'high' }), intel({ id: 2, status: 'disputed' }), intel({ id: 3, status: 'retracted', confidence: 'high' })] }));
  assert.equal(r.indicators.find((i) => i.id === 'CW-IND-INTEL-1')!.level, 'high');
  assert.equal(r.indicators.find((i) => i.id === 'CW-IND-INTEL-2')!.counted, false);
  assert.equal(r.indicators.find((i) => i.id === 'CW-IND-INTEL-3')!.counted, false);
  assert.equal(r.counts.high, 1);
  for (const i of r.indicators.filter((x) => x.origin === 'third-party')) assert.match(i.plain, /not independently verified|has not independently verified/);
});

test('every indicator has explanation, evidence, false-positive note, explainer and origin; no accusatory wording', () => {
  const r = computeIndicators(base({ verification: 'none', analysis: src('vuln_mint_open.sol'), holders: holders([70, 10]), proxy: { isProxy: true, admin: null, upgrades: [{ block: 1, implementation: '0x' + '11'.repeat(20) }, { block: 2, implementation: '0x' + '22'.repeat(20) }] }, intel: [intel()] }));
  assert.ok(r.indicators.length >= 5);
  for (const i of r.indicators) {
    assert.ok(i.plain.length > 30 && i.evidence.length > 0 && i.falsePositive.length > 15 && i.explainer && i.origin, i.id);
    assert.doesNotMatch(JSON.stringify(i), /\b(scam|scammer|criminal|fraudster|guilty|rug.?pull|safe to invest)\b/i, i.id);
  }
});

test('determinism: identical input gives identical output', () => {
  const i = base({ analysis: src('priv_blacklist_pause.sol'), holders: holders([55, 20]) });
  assert.deepEqual(computeIndicators(i), computeIndicators(structuredClone(i)));
});

test('fixture chain end-to-end verdicts', async () => {
  const h = await harness(); const a = addrs(h);
  const v = async (k: string) => (await buildContractReport(h.ctx, a[k])).verdict;
  assert.equal(await v('plain'), 'few');
  assert.equal(await v('open'), 'many');
  assert.equal(await v('mint'), 'some');
  assert.equal(await v('unverified'), 'some');
  const prx = await buildContractReport(h.ctx, a.proxy);
  assert.ok(prx.indicators.some((i) => i.id === 'CW-IND-IMPL-CHANGED'));
  const eoa = await buildContractReport(h.ctx, a.alice);
  assert.equal(eoa.isContract, false); assert.equal(eoa.indicators.length, 0);
  // retracted intel on proxy is shown but not counted
  assert.equal(prx.indicators.find((i) => i.id.startsWith('CW-IND-INTEL'))!.counted, false);
});
