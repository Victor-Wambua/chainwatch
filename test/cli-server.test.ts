import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = mkdtempSync(join(process.cwd(), 'data-test-'));
const env = { ...process.env, CW_DB_PATH: join(dir, 'cw.db'), CW_RPC_URL: '', NODE_ENV: 'test' };
const run = (args: string[], extra: Record<string, string> = {}) => spawnSync(process.execPath, ['src/cli.ts', ...args], { env: { ...env, ...extra }, encoding: 'utf8' });

test('CLI: seed loads the synthetic chain, is idempotent, and create-admin/audit-verify work', () => {
  const a = run(['seed']); assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /indexed: 41/);
  const b = run(['seed']); assert.equal(b.status, 0); assert.match(b.stdout, /indexed: 0/);
  assert.ok(existsSync(join(dir, '.datakey'))); assert.equal(statSync(join(dir, '.datakey')).mode & 0o077, 0, 'data key file must be private');
  const c = run(['create-admin', 'ops@example.test'], { CW_ADMIN_PASSWORD: 'a long local test passphrase' }); assert.equal(c.status, 0, c.stderr); assert.match(c.stdout, /created platform admin/);
  const d = run(['create-admin', 'ops2@example.test'], { CW_ADMIN_PASSWORD: 'short' }); assert.equal(d.status, 1);
  const v = run(['audit-verify']); assert.match(v.stdout, /ok: true/);
  assert.match(run(['unknown']).stdout, /commands:/);
});

test('CLI: live commands refuse to run without an explicit RPC URL, and seed refuses with one', () => {
  const idx = run(['index', '0', '5']); assert.equal(idx.status, 1); assert.match(idx.stderr, /CW_RPC_URL/);
  const seedLive = run(['seed'], { CW_RPC_URL: 'http://127.0.0.1:9' }); assert.equal(seedLive.status, 1); assert.match(seedLive.stderr, /unset CW_RPC_URL/);
  const bad = run(['index', 'x', 'y'], { CW_RPC_URL: 'http://127.0.0.1:9' }); assert.equal(bad.status, 1);
});

test('server boots on the configured port, serves health and pages, and stops on SIGTERM', async () => {
  const port = 4491;
  const p = spawn(process.execPath, ['src/server.ts'], { env: { ...env, CW_PORT: String(port), CW_DB_PATH: join(dir, 'srv.db') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let ok = false;
    for (let i = 0; i < 160 && !ok; i++) { await new Promise((r) => setTimeout(r, 250)); try { ok = (await fetch(`http://127.0.0.1:${port}/healthz`)).ok; } catch { /* not up yet */ } }
    assert.ok(ok, 'server did not become healthy');
    const home = await fetch(`http://127.0.0.1:${port}/`); assert.equal(home.status, 200); assert.match(await home.text(), /Synthetic demonstration data/);
  } finally {
    p.kill('SIGTERM');
    await new Promise((r) => p.once('exit', r));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('optional Slither adapter: off by default; with a stub binary it parses JSON; never merged into verdicts', async () => {
  const { runSlither } = await import('../src/analyzer/slither-adapter.ts');
  const { writeFileSync, chmodSync } = await import('node:fs');
  assert.equal((await runSlither('', 'x')).ok, false);
  const stub = join(process.cwd(), `data-test-stub-${process.pid}.sh`);
  writeFileSync(stub, `#!/bin/sh\necho '{"success":true,"results":{"detectors":[{"check":"reentrancy-eth","impact":"High","confidence":"Medium","description":"stub output"}]}}'\n`);
  chmodSync(stub, 0o755);
  try {
    const r = await runSlither(stub, 'contract A {}');
    assert.equal(r.ok, true); assert.equal(r.detectors[0].check, 'reentrancy-eth'); assert.match(r.origin, /third-party/);
    const bad = join(process.cwd(), `data-test-stub2-${process.pid}.sh`);
    writeFileSync(bad, '#!/bin/sh\necho not-json\n'); chmodSync(bad, 0o755);
    assert.equal((await runSlither(bad, 'x')).ok, false); rmSync(bad);
    assert.equal((await runSlither('/nonexistent/slither', 'x')).ok, false);
  } finally { rmSync(stub, { force: true }); }
});
