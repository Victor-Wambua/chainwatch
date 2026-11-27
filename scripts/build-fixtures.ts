import { readFileSync, writeFileSync } from 'node:fs';
import { compileSource, BUNDLED_SOLC } from '../src/analyzer/compile.ts';

const names: Record<string, string> = {
  plain_token: 'benign_plain_token.sol',
  mint_owner: 'priv_mint_owner.sol',
  blacklist_pause: 'priv_blacklist_pause.sol',
  upgradeable_proxy: 'priv_upgradeable.sol',
  open_mint: 'vuln_mint_open.sol',
  vault_vuln: 'vuln_reentrancy.sol',
  plain_wallet: 'benign_txorigin.sol',
};
const out: Record<string, { file: string; contract: string; runtimeHex: string; source: string }> = {};
for (const [key, file] of Object.entries(names)) {
  const source = readFileSync(new URL(`../corpus/${file}`, import.meta.url), 'utf8');
  const r = await compileSource(source, { fileName: file });
  if (!r.ok) throw new Error(`${file}: ${r.errors.join('; ')}`);
  const c = r.contracts[r.contracts.length - 1];
  out[key] = { file, contract: c.name, runtimeHex: c.runtimeHex, source };
}
writeFileSync(new URL('../fixtures/compiled.json', import.meta.url), JSON.stringify({ label: 'SYNTHETIC fixture bytecode compiled from corpus/ with bundled solc', solc: BUNDLED_SOLC, contracts: out }, null, 1) + '\n');
console.log('fixtures written', Object.keys(out), BUNDLED_SOLC);
