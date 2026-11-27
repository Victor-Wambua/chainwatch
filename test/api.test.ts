import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, addrs } from './helpers.ts';
import * as auth from '../src/services/auth.ts';
import { sha256 } from '../src/util.ts';
import { RateLimiter } from '../src/security/ratelimit.ts';

async function keyFor(h: Awaited<ReturnType<typeof harness>>, opts: { rate?: number } = {}) {
  const dev = await h.asUser('developer');
  const k = auth.createApiKey(h.ctx, dev.user.id, 'test key', 30);
  if (opts.rate) h.ctx.db.run('UPDATE api_keys SET rate_per_min=? WHERE id=?', opts.rate, k.record.id);
  return { key: k.key, rec: k.record, dev };
}
const call = (h: Awaited<ReturnType<typeof harness>>, path: string, key?: string, method = 'GET') =>
  h.app.request('http://localhost' + path, { method, headers: key ? { authorization: `Bearer ${key}` } : {} });

test('API key secret is returned once, stored only as a hash, prefix shown', async () => {
  const h = await harness();
  const { key, rec } = await keyFor(h);
  assert.match(key, /^cw_live_[0-9a-f]{48}$/);
  const row = h.ctx.db.get('SELECT * FROM api_keys WHERE id=?', rec.id)!;
  assert.equal(row.key_hash, sha256(key));
  assert.ok(!JSON.stringify(h.ctx.db.all('SELECT * FROM api_keys')).includes(key));
  assert.equal(row.prefix, key.slice(0, 12));
  // portal shows the secret once and never again
  const dev = await h.asUser('developer');
  const created = await (await dev.post('/developers/keys', { name: 'portal key', days: '90' })).text();
  const secret = /<code id="newkey">(cw_live_[0-9a-f]+)<\/code>/.exec(created)![1];
  const again = await (await dev.get('/developers')).text();
  assert.ok(!again.includes(secret)); assert.ok(again.includes(secret.slice(0, 12)));
});

test('authentication: missing, malformed, unknown, revoked and expired keys get 401', async () => {
  const h = await harness(); const a = addrs(h);
  const { key, rec, dev } = await keyFor(h);
  assert.equal((await call(h, `/v1/address/${a.alice}`)).status, 401);
  assert.equal((await call(h, `/v1/address/${a.alice}`, 'nope')).status, 401);
  assert.equal((await call(h, `/v1/address/${a.alice}`, 'cw_live_' + '0'.repeat(48))).status, 401);
  const ok = await call(h, `/v1/address/${a.alice}`, key);
  assert.equal(ok.status, 200);
  h.ctx.db.run("UPDATE api_keys SET expires_at='2000-01-01T00:00:00Z' WHERE id=?", rec.id);
  assert.equal((await call(h, `/v1/address/${a.alice}`, key)).status, 401);
  h.ctx.db.run('UPDATE api_keys SET expires_at=NULL WHERE id=?', rec.id);
  assert.equal((await call(h, `/v1/address/${a.alice}`, key)).status, 200);
  assert.equal((await dev.post(`/developers/keys/${rec.id}/revoke`, {})).status, 303);
  assert.equal((await call(h, `/v1/address/${a.alice}`, key)).status, 401);
  // disabled owner
  const k2 = auth.createApiKey(h.ctx, dev.user.id, 'second', null);
  h.ctx.db.run('UPDATE users SET disabled=1 WHERE id=?', dev.user.id);
  assert.equal((await call(h, `/v1/address/${a.alice}`, k2.key)).status, 401);
});

test('scopes are enforced per endpoint', async () => {
  const h = await harness(); const a = addrs(h);
  const { key, rec } = await keyFor(h);
  h.ctx.db.run('UPDATE api_keys SET scopes=? WHERE id=?', JSON.stringify(['read:address']), rec.id);
  assert.equal((await call(h, `/v1/address/${a.alice}`, key)).status, 200);
  const r = await call(h, `/v1/contract/${a.mint}/analysis`, key);
  assert.equal(r.status, 403); assert.equal((await r.json()).error.code, 'forbidden');
  assert.equal((await call(h, `/v1/address/${a.mint}/indicators`, key)).status, 403);
  assert.equal((await call(h, `/v1/contract/${a.mint}/report`, key)).status, 403);
  assert.equal((await call(h, `/v1/tx/${h.fx.flowTxs.drain}`, key)).status, 403);
});

test('per-key rate limit: 429 with Retry-After, headers on success, independent keys, usage recorded', async () => {
  const h = await harness(); const a = addrs(h);
  const k1 = await keyFor(h, { rate: 3 }); const k2 = await keyFor(h, { rate: 3 });
  const rs = [];
  for (let i = 0; i < 5; i++) rs.push(await call(h, `/v1/address/${a.alice}`, k1.key));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200, 429, 429]);
  assert.equal(rs[0].headers.get('x-ratelimit-limit'), '3'); assert.equal(rs[0].headers.get('x-ratelimit-remaining'), '2');
  assert.ok(Number(rs[3].headers.get('retry-after')) >= 1);
  assert.equal((await rs[3].json()).error.code, 'rate_limited');
  assert.equal((await call(h, `/v1/address/${a.alice}`, k2.key)).status, 200);
  const u = h.ctx.db.get('SELECT requests, limited FROM api_usage WHERE key_id=?', k1.rec.id)!;
  assert.deepEqual([u.requests, u.limited], [5, 2]);
  // window reset (injected clock)
  let t = 0; const lim = new RateLimiter(() => t);
  assert.ok(lim.hit('x', 1, 1000).allowed); assert.ok(!lim.hit('x', 1, 1000).allowed); t = 1001; assert.ok(lim.hit('x', 1, 1000).allowed);
});

test('endpoints: shape, block pinning, validation errors, errors never leak internals', async () => {
  const h = await harness(); const a = addrs(h);
  const { key } = await keyFor(h);
  const addr = await (await call(h, `/v1/address/${a.mint}`, key)).json();
  assert.equal(addr.meta.chainId, 424242); assert.equal(addr.meta.dataClass, 'synthetic-fixture'); assert.match(addr.meta.disclaimer, /not an audit/);
  assert.equal(addr.address.kind, 'contract'); assert.ok(Array.isArray(addr.reports));
  const an = await (await call(h, `/v1/contract/${a.proxy}/analysis`, key)).json();
  assert.equal(an.mode, 'source'); assert.ok(an.matrix.length === 9); assert.ok(an.findings.length > 0); assert.equal(an.proxy.upgrades.length, 3);
  const pinned = await (await call(h, `/v1/contract/${a.proxy}/analysis?block=25`, key)).json();
  assert.equal(pinned.meta.blockHeight, 25); assert.equal(pinned.proxy.upgrades.length, 1);
  const ind = await (await call(h, `/v1/address/${a.open}/indicators`, key)).json();
  assert.equal(ind.verdict, 'many'); assert.ok(ind.indicators.every((i: { evidence: unknown[] }) => i.evidence.length > 0));
  const rep = await (await call(h, `/v1/contract/${a.vault}/report`, key)).json();
  assert.match(rep.report.stamp.inputsHash, /^[0-9a-f]{64}$/);
  const rep2 = await (await call(h, `/v1/contract/${a.vault}/report`, key)).json();
  assert.equal(rep.report.stamp.inputsHash, rep2.report.stamp.inputsHash);
  const tx = await (await call(h, `/v1/tx/${h.fx.flowTxs.drain}`, key)).json();
  assert.equal(tx.transaction.hash, h.fx.flowTxs.drain);
  assert.equal((await call(h, `/v1/address/0x123`, key)).status, 422);
  assert.equal((await call(h, `/v1/address/${a.mint}?block=abc`, key)).status, 422);
  assert.equal((await call(h, `/v1/tx/0x12`, key)).status, 422);
  assert.equal((await call(h, `/v1/contract/${a.alice}/analysis`, key)).status, 404);
  assert.equal((await call(h, `/v1/tx/0x${'1'.repeat(64)}`, key)).status, 404);
  assert.equal((await call(h, `/v1/nope`, key)).status, 404);
});

test('API is read-only: no write verbs, no session-cookie auth', async () => {
  const h = await harness(); const a = addrs(h);
  const { key } = await keyFor(h);
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.ok([404, 405].includes((await call(h, `/v1/address/${a.alice}`, key, m)).status), m);
  const u = await h.asUser('developer');
  assert.equal((await u.get(`/v1/address/${a.alice}`)).status, 401);
});

test('OpenAPI document is valid-shaped and covers every routed endpoint', async () => {
  const h = await harness(); const a = addrs(h);
  const doc = await (await h.get('/v1/openapi.json')).json();
  assert.equal(doc.openapi, '3.1.0');
  const { key } = await keyFor(h);
  const paths = Object.keys(doc.paths);
  assert.equal(paths.length, 5);
  for (const p of paths) {
    const url = p.replace('{address}', a.mint).replace('{hash}', h.fx.flowTxs.drain);
    const r = await call(h, url, key);
    assert.equal(r.status, 200, p);
    const op = doc.paths[p].get;
    assert.ok(op.operationId && op.responses['200'] && op.responses['401'] && op.responses['429'], p);
  }
  for (const ref of JSON.stringify(doc).match(/#\/components\/[A-Za-z]+\/[A-Za-z]+/g)!) {
    const [, , group, name] = ref.split('/');
    assert.ok(doc.components[group][name], ref);
  }
  assert.ok(doc.components.securitySchemes.bearerKey);
});

test('key limit per user and name validation', async () => {
  const h = await harness();
  const dev = await h.asUser('developer');
  for (let i = 0; i < 10; i++) auth.createApiKey(h.ctx, dev.user.id, `key number ${i}`, null);
  assert.throws(() => auth.createApiKey(h.ctx, dev.user.id, 'one too many', null), /key limit/);
  assert.throws(() => auth.createApiKey(h.ctx, dev.user.id, 'x', null));
});
