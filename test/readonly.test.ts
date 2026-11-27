import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RpcClient, HttpTransport, ReadOnlyViolation, READ_METHODS, type Transport } from '../src/chain/rpc.ts';
import { FakeChain } from '../src/chain/fakechain.ts';

const WRITE = ['eth_sendRawTransaction', 'eth_sendTransaction', 'eth_sign', 'eth_signTransaction', 'eth_signTypedData_v4', 'personal_sign', 'personal_unlockAccount', 'eth_accounts', 'eth_requestAccounts', 'wallet_addEthereumChain', 'debug_traceTransaction', 'eth_submitWork', 'miner_start', 'txpool_content', 'engine_newPayloadV3', 'ETH_SENDRAWTRANSACTION'];

test('RPC adapter refuses every write/sign/admin method before any transport is reached', async () => {
  const seen: string[] = [];
  const spy: Transport = { send: async (m) => { seen.push(m); return '0x0'; } };
  const rpc = new RpcClient(spy);
  for (const m of WRITE) await assert.rejects(rpc.request(m, ['0xdeadbeef']), ReadOnlyViolation, m);
  assert.deepEqual(seen, []);
  assert.ok(![...READ_METHODS].some((m) => /send|sign|personal|accounts|wallet|debug|admin|miner|txpool|engine/i.test(m)));
});

test('HTTP transport also refuses write methods and never opens a socket for them', async () => {
  const t = new HttpTransport('http://127.0.0.1:1/never-called', 1000);
  for (const m of WRITE) await assert.rejects(t.send(m, []), ReadOnlyViolation, m);
});

test('the fixture chain itself does not implement write methods (-32601)', async () => {
  const fc = new FakeChain();
  for (const m of ['eth_sendRawTransaction', 'eth_sendTransaction', 'eth_sign']) await assert.rejects(fc.send(m, []), /does not exist/);
});

test('read methods work through the adapter on the synthetic chain', async () => {
  const rpc = new RpcClient(new FakeChain());
  assert.equal(await rpc.chainId(), 424242);
  assert.ok((await rpc.blockNumber()) >= 40);
  assert.equal(await rpc.getCode('0x' + '12'.repeat(20)), '0x');
});

test('no source file contains a write RPC call, signing library or wallet-connect code', () => {
  const walk = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(e.name + '/', dir)) : [new URL(e.name, dir).pathname]));
  const files = [...walk(new URL('../src/', import.meta.url)), ...walk(new URL('../public/', import.meta.url))];
  const offenders: string[] = [];
  for (const f of files) {
    const t = readFileSync(f, 'utf8');
    if (/window\.ethereum|ethers|from 'viem'|web3\.js|walletconnect|privateKeyToAccount|signMessage|signTransaction|sendTransaction\(/i.test(t) && !f.endsWith('keyguard.ts')) offenders.push(f);
    // write-method names may appear only in the guard's own deny-list
    if (/eth_send\w+|eth_sign\w*/.test(t.replace(/\/\*\*[\s\S]*?\*\//g, '')) && !f.endsWith('chain/rpc.ts')) offenders.push(f + ' (write method name)');
  }
  assert.deepEqual(offenders, []);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const d of Object.keys(pkg.dependencies)) assert.ok(!/ethers|viem|web3|wallet|ethereumjs/i.test(d), d);
});

test('app exposes no state-changing chain route: no route accepts raw transactions or signatures', async () => {
  const { harness } = await import('./helpers.ts');
  const h = await harness();
  for (const p of ['/v1/send', '/v1/tx', '/send', '/broadcast', '/wallet', '/connect']) {
    const r = await h.app.request('http://localhost' + p, { method: 'POST', body: '{}' });
    assert.ok([403, 404, 405, 401].includes(r.status), `${p} -> ${r.status}`);
  }
});
