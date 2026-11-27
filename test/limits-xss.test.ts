import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harness, addrs } from './helpers.ts';
import * as intel from '../src/services/intel.ts';
import { audit, verifyAuditChain } from '../src/db/audit.ts';

const FORBIDDEN = /\b(scam|scammer|criminal|fraudster|guilty|rug.?pull|safe to invest|guaranteed)\b/i;

test('XSS: user-controlled strings are escaped everywhere they render', async () => {
  const h = await harness(); const a = addrs(h);
  const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  intel.createIntel(h.ctx, { rtype: 'reported-malicious-address', subject: a.carol, title: 'T ' + xss, summary: 'Summary ' + xss + ' long enough', source_name: 'S ' + xss, source_url: 'https://example.test/x', confidence: 'low', status: 'active', data_class: 'user-submitted', as_of: '2026-01-01', evidence_note: 'n' }, { id: null, label: 't' }, 'approved');
  const id = h.ctx.db.get('SELECT MAX(id) AS id FROM intel_records')!.id;
  for (const p of ['/intel', `/intel/${id}`, `/address/${a.carol}?tab=labels`, `/address/${a.carol}`]) {
    const t = await (await h.get(p)).text();
    assert.ok(!t.includes('<img src=x'), p); assert.ok(!t.includes('<script>alert'), p);
  }
  const u = await h.asUser('researcher');
  const loc = (await u.post('/investigations', { title: 'Case <b>bold</b>' })).headers.get('location')!;
  await u.post(loc + '/notes', { note: 'note ' + xss });
  const page = await (await u.get(loc)).text();
  assert.ok(!page.includes('<img src=x') && !page.includes('<b>bold</b>') && page.includes('&lt;img src=x'));
  const exp = await (await u.get(loc + '/export?format=html')).text();
  assert.ok(!exp.includes('<img src=x') && !exp.includes('<script>alert'));
  // source excerpt rendering
  const src = `pragma solidity ^0.8.20;\n// ${xss}\ncontract W { address owner; function f() external { require(tx.origin == owner, "x"); } }`;
  const sub = await u.post(`/report/${a.vault}/source`, { source: src, runs: '200', optimize: '0' });
  assert.equal(sub.status, 303);
  const rep = await (await u.get(`/report/${a.vault}`)).text();
  assert.ok(rep.includes('tx.origin')); assert.ok(!rep.includes('<img src=x') && !rep.includes('<script>alert'));
  assert.match(rep, /Source not confirmed/);
});

test('security headers and no inline scripts', async () => {
  const h = await harness(); const a = addrs(h);
  for (const p of ['/', '/quick', '/intel', `/report/${a.vault}`, '/signin']) {
    const r = await h.get(p);
    const csp = r.headers.get('content-security-policy')!;
    assert.match(csp, /default-src 'self'/); assert.match(csp, /script-src 'self'/); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /object-src 'none'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    const t = await r.text();
    assert.ok(!/<script(?![^>]*\bsrc=)/i.test(t), `inline script on ${p}`); assert.ok(!/\son\w+=/i.test(t.replace(/<pre[\s\S]*?<\/pre>/g, '')), `inline handler on ${p}`);
  }
  const c = (await h.get('/')).headers.getSetCookie().join(';');
  assert.match(c, /HttpOnly/i); assert.match(c, /SameSite=Lax/i);
});

test('SQL injection strings are inert (parameterised queries)', async () => {
  const h = await harness();
  for (const q of ["' OR 1=1 --", "'; DROP TABLE users; --", '%', '_']) {
    const r = await h.get('/intel?q=' + encodeURIComponent(q) + '&rtype=' + encodeURIComponent(q));
    assert.equal(r.status, 200);
  }
  assert.ok(h.ctx.db.get('SELECT COUNT(*) AS n FROM users') !== undefined);
  assert.equal((await h.post('/search', { q: "0x' OR 1=1 --" })).status, 422);
  const u = await h.asUser('researcher');
  assert.equal((await u.post('/investigations', { title: "x'); DROP TABLE investigations;--" })).status, 303);
  assert.equal(h.ctx.db.get('SELECT COUNT(*) AS n FROM investigations')!.n, 1);
});

test('upload limits: size, extension, magic bytes, content type', async () => {
  const h = await harness();
  const u = await h.asUser('researcher'); const plain = await h.asUser('user');
  const loc = (await u.post('/investigations', { title: 'Upload tests' })).headers.get('location')!;
  const up = async (name: string, data: Uint8Array<ArrayBuffer> | string, who = u) => { const fd = new FormData(); fd.append('file', new File([data], name)); return who.postMultipart(loc + '/files', fd); };
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  assert.equal((await up('ok.png', png)).status, 303);
  assert.equal((await up('ok.pdf', '%PDF-1.4\n%x')).status, 303);
  assert.equal((await up('ok.json', '{"a":1}')).status, 303);
  assert.equal((await up('fake.png', 'GIF89a not a png')).status, 422);
  assert.equal((await up('fake.pdf', 'hello')).status, 422);
  assert.equal((await up('bad.json', '{not json')).status, 422);
  assert.equal((await up('run.exe', 'MZ')).status, 422);
  assert.equal((await up('page.html', '<script>1</script>')).status, 422);
  assert.equal((await up('nul.txt', new Uint8Array([104, 0, 105]))).status, 422);
  assert.equal((await up('empty.txt', '')).status, 422);
  assert.equal((await up('big.txt', 'a'.repeat(5_200_000))).status, 413);
  assert.equal((await up('role.txt', 'x', plain)).status, 403); // plain users cannot attach files
  const f = await u.get(loc + '/files/1');
  assert.equal(f.headers.get('content-disposition')!.startsWith('attachment'), true);
  assert.equal(f.headers.get('x-content-type-options'), 'nosniff');
  const page = await (await u.get(loc)).text(); assert.ok(page.includes('ok.png'));
});

test('source submission limits: oversize rejected before compile; wrong-compiler/garbage handled', async () => {
  const h = await harness({ CW_MAX_SOURCE_BYTES: '2000' }); const a = addrs(h);
  const u = await h.asUser('user');
  assert.equal((await u.post(`/report/${a.vault}/source`, { source: 'a'.repeat(30_000) })).status, 413);
  const bad = await u.post(`/report/${a.vault}/source`, { source: 'contract X { nonsense', runs: '200' });
  assert.equal(bad.status, 303); assert.match(bad.headers.get('location')!, /m=src-compile_failed/);
  const rep = await (await u.get(bad.headers.get('location')!)).text();
  assert.match(rep, /did not compile/);
  const v = h.ctx.db.get('SELECT verification_status FROM sources WHERE address=? ORDER BY id DESC', a.vault)!;
  assert.equal(v.verification_status, 'compile_failed');
});

test('source submission: exact source verifies and replaces "bytecode only" for an unverified contract', async () => {
  const h = await harness(); const a = addrs(h);
  const u = await h.asUser('user');
  const before = await (await u.get(`/report/${a.unverified}`)).text();
  assert.match(before, /Partial coverage: bytecode only/);
  const src = readFileSync(new URL('../corpus/priv_mint_owner.sol', import.meta.url), 'utf8');
  const r = await u.post(`/report/${a.unverified}/source`, { source: src, runs: '200', optimize: '0' });
  assert.match(r.headers.get('location')!, /src-verified_partial/); // file name differs from the build used for fixtures
  const after = await (await u.get(`/report/${a.unverified}`)).text();
  assert.ok(!/Partial coverage: bytecode only/.test(after)); assert.match(after, /Partial match/);
  assert.match(after, /CW-PRIV-MINT/);
});

test('rate limits: quick check per hour, sign-in attempts, anonymous requests per minute', async () => {
  const h = await harness({ CW_QUICK_PER_HOUR: '3', CW_ANON_PER_MINUTE: '40' }); const a = addrs(h);
  const hdr = { 'x-forwarded-for': '203.0.113.7' };
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await h.get(`/quick/${a.plain}`, { headers: hdr })).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  const body = await (await h.get(`/quick/${a.plain}`, { headers: hdr })).text();
  assert.match(body, /limit reached/);
  assert.equal((await h.get(`/quick/${a.plain}`, { headers: { 'x-forwarded-for': '203.0.113.8' } })).status, 200);
  const flood = [];
  for (let i = 0; i < 45; i++) flood.push((await h.get('/learn', { headers: { 'x-forwarded-for': '198.51.100.9' } })).status);
  assert.ok(flood.includes(429)); assert.equal(flood[0], 200);
  const fails = [];
  for (let i = 0; i < 12; i++) fails.push((await h.post('/signin', { email: 'a@b.co', password: 'x' }, { headers: { 'x-forwarded-for': '192.0.2.50' } })).status);
  assert.ok(fails.includes(429));
});

test('intel import: CSV and JSON, validation per row, pending until approved, size limit, admin only', async () => {
  const h = await harness({ CW_MAX_IMPORT_BYTES: '4000' }); const a = addrs(h);
  const admin = await h.asUser('platform_admin'); const researcher = await h.asUser('researcher');
  const head = 'rtype,subject,title,summary,source_name,source_url,evidence_url,evidence_note,confidence,status,data_class,as_of';
  const good = `reported-malicious-address,${a.frank},Imported report,"A cited source states this address was reported, with details.",Example Source,https://example.test/r,,,medium,active,cited-curated,2026-02-01`;
  const noEvidence = `reported-malicious-address,${a.grace},No evidence,"A source says something but gives no link.",Example Source,,,,low,active,cited-curated,2026-02-01`;
  const badAddr = `reported-malicious-address,0x123,Bad subject,"A source says something about a short address.",Example Source,https://example.test/r,,,low,active,cited-curated,2026-02-01`;
  const accusing = `reported-malicious-address,${a.dave},Accusation,"This wallet belongs to a criminal and is guilty.",Example Source,https://example.test/r,,,low,active,cited-curated,2026-02-01`;
  const csv = [head, good, noEvidence, badAddr, accusing].join('\n');
  const send = (who: typeof admin, name: string, body: string) => { const fd = new FormData(); fd.append('file', new File([body], name)); return who.postMultipart('/admin/intel/import', fd); };
  assert.equal((await send(researcher, 'x.csv', csv)).status, 403);
  const r = await send(admin, 'x.csv', csv);
  assert.equal(r.status, 303); const msg = decodeURIComponent(r.headers.get('location')!);
  assert.match(msg, /Imported 1 record\(s\) as pending; 3 rejected/);
  assert.equal(h.ctx.db.get("SELECT review_state FROM intel_records WHERE title='Imported report'")!.review_state, 'pending');
  assert.equal(intel.listIntel(h.ctx, { q: 'Imported report' }).length, 0); // pending is not public
  const res = intel.importIntel(h.ctx, JSON.stringify([{ rtype: 'phishing-domain', subject: 'bad.example', title: 'Domain report', summary: 'A source lists this domain as imitating a site.', source_name: 'Src', evidence_note: 'Screenshot referenced in report', confidence: 'high', data_class: 'cited-curated', as_of: '2026-02-02' }, { nope: true }]), 'json', { id: null, label: 't' });
  assert.deepEqual([res.imported, res.rejected.length], [1, 1]);
  assert.equal((await send(admin, 'x.csv', 'a'.repeat(9000))).status, 413);
  assert.match(decodeURIComponent((await send(admin, 'x.txt', 'zzz')).headers.get('location')!), /Only \.csv or \.json/);
  assert.throws(() => intel.importIntel(h.ctx, '{"a":1}', 'json', { id: null, label: 't' }), /array/);
});

test('intel moderation: approve, status changes need a reason, history and audit recorded, disputes stored', async () => {
  const h = await harness(); const a = addrs(h);
  const admin = await h.asUser('platform_admin');
  const { id } = intel.createIntel(h.ctx, { rtype: 'reported-malicious-address', subject: a.grace, title: 'Pending item', summary: 'A source states something about this address.', source_name: 'Src', source_url: 'https://example.test/y', confidence: 'medium', data_class: 'cited-curated', as_of: '2026-03-01' }, { id: null, label: 'x' }, 'pending');
  assert.equal((await h.get(`/intel/${id}`)).status, 404);
  assert.match(decodeURIComponent((await admin.post(`/admin/intel/${id}`, { review: 'approved', status: '', reason: 'ok' })).headers.get('location')!), /reason/);
  await admin.post(`/admin/intel/${id}`, { review: 'approved', status: '', reason: 'Checked evidence link' });
  assert.equal((await h.get(`/intel/${id}`)).status, 200);
  await admin.post(`/admin/intel/${id}`, { status: 'retracted', review: '', reason: 'Source retracted statement' });
  const page = await (await h.get(`/intel/${id}`)).text();
  assert.match(page, /Retracted/); assert.match(page, /Source retracted statement/); assert.match(page, /created \(pending\)/);
  assert.equal((await h.post(`/intel/${id}/dispute`, { email: 'subject@example.test', message: 'This is my address and the report is wrong.' })).status, 303);
  assert.equal(h.ctx.db.get('SELECT COUNT(*) AS n FROM intel_disputes WHERE record_id=?', id)!.n, 1);
  assert.equal((await h.post(`/intel/${id}/dispute`, { email: 'bad', message: 'short' })).status, 422);
  assert.ok(verifyAuditChain(h.ctx.db).ok);
  assert.ok(h.ctx.db.get("SELECT 1 FROM audit_log WHERE action='intel.update'"));
});

test('intel validation: evidence rule, address subject, neutral wording', () => {
  const h = { ctx: null as never };
  void h;
  const base = { rtype: 'reported-malicious-address', subject: '0x' + '11'.repeat(20), title: 'Valid title', summary: 'A source states something about it.', source_name: 'Src', confidence: 'low', data_class: 'cited-curated', as_of: '2026-01-01' };
  assert.throws(() => intel.IntelInput.parse(base), /evidence/);
  assert.ok(intel.IntelInput.parse({ ...base, source_url: 'https://example.test/a' }));
  assert.throws(() => intel.IntelInput.parse({ ...base, source_url: 'javascript:alert(1)' }));
  assert.throws(() => intel.IntelInput.parse({ ...base, source_url: 'https://example.test/a', as_of: 'yesterday' }));
  assert.throws(() => intel.IntelInput.parse({ ...base, source_url: 'https://example.test/a', subject: 'not-an-address' }));
});

test('audit log hash chain detects tampering', async () => {
  const h = await harness();
  audit(h.ctx.db, 'test', 'a', 't', { x: 1 }); audit(h.ctx.db, 'test', 'b', 't', {}); audit(h.ctx.db, 'test', 'c', 't', {});
  assert.ok(verifyAuditChain(h.ctx.db).ok);
  const mid = h.ctx.db.get("SELECT seq FROM audit_log WHERE action='b'")!.seq;
  h.ctx.db.run("UPDATE audit_log SET actor='mallory' WHERE seq=?", mid);
  const v = verifyAuditChain(h.ctx.db);
  assert.equal(v.ok, false); assert.equal(v.brokenAt, mid);
  const h2 = await harness(); audit(h2.ctx.db, 'x', 'y', 'z'); h2.ctx.db.run('DELETE FROM audit_log WHERE seq=(SELECT MIN(seq) FROM audit_log)');
  assert.equal(verifyAuditChain(h2.ctx.db).ok, false);
  const admin = await h.asUser('platform_admin');
  assert.match(await (await admin.get('/admin/audit')).text(), /BROKEN/);
});

test('neutral wording: no accusation or advice terms on explorer, quick check, report, intel and API output', async () => {
  const h = await harness(); const a = addrs(h);
  const pages = ['/', '/quick', `/quick/${a.open}`, `/quick/${a.mint}`, `/quick/${a.alice}`, `/intel`, '/intel/1', '/intel/2', '/intel/3', `/address/${a.open}`, `/address/${a.open}?tab=labels`, `/token/${a.open}`, `/token/${a.mint}`, `/report/${a.open}`, `/report/${a.vault}`, `/report/${a.proxy}`, `/report/${a.unverified}`, `/address/${a.w1}?tab=flow&dir=forward`, `/tx/${h.fx.flowTxs.drain}`];
  for (const p of pages) {
    const t = (await (await h.get(p, { headers: { 'x-forwarded-for': '203.0.113.' + Math.floor(Math.random() * 200) } })).text()).replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    const m = FORBIDDEN.exec(t.replace(/<[^>]+>/g, ' '));
    assert.equal(m, null, `${p}: "${m?.[0]}"`);
  }
});

test('paid features are off by default; free tier notice and no checkout surface', async () => {
  const h = await harness();
  assert.equal(h.ctx.cfg.paidFeatures, false);
  const dev = await (await h.get('/developers')).text();
  assert.match(dev, /Free tier only/); assert.ok(!/checkout|subscribe now|buy report|pricing/i.test(dev));
  const on = await harness({ CW_PAID_FEATURES: 'true' });
  assert.equal(on.ctx.cfg.paidFeatures, true);
  assert.ok(!/checkout|subscribe now|buy report/i.test(await (await on.get('/developers')).text())); // flag only; no payment code exists
});

test('health endpoint and 404/500 pages', async () => {
  const h = await harness();
  const r = await h.get('/healthz'); assert.equal(r.status, 200);
  const j = await r.json(); assert.equal(j.status, 'ok'); assert.equal(j.chain.mode, 'synthetic-fixture');
  assert.ok((await (await h.get('/healthz?deep=1')).json()).head >= 40);
  assert.equal((await h.get('/definitely-not-a-page')).status, 404);
  assert.equal((await h.get('/address/xyz')).status, 422);
  assert.equal((await h.get('/tx/0x12')).status, 422);
  assert.equal((await h.get(`/tx/0x${'1'.repeat(64)}`)).status, 404);
  assert.equal((await h.get('/static/../package.json')).status, 404);
  assert.equal((await h.get('/static/app.css')).status, 200);
});
