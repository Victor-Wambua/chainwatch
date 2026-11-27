import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, addrs } from './helpers.ts';
import * as auth from '../src/services/auth.ts';
import { totpAt, verifyTotp, newTotpSecret } from '../src/security/password.ts';

const ROLES: (auth.Role | 'visitor')[] = ['visitor', 'user', 'researcher', 'developer', 'org_admin', 'platform_admin'];

type Exp = Record<string, [number, string?]>; // role -> [status, location prefix]
const redirectToSignin: [number, string] = [303, '/signin'];

test('AUTHZ MATRIX: every protected route x every role', async () => {
  const h = await harness(); const a = addrs(h);
  const clients: Record<string, Awaited<ReturnType<typeof h.asUser>>> = {};
  for (const r of ROLES.filter((x) => x !== 'visitor')) clients[r] = await h.asUser(r as auth.Role);
  if (!h.ctx.db.get("SELECT 1 FROM users WHERE org_id=1")) h.ctx.db.run('UPDATE users SET org_id=1 WHERE role=?', 'org_admin');
  const rows: { name: string; method: 'GET' | 'POST'; path: string; fields?: Record<string, string>; exp: Exp }[] = [
    { name: 'home', method: 'GET', path: '/', exp: Object.fromEntries(ROLES.map((r) => [r, [200]])) },
    { name: 'investigations list', method: 'GET', path: '/investigations', exp: { visitor: redirectToSignin, user: [200], researcher: [200], developer: [200], org_admin: [200], platform_admin: [200] } },
    { name: 'settings', method: 'GET', path: '/settings', exp: { visitor: redirectToSignin, user: [200], researcher: [200], developer: [200], org_admin: [200], platform_admin: [200] } },
    { name: 'developers docs page (public)', method: 'GET', path: '/developers', exp: Object.fromEntries(ROLES.map((r) => [r, [200]])) },
    { name: 'create API key', method: 'POST', path: '/developers/keys', fields: { name: 'matrix key', days: '30' }, exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [200], org_admin: [200], platform_admin: [200] } },
    { name: 'admin users', method: 'GET', path: '/admin/users', exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [403], org_admin: [200], platform_admin: [200] } },
    { name: 'admin intel moderation', method: 'GET', path: '/admin/intel', exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [403], org_admin: [403], platform_admin: [200] } },
    { name: 'admin audit', method: 'GET', path: '/admin/audit', exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [403], org_admin: [403], platform_admin: [200] } },
    { name: 'admin config', method: 'GET', path: '/admin/config', exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [403], org_admin: [403], platform_admin: [200] } },
    { name: 'intel status change', method: 'POST', path: '/admin/intel/2', fields: { status: 'disputed', reason: 'matrix test reason' }, exp: { visitor: redirectToSignin, user: [403], researcher: [403], developer: [403], org_admin: [403], platform_admin: [303, '/admin/intel'] } },
    { name: 'submit source (empty body is rejected after authz)', method: 'POST', path: `/report/${a.vault}/source`, fields: { source: '' }, exp: { visitor: redirectToSignin, user: [303, '/report/'], researcher: [303, '/report/'], developer: [303, '/report/'], org_admin: [303, '/report/'], platform_admin: [303, '/report/'] } },
    { name: 'create investigation', method: 'POST', path: '/investigations', fields: { title: 'Matrix case' }, exp: { visitor: redirectToSignin, user: [303, '/investigations/'], researcher: [303, '/investigations/'], developer: [303, '/investigations/'], org_admin: [303, '/investigations/'], platform_admin: [303, '/investigations/'] } },
  ];
  const failures: string[] = [];
  for (const row of rows) for (const role of ROLES) {
    const [wantStatus, wantLoc] = row.exp[role];
    const res = role === 'visitor'
      ? (row.method === 'GET' ? await h.get(row.path) : await h.post(row.path, row.fields ?? {}))
      : (row.method === 'GET' ? await clients[role].get(row.path) : await clients[role].post(row.path, row.fields ?? {}));
    const loc = res.headers.get('location') ?? '';
    if (res.status !== wantStatus || (wantLoc && !loc.startsWith(wantLoc))) failures.push(`${row.name} as ${role}: got ${res.status} ${loc}, want ${wantStatus} ${wantLoc ?? ''}`);
  }
  assert.deepEqual(failures, []);
});

test('MATRIX data structure: privileges only widen along the intended roles', () => {
  assert.ok(!auth.can('visitor', 'investigation.own'));
  assert.ok(auth.can('researcher', 'investigation.attach') && !auth.can('developer', 'investigation.attach'));
  assert.ok(auth.can('developer', 'apikey.manage') && !auth.can('researcher', 'apikey.manage'));
  assert.ok(auth.can('org_admin', 'org.users') && !auth.can('org_admin', 'admin.intel'));
  assert.ok(auth.PERMISSIONS.every((p) => auth.can('platform_admin', p)));
});

test('MFA: admin roles cannot use privileged pages until TOTP is verified; wrong code rejected; correct code unlocks', async () => {
  const h = await harness();
  const r = await auth.register(h.ctx, 'root@example.test', 'correct horse battery staple', 'platform_admin');
  const secret = auth.beginTotp(h.ctx, r.user!.id); auth.confirmTotp(h.ctx, r.user!.id, totpAt(secret, Date.now()));
  // real sign-in flow
  const si = await h.post('/signin', { email: 'root@example.test', password: 'correct horse battery staple' });
  assert.equal(si.status, 303); assert.equal(si.headers.get('location'), '/mfa');
  const sid = si.headers.getSetCookie().find((c) => c.startsWith('cw_sid='))!.split(';')[0];
  const csrfC = h.app.request('http://localhost/mfa', { headers: { cookie: sid } });
  const page = await (await csrfC).text();
  const adminBefore = await h.get('/admin/audit', { cookie: sid });
  assert.equal(adminBefore.status, 303); assert.equal(adminBefore.headers.get('location'), '/mfa');
  const csrfCookie = (await h.app.request('http://localhost/mfa', { headers: { cookie: sid } })).headers.getSetCookie().find((c) => c.startsWith('cw_csrf='))?.split(';')[0];
  void page; void csrfCookie;
  const bad = await h.post('/mfa', { code: '000000' }, { cookie: sid });
  assert.equal(bad.status, 400);
  assert.equal((await h.get('/admin/audit', { cookie: sid })).status, 303);
  const good = await h.post('/mfa', { code: totpAt(secret, Date.now()) }, { cookie: sid });
  assert.equal(good.status, 303);
  assert.equal((await h.get('/admin/audit', { cookie: sid })).status, 200);
});

test('MFA: an admin without enrolment is sent to enrol and treated as a visitor meanwhile', async () => {
  const h = await harness();
  const r = await auth.register(h.ctx, 'org@example.test', 'correct horse battery staple', 'org_admin', 1);
  const si = await h.post('/signin', { email: 'org@example.test', password: 'correct horse battery staple' });
  assert.equal(si.headers.get('location'), '/mfa/enrol');
  const sid = si.headers.getSetCookie().find((c) => c.startsWith('cw_sid='))!.split(';')[0];
  assert.equal((await h.get('/admin/users', { cookie: sid })).headers.get('location'), '/mfa/enrol');
  const enrol = await (await h.get('/mfa/enrol', { cookie: sid })).text();
  const secret = /id="totp-secret">([A-Z2-7]+)</.exec(enrol)![1];
  assert.equal((await h.post('/mfa/enrol', { code: '123456' }, { cookie: sid })).status, 400);
  assert.equal((await h.post('/mfa/enrol', { code: totpAt(secret, Date.now()) }, { cookie: sid })).status, 303);
  assert.equal((await h.get('/admin/users', { cookie: sid })).status, 200);
  assert.ok(auth.getUser(h.ctx, r.user!.id)!.totpEnabled);
});

test('TOTP matches the RFC 6238 test vector and tolerates one step of drift only', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  assert.equal(totpAt(secret, 59_000), '287082');
  assert.equal(totpAt(secret, 1111111109_000), '081804');
  assert.ok(verifyTotp(secret, '287082', 59_000));
  assert.ok(verifyTotp(secret, '287082', 59_000 + 30_000));
  assert.ok(!verifyTotp(secret, '287082', 59_000 + 120_000));
  assert.ok(!verifyTotp(secret, 'abcdef', 59_000));
  assert.match(newTotpSecret(), /^[A-Z2-7]{32}$/);
});

test('IDOR: users cannot read, change, export or download another user\'s investigation', async () => {
  const h = await harness();
  const A = await h.asUser('researcher'); const B = await h.asUser('researcher');
  const loc = (await A.post('/investigations', { title: 'A private case' })).headers.get('location')!;
  await A.post(loc + '/notes', { note: 'private note of A' });
  const fd = new FormData(); fd.append('file', new File(['hello'], 'a.txt', { type: 'text/plain' }));
  assert.equal((await A.postMultipart(loc + '/files', fd)).status, 303);
  for (const [m, p] of [['GET', loc], ['GET', loc + '/export?format=json'], ['GET', loc + '/export?format=html'], ['GET', loc + '/files/1']] as const) {
    const r = await B.get(p); assert.ok([404].includes(r.status), `${m} ${p} -> ${r.status}`);
    assert.ok(!(await r.text()).includes('private note of A'));
  }
  assert.equal((await B.post(loc + '/notes', { note: 'intrusion' })).status, 404);
  assert.equal((await B.post(loc + '/delete', {})).status, 404);
  assert.equal((await B.post(loc + '/items/1/remove', {})).status, 404);
  assert.equal((await A.get(loc)).status, 200);
});

test('org admin can manage only own-org users and cannot grant admin roles', async () => {
  const h = await harness();
  h.ctx.db.run('INSERT INTO orgs(name,created_at) VALUES(?,?)', 'Other Org', new Date().toISOString());
  const oa = await h.asUser('org_admin');
  const mine = await auth.register(h.ctx, 'mine@example.test', 'correct horse battery staple', 'user', 1);
  const other = await auth.register(h.ctx, 'other@example.test', 'correct horse battery staple', 'user', 2);
  assert.equal((await oa.post(`/admin/users/${other.user!.id}`, { role: 'developer', disabled: '0' })).status, 403);
  assert.equal((await oa.post(`/admin/users/${mine.user!.id}`, { role: 'platform_admin', disabled: '0' })).status, 403);
  assert.equal((await oa.post(`/admin/users/${mine.user!.id}`, { role: 'developer', disabled: '0' })).status, 303);
  assert.equal(auth.getUser(h.ctx, mine.user!.id)!.role, 'developer');
  assert.equal((await oa.post(`/admin/users/${mine.user!.id}`, { role: 'developer', disabled: '1' })).status, 303);
  assert.ok(auth.getUser(h.ctx, mine.user!.id)!.disabled);
  const listing = await (await oa.get('/admin/users')).text();
  assert.ok(!listing.includes('other@example.test'));
});

test('CSRF: state-changing requests without a valid token are refused', async () => {
  const h = await harness();
  const u = await h.asUser('researcher');
  const none = await h.app.request('http://localhost/investigations', { method: 'POST', headers: { cookie: u.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'title=No+token' });
  assert.equal(none.status, 403);
  assert.equal((await u.post('/investigations', { title: 'Bad token' }, { csrfOverride: 'deadbeef' })).status, 403);
  assert.equal((await h.app.request('http://localhost/search', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'q=0x' })).status, 403);
  assert.equal((await h.app.request('http://localhost/signin', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a@b.co&password=x' })).status, 403);
  assert.equal((await h.app.request('http://localhost/signout', { method: 'POST', headers: { cookie: u.cookie } })).status, 403);
  // a token minted for another browser does not work
  const other = await h.asUser('researcher');
  assert.equal((await u.post('/investigations', { title: 'cross token' }, { csrfOverride: await other.csrf() })).status, 403);
  assert.equal((await u.post('/investigations', { title: 'good token' })).status, 303);
});

test('sessions: expire, are destroyed on sign-out, and password change revokes them', async () => {
  const h = await harness();
  const r = await auth.register(h.ctx, 's@example.test', 'correct horse battery staple', 'user');
  const s = auth.createSession(h.ctx, r.user!.id, true, 1_000);
  assert.ok(auth.getSession(h.ctx, s.token, 1_000 + 1000));
  assert.equal(auth.getSession(h.ctx, s.token, 1_000 + auth.SESSION_TTL_MS + 1), null);
  assert.equal(auth.getSession(h.ctx, 'not-a-token'), null);
  const s2 = auth.createSession(h.ctx, r.user!.id, true);
  assert.equal(await auth.changePassword(h.ctx, r.user!.id, 'wrong', 'another long passphrase'), 'Current password is incorrect.');
  assert.equal(await auth.changePassword(h.ctx, r.user!.id, 'correct horse battery staple', 'another long passphrase'), null);
  assert.equal(auth.getSession(h.ctx, s2.token), null);
  assert.ok((await auth.login(h.ctx, 's@example.test', 'another long passphrase')).user);
});

test('login: generic error, lock-out after 5 failures, password policy, duplicate email', async () => {
  const h = await harness();
  await auth.register(h.ctx, 'l@example.test', 'correct horse battery staple', 'user');
  assert.equal((await auth.login(h.ctx, 'nobody@example.test', 'x')).error, 'Email or password is incorrect.');
  for (let i = 0; i < 5; i++) assert.equal((await auth.login(h.ctx, 'l@example.test', 'wrong')).error, 'Email or password is incorrect.');
  assert.equal((await auth.login(h.ctx, 'l@example.test', 'correct horse battery staple')).locked, true);
  assert.ok((await auth.login(h.ctx, 'l@example.test', 'correct horse battery staple', Date.now() + 16 * 60_000)).user);
  assert.match((await auth.register(h.ctx, 'x@example.test', 'short')).error!, /12 characters/);
  assert.match((await auth.register(h.ctx, 'l@example.test', 'correct horse battery staple')).error!, /already exists/);
  assert.match((await auth.register(h.ctx, 'not-an-email', 'correct horse battery staple')).error!, /valid email/);
  const row = h.ctx.db.get('SELECT pass_hash FROM users WHERE email=?', 'l@example.test')!;
  assert.match(row.pass_hash, /^scrypt\$/); assert.ok(!row.pass_hash.includes('correct horse'));
});

test('account deletion removes personal data but keeps the audit chain valid', async () => {
  const h = await harness();
  const u = await h.asUser('researcher');
  await u.post('/investigations', { title: 'To be deleted' });
  const res = await u.post('/settings/delete', { confirm: 'DELETE' });
  assert.equal(res.status, 303);
  assert.equal(h.ctx.db.get('SELECT COUNT(*) AS n FROM investigations')!.n, 0);
  assert.equal(h.ctx.db.get('SELECT COUNT(*) AS n FROM users WHERE id=?', u.user.id)!.n, 0);
  const { verifyAuditChain } = await import('../src/db/audit.ts');
  assert.ok(verifyAuditChain(h.ctx.db).ok);
});

test('TOTP seed is encrypted at rest and still verifies; tampering or wrong key fails', async () => {
  const { encryptField, decryptField } = await import('../src/util.ts');
  const h = await harness();
  const r = await auth.register(h.ctx, 'enc@example.test', 'correct horse battery staple', 'org_admin', 1);
  const secret = auth.beginTotp(h.ctx, r.user!.id);
  const stored = h.ctx.db.get('SELECT totp_secret FROM users WHERE id=?', r.user!.id)!.totp_secret as string;
  assert.ok(stored.startsWith('enc1:')); assert.ok(!stored.includes(secret));
  assert.ok(auth.confirmTotp(h.ctx, r.user!.id, totpAt(secret, Date.now())));
  assert.ok(auth.checkTotp(h.ctx, r.user!.id, totpAt(secret, Date.now())));
  assert.throws(() => decryptField('another key', stored));
  const t = encryptField('k', 'hello'); assert.equal(decryptField('k', t), 'hello'); assert.throws(() => decryptField('k', t.slice(0, -4) + 'AAAA'));
});
