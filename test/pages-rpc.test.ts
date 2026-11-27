import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { harness, addrs } from './helpers.ts';
import { HttpTransport, RpcClient, RpcError } from '../src/chain/rpc.ts';
import { FakeChain } from '../src/chain/fakechain.ts';
import { loadConfig } from '../src/config.ts';
import { createContext } from '../src/context.ts';
import { createApp } from '../src/app.ts';
import { checksum, validChecksum, fmtUnits, canonical, esc } from '../src/util.ts';
import { parseCsv } from '../src/services/intel.ts';

test('HttpTransport speaks JSON-RPC to a local server, rate-limits, maps errors and caches in RpcClient', async () => {
  const fc = new FakeChain(); let hits = 0;
  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d));
    req.on('end', async () => {
      hits++;
      const j = JSON.parse(b);
      try { res.end(JSON.stringify({ jsonrpc: '2.0', id: j.id, result: await fc.send(j.method, j.params) })); }
      catch (e) { res.end(JSON.stringify({ jsonrpc: '2.0', id: j.id, error: { code: (e as RpcError).code, message: (e as Error).message } })); }
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const rpc = new RpcClient(new HttpTransport(url, 50), { cacheMs: 60_000 });
    assert.equal(await rpc.chainId(), 424242);
    assert.equal(await rpc.blockNumber(), 40);
    await rpc.blockNumber(); await rpc.blockNumber();
    assert.equal(hits, 2); assert.equal(rpc.cacheHits, 2);
    assert.equal(await rpc.call('0x' + '12'.repeat(20), '0x06fdde03'), null); // revert maps to null
    const t0 = Date.now();
    const slow = new RpcClient(new HttpTransport(url, 5), { cacheMs: 0 });
    for (let i = 0; i < 4; i++) await slow.blockNumber();
    assert.ok(Date.now() - t0 >= 3 * 190, 'rate limit spacing');
  } finally { srv.close(); }
});

test('HTTP transport surfaces HTTP errors', async () => {
  const srv = createServer((_q, res) => { res.statusCode = 503; res.end('x'); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  try { await assert.rejects(new HttpTransport(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`, 100).send('eth_chainId', []), /RPC HTTP 503/); } finally { srv.close(); }
});

test('app degrades to a safe error page when the chain provider fails', async () => {
  const cfg = loadConfig({ NODE_ENV: 'test', CW_SESSION_SECRET: 'x'.repeat(32) });
  const broken = { send: async () => { throw new Error('upstream down 0x' + 'ab'.repeat(32)); } };
  const ctx = createContext(cfg, { dbPath: ':memory:', transport: broken });
  const logs: Record<string, unknown>[] = [];
  const app = createApp(ctx, { log: (l) => logs.push(l) });
  const r = await app.request('http://localhost/address/0x' + '12'.repeat(20));
  assert.equal(r.status, 500); const t = await r.text();
  assert.match(t, /Something went wrong/); assert.ok(!t.includes('upstream down'));
  assert.ok(!JSON.stringify(logs).includes('ab'.repeat(32)));
  assert.equal((await app.request('http://localhost/healthz')).status, 200);
  assert.equal((await (await app.request('http://localhost/healthz?deep=1')).json()).status, 'degraded');
});

test('quick check flows: input validation, wallet, unknown contract, verdict wording', async () => {
  const h = await harness(); const a = addrs(h);
  const q = async (v: string) => h.post('/quick', { q: v });
  assert.match(await (await q('')).text(), /Paste a token contract address/);
  assert.match(await (await q('0x1234')).text(), /incomplete/);
  assert.match(await (await q('hello')).text(), /not a valid address/);
  const mixed = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAEd'; // wrong checksum (last char case)
  assert.match(await (await q(mixed)).text(), /checksum/);
  const ok = await q(checksum(a.open)); assert.equal(ok.status, 303); assert.equal(ok.headers.get('location'), `/quick/${a.open}`);
  const res = await (await h.get(`/quick/${a.open}`)).text();
  assert.match(res, /Many risk indicators observed/); assert.match(res, /not proof/); assert.match(res, /What does this mean/);
  assert.match(await (await h.get(`/quick/${a.plain}`)).text(), /Few risk indicators observed/);
  assert.match(await (await h.get(`/quick/${a.alice}`)).text(), /That is a wallet, not a token/);
  assert.match(await (await h.get(`/quick/${a.unverified}`)).text(), /Source is not published/);
  assert.match(await (await h.get(`/quick/0x${'ab'.repeat(20)}`)).text(), /wallet, not a token/);
});

test('search routing and explorer pages show data origin, verification and coverage', async () => {
  const h = await harness(); const a = addrs(h);
  assert.equal((await h.post('/search', { q: a.mint.toUpperCase().replace('0X', '0x') })).headers.get('location'), `/address/${a.mint}`);
  assert.equal((await h.post('/search', { q: '' })).status, 422);
  assert.equal((await h.post('/search', { q: 'vitalik.eth' })).status, 422);
  const addrPage = await (await h.get(`/address/${a.mint}`)).text();
  assert.match(addrPage, /Verified source|Partial match/); assert.match(addrPage, /On-chain fact/); assert.match(addrPage, /Synthetic demonstration data/); assert.match(addrPage, /indexed blocks only/);
  assert.match(await (await h.get(`/address/${a.unverified}`)).text(), /Unverified \(bytecode only\)/);
  const tok = await (await h.get(`/token/${a.mint}`)).text();
  assert.match(tok, /Holder concentration/); assert.match(tok, /9\d\.\d\d%/); assert.match(tok, /Privileged functions/);
  assert.equal((await h.get(`/token/${a.alice}`)).headers.get('location'), `/address/${a.alice}`);
  const act = await (await h.get(`/address/${a.w1}?tab=activity`)).text(); assert.match(act, /transactions in the indexed range/);
  const tr = await (await h.get(`/address/${a.alice}?tab=transfers`)).text(); assert.match(tr, /ERC20/);
  const flow = await (await h.get(`/address/${a.w1}?tab=flow&dir=forward&view=graph`)).text();
  assert.match(flow, /<svg/); assert.match(flow, /Accessible table/); assert.match(flow, /End points/); assert.match(flow, /Internal contract-to-contract/);
  const tx = await (await h.get(`/tx/${h.fx.flowTxs.drain}`)).text(); assert.match(tx, /Trace forward/);
  const home = await (await h.get('/')).text(); assert.match(home, /Indexed blocks/);
});

test('report page: matrix, findings with excerpts and false-positive notes, filters, coverage, stamp', async () => {
  const h = await harness(); const a = addrs(h);
  const rep = await (await h.get(`/report/${a.vault}`)).text();
  assert.match(rep, /Privilege matrix/); assert.match(rep, /CW-VUL-REENT/); assert.match(rep, /False-positive note/); assert.match(rep, /Reproducibility stamp/); assert.match(rep, /not an audit/i);
  assert.match(rep, /Not covered/); assert.match(rep, /class="hl"/);
  assert.match(await (await h.get(`/report/${a.vault}?sev=critical`)).text(), /No findings match this filter/);
  assert.match(await (await h.get(`/report/${a.unverified}`)).text(), /Partial coverage: bytecode only/);
  assert.match(await (await h.get(`/report/${a.proxy}`)).text(), /Upgrade history/);
  assert.match(await (await h.get(`/report/${a.alice}`)).text(), /nothing to analyse/);
  const json = await h.get(`/report/${a.vault}/json?block=40`);
  assert.match(json.headers.get('content-disposition')!, /attachment/);
  assert.equal(JSON.parse(await json.text()).stamp.blockHeight, 40);
});

test('signed-in flow: sign up, save report to investigation, mark finding reviewed, export, settings export', async () => {
  const h = await harness(); const a = addrs(h);
  const su = await h.post('/signup', { email: 'new@example.test', password: 'correct horse battery staple', password2: 'correct horse battery staple' });
  assert.equal(su.status, 303);
  assert.match(await (await h.post('/signup', { email: 'new@example.test', password: 'x', password2: 'y' })).text(), /do not match/);
  const u = await h.asUser('researcher');
  const loc = (await u.post('/investigations', { title: 'Vault review' })).headers.get('location')!;
  const id = loc.split('/').pop()!;
  assert.equal((await u.post(`/report/${a.vault}/save`, { inv: id })).status, 303);
  assert.equal((await u.post(`/report/${a.vault}/review`, { rule: 'CW-VUL-REENT' })).status, 303);
  assert.match(await (await u.get(`/report/${a.vault}`)).text(), /Reviewed/);
  await u.post(`${loc}/notes`, { note: 'Reviewed the vault; withdraw order is a concern.' });
  assert.equal((await u.post('/investigations', { title: 'ab' })).status, 422);
  assert.equal((await u.post(`${loc}/notes`, { note: 'x' })).status, 422);
  const html = await (await u.get(`${loc}/export?format=html`)).text();
  assert.match(html, /Reproducibility stamp/); assert.match(html, /Vault review/); assert.match(html, /withdraw order/);
  const print = await (await u.get(`${loc}/export?format=print`)).text(); assert.match(print, /data-print/);
  const jsonRes = await u.get(`${loc}/export?format=json`); assert.match(jsonRes.headers.get('content-disposition')!, /\.json/);
  assert.equal(JSON.parse(await jsonRes.text()).items.length, 2);
  assert.equal((await (await u.get('/settings/export')).json()).investigations[0].items.length, 2);
  assert.match(await (await u.post(`${loc}/items/2/remove`, {})).headers.get('location')!, /investigations/);
  const lim = await h.asUser('user');
  for (let i = 0; i < 5; i++) await lim.post('/investigations', { title: `Case ${i} here` });
  assert.match(await (await lim.post('/investigations', { title: 'Sixth case' })).text(), /limit reached/);
});

test('learn pages: every topic referenced by a rule or indicator exists with five parts', async () => {
  const { RULES } = await import('../src/analyzer/rules.ts');
  const { TOPIC_BY_ID } = await import('../src/web/learn.ts');
  const ids = new Set(Object.values(RULES).map((r) => r.explainer));
  for (const e of ['unverified-source', 'concentration', 'minting', 'admin-permissions', 'upgradeability', 'implementation-change', 'vulnerable-patterns', 'threat-intel', 'ownership']) ids.add(e);
  const h = await harness();
  for (const id of ids) {
    assert.ok(TOPIC_BY_ID.has(id), id);
    const t = await (await h.get(`/learn/${id}`)).text();
    for (const part of ['What it is', 'Why it matters', 'When it is normal', 'What to check', 'What we cannot tell you']) assert.match(t, new RegExp(part), `${id}:${part}`);
  }
  assert.equal((await h.get('/learn/zzz')).status, 404);
  assert.match(await (await h.get('/learn?q=mint')).text(), /Minting/);
});

test('utilities', () => {
  assert.equal(checksum('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed'), '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed');
  assert.ok(validChecksum('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')); assert.ok(!validChecksum('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAEd')); assert.ok(validChecksum('0x' + 'ab'.repeat(20)));
  assert.equal(fmtUnits(1234567890000000000n, 18), '1.234567'); assert.equal(fmtUnits(5n * 10n ** 18n, 18), '5'); assert.equal(fmtUnits(1000000n, 0), '1,000,000'); assert.equal(fmtUnits(-1500000000000000000n, 18), '-1.5');
  assert.equal(canonical({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
  assert.equal(esc('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.deepEqual(parseCsv('a,b\n"x, y",2\r\n"q""r",3'), [{ a: 'x, y', b: '2' }, { a: 'q"r', b: '3' }]);
});
