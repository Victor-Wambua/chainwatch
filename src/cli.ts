/**
 * Operator CLI. Live RPC is used ONLY through explicit commands here (never in tests):
 *   node src/cli.ts seed                         load the synthetic fixture chain into the local DB
 *   node src/cli.ts index <from> <to>            index a block range via CW_RPC_URL (rate limited by CW_RPC_RPS)
 *   node src/cli.ts create-admin <email>         create a platform admin (password from CW_ADMIN_PASSWORD); MFA is enrolled at first sign-in
 *   node src/cli.ts audit-verify                 verify the audit hash chain
 *   node src/cli.ts slither <file.sol>           OPTIONAL: run a user-installed Slither (CW_SLITHER_PATH); output is third-party, not part of verdicts
 */
import { loadConfig } from './config.ts';
import { createContext } from './context.ts';
import { seedFixture } from './services/seed.ts';
import { indexRange } from './chain/indexer.ts';
import { register } from './services/auth.ts';
import { verifyAuditChain } from './db/audit.ts';
import { runSlither } from './analyzer/slither-adapter.ts';
import { readFileSync } from 'node:fs';

const [cmd, ...args] = process.argv.slice(2);
const cfg = loadConfig();
const ctx = createContext(cfg);
try {
  if (cmd === 'seed') {
    if (cfg.rpcUrl) throw new Error('seed loads the synthetic fixture chain; unset CW_RPC_URL');
    console.log(await seedFixture(ctx));
  } else if (cmd === 'index') {
    if (!cfg.rpcUrl) throw new Error('index needs CW_RPC_URL (explicit live RPC use)');
    const from = Number(args[0]), to = Number(args[1]);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) throw new Error('usage: index <from> <to>');
    const chain = await ctx.rpc.chainId();
    if (chain !== cfg.chainId) throw new Error(`RPC chain id ${chain} differs from CW_CHAIN_ID ${cfg.chainId}`);
    console.log(await indexRange(ctx.db, ctx.rpc, cfg.chainId, from, to));
  } else if (cmd === 'create-admin') {
    const pw = process.env.CW_ADMIN_PASSWORD ?? '';
    const r = await register(ctx, args[0] ?? '', pw, 'platform_admin');
    if (!r.user) throw new Error(r.error);
    console.log(`created platform admin id=${r.user.id}; sign in and enrol two-step verification`);
  } else if (cmd === 'audit-verify') {
    console.log(verifyAuditChain(ctx.db));
  } else if (cmd === 'slither') {
    console.log(JSON.stringify(await runSlither(cfg.slitherPath, readFileSync(args[0] ?? '', 'utf8')), null, 1));
  } else {
    console.log('commands: seed | index <from> <to> | create-admin <email> | audit-verify | slither <file.sol>');
  }
} catch (e) {
  console.error('error:', (e as Error).message);
  process.exitCode = 1;
} finally {
  ctx.db.close();
}
