import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { analyzeSource, legacyPragma } from '../src/analyzer/source.ts';
import { analyzeBytecode, scanBytecode, minimalProxyTarget } from '../src/analyzer/bytecode.ts';
import { ruleIds, RULES } from '../src/analyzer/rules.ts';
import { verifySource, compileSource, compareBytecode, BUNDLED_SOLC } from '../src/analyzer/compile.ts';
import { selectorOf } from '../src/util.ts';

const dir = new URL('../corpus/', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8')) as Record<string, string[]>;
const files = readdirSync(dir).filter((f) => f.endsWith('.sol')).sort();
// Documented limitation cases: the analyzer is expected to DISAGREE with the reviewer here (see docs/METHODOLOGY.md).
const KNOWN_MISS: Record<string, { missed?: string[]; extra?: string[] }> = {
  'hard_reentrancy_cross_function.sol': { missed: ['CW-VUL-REENT'] },
  'hard_trusted_receiver.sol': { extra: ['CW-VUL-REENT'] },
};

for (const f of files) {
  test(`golden corpus: ${f}`, () => {
    const got = new Set(analyzeSource(readFileSync(new URL(f, dir), 'utf8')).findings.map((x) => x.ruleId));
    const want = new Set(expected[f]);
    const k = KNOWN_MISS[f];
    for (const m of k?.missed ?? []) want.delete(m);
    for (const e of k?.extra ?? []) want.add(e);
    assert.deepEqual([...got].sort(), [...want].sort());
  });
}

test('every corpus file has an expectation and every rule has a vulnerable and a benign case', () => {
  for (const f of files) assert.ok(f in expected, f);
  for (const id of ruleIds()) {
    const positive = files.filter((f) => expected[f].includes(id));
    assert.ok(positive.length >= 1, `no positive case for ${id}`);
  }
  // rules that detect a vulnerability/open-access shape need a benign counterpart file in the corpus
  for (const id of ruleIds().filter((i) => /^CW-(VUL|ACC)-/.test(i))) {
    const benign = files.filter((f) => /^(benign|hard)_/.test(f) && !expected[f].includes(id));
    assert.ok(benign.length >= 3, `too few benign cases for ${id}`);
  }
});

test('every rule has explanation, false-positive note and taxonomy', () => {
  for (const r of Object.values(RULES)) {
    assert.ok(r.explanation.length > 40 && r.falsePositive.length > 20 && r.taxonomy.length > 0 && r.explainer, r.id);
  }
});

test('findings carry severity, confidence, excerpt with the line and plain-language text', () => {
  const a = analyzeSource(readFileSync(new URL('vuln_txorigin.sol', dir), 'utf8'));
  const f = a.findings[0];
  assert.equal(f.severity, 'high'); assert.equal(f.confidence, 'high'); assert.match(f.excerpt, /tx\.origin/); assert.ok(f.line > 0);
  assert.match(f.explanation, /tx\.origin/);
});

test('legacyPragma only fires when the compiler is bounded below 0.8', () => {
  for (const p of ['^0.6.12', '0.7.6', '~0.5.0', '>=0.6.0 <0.8.0', '<0.8.0']) assert.equal(legacyPragma(p), true, p);
  for (const p of ['^0.8.20', '>=0.6.0', '0.8.0', '>=0.4.0 || ^0.8.0', '<=0.8.1']) assert.equal(legacyPragma(p), false, p);
});

test('parse failure is reported, not thrown', () => {
  const a = analyzeSource('contract {{{ not solidity');
  assert.equal(a.findings.length, 0);
  assert.ok(a.parseErrors.length > 0 || a.notCovered.length > 0);
});

test('matrix always lists all nine capabilities', () => {
  assert.equal(analyzeSource(readFileSync(new URL('benign_plain_token.sol', dir), 'utf8')).matrix.length, 9);
});

test('capability matrix reports who can call', () => {
  const a = analyzeSource(readFileSync(new URL('priv_mint_owner.sol', dir), 'utf8'));
  const mint = a.matrix.find((m) => m.capability === 'mint')!;
  assert.equal(mint.present, true); assert.match(mint.whoCanCall, /restricted/);
  const open = analyzeSource(readFileSync(new URL('vuln_mint_open.sol', dir), 'utf8')).matrix.find((m) => m.capability === 'mint')!;
  assert.equal(open.whoCanCall, 'anyone');
});

test('inheritance hints are reported without resolving imports', () => {
  const a = analyzeSource('pragma solidity ^0.8.20;\nimport "./x.sol";\ncontract T is Ownable, Pausable { }');
  assert.equal(a.matrix.find((m) => m.capability === 'pause')!.present, true);
  assert.equal(a.matrix.find((m) => m.capability === 'owner_admin')!.present, true);
  assert.ok(a.notCovered.some((n) => /Imported files/.test(n)));
});

// ---------- bytecode ----------
const compiled = JSON.parse(readFileSync(new URL('../fixtures/compiled.json', import.meta.url), 'utf8')).contracts as Record<string, { runtimeHex: string; source: string; file: string }>;

test('bytecode analysis finds selectors and states what is not covered', () => {
  const a = analyzeBytecode(compiled.blacklist_pause.runtimeHex);
  assert.equal(a.mode, 'bytecode');
  const caps = a.matrix.filter((m) => m.present).map((m) => m.capability);
  assert.ok(caps.includes('pause') && caps.includes('owner_admin'));
  assert.ok(a.selectors!.some((s) => s.signature === 'pause()'));
  assert.ok(a.notCovered.some((n) => /NOT analysed/.test(n)));
  assert.ok(a.findings.every((f) => f.confidence === 'low'));
});

test('bytecode scanner: selfdestruct/delegatecall opcodes and metadata skipping', () => {
  // PUSH4 0x40c10f19 ; SELFDESTRUCT ; DELEGATECALL ; then a PUSH4-looking metadata tail that must be ignored
  const code = '0x6340c10f19ff' + 'f4' + 'a2646970667358' + '00' + '63deadbeef' + '0009';
  const s = scanBytecode(code);
  assert.equal(s.hasSelfdestruct, true); assert.equal(s.hasDelegatecall, true);
  assert.ok(s.selectors.includes('0x40c10f19'));
});

test('EIP-1167 minimal proxy is recognised', () => {
  const impl = 'bebebebebebebebebebebebebebebebebebebebe';
  const code = `0x363d3d373d3d3d363d73${impl}5af43d82803e903d91602b57fd5bf3`;
  assert.equal(minimalProxyTarget(code), '0x' + impl);
  const a = analyzeBytecode(code);
  assert.ok(a.matrix.find((m) => m.capability === 'upgrade')!.present);
});

test('selector helper matches known ERC-20 selector', () => { assert.equal(selectorOf('transfer(address,uint256)'), '0xa9059cbb'); });

// ---------- verification ----------
test('verification: full match, partial match (file name changes metadata), mismatch, compile failure, unsupported compiler', async () => {
  const c = compiled.mint_owner;
  const full = await verifySource(c.source, c.runtimeHex, { fileName: c.file });
  assert.equal(full.status, 'verified_full');
  const partial = await verifySource(c.source, c.runtimeHex, { fileName: 'Renamed.sol' });
  assert.equal(partial.status, 'verified_partial');
  const mismatch = await verifySource(c.source.replace('totalSupply += amount;', 'totalSupply += amount + 1;'), c.runtimeHex, { fileName: c.file });
  assert.equal(mismatch.status, 'mismatch');
  const bad = await verifySource('contract X { function ( }', c.runtimeHex);
  assert.equal(bad.status, 'compile_failed');
  const unsup = await verifySource(c.source, c.runtimeHex, { requestedCompiler: 'v0.4.26+commit.4563c3fc' });
  assert.equal(unsup.status, 'unsupported_compiler');
  assert.match(unsup.detail, new RegExp(BUNDLED_SOLC.replace(/\./g, '\\.')));
});

test('verification masks immutables (plain token has an immutable)', async () => {
  const c = compiled.plain_token;
  assert.equal((await verifySource(c.source, c.runtimeHex, { fileName: c.file })).status, 'verified_full');
  const r = await compileSource(c.source, { fileName: c.file });
  assert.ok(r.contracts[0].immutables.length > 0);
  // change an immutable word on chain: still verified (immutable region masked)
  const ref = r.contracts[0].immutables[0];
  const hex = c.runtimeHex.replace(/^0x/, '');
  const mutated = '0x' + hex.slice(0, ref.start * 2) + 'ff'.repeat(ref.length) + hex.slice((ref.start + ref.length) * 2);
  assert.equal(compareBytecode(r.contracts, mutated).status, 'verified_full');
});
