import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectSecret, scanFields } from '../src/security/keyguard.ts';
import { harness } from './helpers.ts';

// All values below are public documentation examples or invented; none is a real wallet secret.
const SEED12 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const SEED24 = 'legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title';
const KEY = 'ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'; // widely published test key
const XPRV = 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
const WIF = '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ';

test('detects seed phrases (12 and 24 words, mixed case/punctuation/newlines)', () => {
  assert.equal(detectSecret(SEED12), 'seed_phrase');
  assert.equal(detectSecret(SEED24), 'seed_phrase');
  assert.equal(detectSecret(SEED12.toUpperCase().replace(/ /g, ',\n ')), 'seed_phrase');
  assert.equal(detectSecret('my words: ' + SEED12 + ' thanks'), 'seed_phrase');
});
test('detects raw private keys, extended keys and WIF', () => {
  assert.equal(detectSecret(KEY), 'private_key');
  assert.equal(detectSecret('0x' + KEY), 'private_key');
  assert.equal(detectSecret(`private key: ${KEY.toUpperCase()}`), 'private_key');
  assert.equal(detectSecret(XPRV), 'extended_key');
  assert.equal(detectSecret(WIF), 'wif_key');
  assert.equal(detectSecret('seed phrase = 8f2a9c1d4e7b3a6f5c0d9e8b7a1c2d3e'), 'private_key');
});
test('0x+64 hex is accepted only where a transaction hash is legitimate', () => {
  assert.equal(detectSecret('0x' + KEY, { allowTxHash: true }), null);
  assert.equal(detectSecret('0x' + KEY, { allowTxHash: false }), 'private_key');
});
test('does not flag normal input', () => {
  for (const s of ['0x' + 'a'.repeat(40), 'This contract mints tokens to the owner and I want to check whether holders are concentrated before buying', 'Investigation: follow the funds from the vault to the hub wallet', '', 'abandon ability able about above absent absorb abstract absurd']) {
    assert.equal(detectSecret(s), null, s.slice(0, 30));
  }
});
test('scanFields walks nested bodies, skips password fields, honours tx-hash fields', () => {
  assert.ok(scanFields({ a: { b: [SEED12] } }));
  assert.equal(scanFields({ password: SEED12, _csrf: KEY }), null);
  assert.equal(scanFields({ q: '0x' + KEY }, { txHashFields: ['q'] }), null);
  assert.ok(scanFields({ note: '0x' + KEY }, { txHashFields: ['q'] }));
});

test('integration: pasted seed/key is rejected on every free-text form, never stored, logged or echoed', async () => {
  const h = await harness();
  const user = await h.asUser('researcher');
  const inv = (await (await user.post('/investigations', { title: 'Case one' })).headers.get('location'))!;
  const before = JSON.stringify(h.ctx.db.all("SELECT name FROM sqlite_master WHERE type='table'").map((t) => h.ctx.db.all(`SELECT * FROM ${t.name}`)));
  assert.ok(!before.includes('abandon abandon'));
  const attempts: [string, Response | Promise<Response>][] = [
    ['search', h.post('/search', { q: SEED12 })],
    ['search-key', h.post('/search', { q: KEY })],
    ['quick', h.post('/quick', { q: '0x' + KEY })],
    ['note', user.post(inv + '/notes', { note: 'my key is ' + KEY })],
    ['dispute', h.post('/intel/1/dispute', { email: 'a@example.test', message: SEED12 })],
    ['title', user.post('/investigations', { title: SEED12 })],
    ['apikey-name', (async () => { const d = await h.asUser('developer'); return d.post('/developers/keys', { name: SEED12, days: '30' }); })()],
  ];
  for (const [name, p] of attempts) {
    const r = await p; const body = await r.text();
    assert.equal(r.status, 400, `${name} should be 400`);
    assert.match(body, /never needs it/, name);
    assert.ok(!body.includes('abandon abandon') && !body.includes(KEY), `${name} echoed the secret`);
  }
  const after = JSON.stringify(h.ctx.db.all("SELECT name FROM sqlite_master WHERE type='table'").map((t) => h.ctx.db.all(`SELECT * FROM ${t.name}`)));
  assert.ok(!after.includes('abandon abandon') && !after.includes(KEY.slice(0, 20)), 'secret persisted in database');
  const logs = JSON.stringify(h.logs);
  assert.ok(!logs.includes('abandon') && !logs.includes(KEY.slice(0, 20)), 'secret in logs');
});

test('integration: investigation note and attachments cannot smuggle a key; tx hash in search still works', async () => {
  const h = await harness();
  const r = await h.post('/search', { q: h.fx.flowTxs.drain });
  assert.equal(r.status, 303); assert.match(r.headers.get('location')!, /^\/tx\/0x/);
  const user = await h.asUser('researcher');
  const inv = (await user.post('/investigations', { title: 'Files' })).headers.get('location')!;
  const fd = new FormData(); fd.append('file', new File([`secret: ${KEY}\n`], 'notes.txt', { type: 'text/plain' }));
  const up = await user.postMultipart(inv + '/files', fd);
  assert.equal(up.status, 422); assert.match(await up.text(), /private key or recovery phrase/);
});
