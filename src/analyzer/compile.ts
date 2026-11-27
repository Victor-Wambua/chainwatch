/** Source compilation (bundled solc-js, MIT wrapper; compiler is GPL-3.0 - see docs/LICENCES.md) and bytecode verification. */
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { hexToBytes, bytesToHex, sha256 } from '../util.ts';

const require = createRequire(import.meta.url);
export const BUNDLED_SOLC: string = require('solc/package.json').version;

export interface CompiledContract { name: string; runtimeHex: string; creationHex: string; immutables: { start: number; length: number }[] }
export interface CompileResult { ok: boolean; solcVersion: string; contracts: CompiledContract[]; errors: string[] }

const memo = new Map<string, CompileResult>();

/** Compilation is deterministic, so results are memoised per (source, settings) within a process. */
export async function compileSource(source: string, opts: { fileName?: string; runs?: number; optimize?: boolean; evmVersion?: string | null; timeoutMs?: number } = {}): Promise<CompileResult> {
  const key = sha256(JSON.stringify([source, opts.fileName ?? 'Contract.sol', opts.runs ?? 200, opts.optimize ?? false, opts.evmVersion ?? null]));
  const hit = memo.get(key);
  if (hit) return hit;
  const res = await compileUncached(source, opts);
  if (res.ok || res.errors[0] !== 'compilation timed out') { memo.set(key, res); if (memo.size > 64) memo.delete(memo.keys().next().value as string); }
  return res;
}

function compileUncached(source: string, opts: { fileName?: string; runs?: number; optimize?: boolean; evmVersion?: string | null; timeoutMs?: number } = {}): Promise<CompileResult> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./compile-worker.ts', import.meta.url), {
      workerData: { source, fileName: opts.fileName ?? 'Contract.sol', runs: opts.runs ?? 200, optimize: opts.optimize ?? false, evmVersion: opts.evmVersion ?? null },
      resourceLimits: { maxOldGenerationSizeMb: 768 },
    });
    const timer = setTimeout(() => { void w.terminate(); resolve({ ok: false, solcVersion: BUNDLED_SOLC, contracts: [], errors: ['compilation timed out'] }); }, opts.timeoutMs ?? 30000);
    w.once('message', (m: { error?: string; version?: string; out?: { errors?: { severity: string; formattedMessage: string }[]; contracts?: Record<string, Record<string, { evm: { deployedBytecode: { object: string; immutableReferences?: Record<string, { start: number; length: number }[]> }; bytecode: { object: string } } }>> } }) => {
      clearTimeout(timer);
      void w.terminate();
      if (m.error || !m.out) return resolve({ ok: false, solcVersion: BUNDLED_SOLC, contracts: [], errors: [m.error ?? 'compiler failure'] });
      const errors = (m.out.errors ?? []).filter((e) => e.severity === 'error').map((e) => e.formattedMessage.split('\n')[0].slice(0, 300));
      const contracts: CompiledContract[] = [];
      for (const file of Object.values(m.out.contracts ?? {})) {
        for (const [name, c] of Object.entries(file)) {
          const rt = c.evm.deployedBytecode.object;
          if (!rt) continue;
          contracts.push({ name, runtimeHex: '0x' + rt, creationHex: '0x' + c.evm.bytecode.object, immutables: Object.values(c.evm.deployedBytecode.immutableReferences ?? {}).flat() });
        }
      }
      resolve({ ok: errors.length === 0, solcVersion: m.version ?? BUNDLED_SOLC, contracts, errors });
    });
    w.once('error', (e: Error) => { clearTimeout(timer); resolve({ ok: false, solcVersion: BUNDLED_SOLC, contracts: [], errors: [String(e.message)] }); });
  });
}

export function stripMetadata(code: Uint8Array): Uint8Array {
  if (code.length < 3) return code;
  const len = (code[code.length - 2] << 8) | code[code.length - 1];
  if (len > 0 && len + 2 <= code.length && code[code.length - 2 - len] >= 0xa0 && code[code.length - 2 - len] <= 0xbf) return code.slice(0, code.length - 2 - len);
  return code;
}

export type VerificationStatus = 'verified_full' | 'verified_partial' | 'mismatch' | 'compile_failed' | 'not_attempted' | 'unsupported_compiler';
export interface VerificationResult {
  status: VerificationStatus;
  contract: string | null;
  solcVersion: string;
  detail: string;
}

/** Recompile and compare runtime bytecode. full = identical incl. metadata hash; partial = identical after metadata stripping and immutable masking. */
export function compareBytecode(compiled: CompiledContract[], onchainHex: string): { status: 'verified_full' | 'verified_partial' | 'mismatch'; contract: string | null } {
  const chain = hexToBytes(onchainHex);
  let partial: string | null = null;
  for (const c of compiled) {
    const mine = hexToBytes(c.runtimeHex);
    if (mine.length === chain.length) {
      const a = Uint8Array.from(mine);
      const b = Uint8Array.from(chain);
      for (const r of c.immutables) for (let i = r.start; i < r.start + r.length && i < a.length; i++) { a[i] = 0; b[i] = 0; }
      if (bytesToHex(a) === bytesToHex(b)) return { status: 'verified_full', contract: c.name };
    }
    const a2 = Uint8Array.from(stripMetadata(mine));
    const b2 = Uint8Array.from(stripMetadata(chain));
    if (a2.length === b2.length) {
      for (const r of c.immutables) for (let i = r.start; i < r.start + r.length && i < a2.length; i++) { a2[i] = 0; b2[i] = 0; }
      if (bytesToHex(a2) === bytesToHex(b2)) partial = partial ?? c.name;
    }
  }
  return partial ? { status: 'verified_partial', contract: partial } : { status: 'mismatch', contract: null };
}

export async function verifySource(source: string, onchainHex: string, opts: { fileName?: string; runs?: number; optimize?: boolean; evmVersion?: string | null; requestedCompiler?: string } = {}): Promise<VerificationResult> {
  if (opts.requestedCompiler && opts.requestedCompiler.replace(/^v/, '').split('+')[0] !== BUNDLED_SOLC) {
    return { status: 'unsupported_compiler', contract: null, solcVersion: BUNDLED_SOLC, detail: `Requested compiler ${opts.requestedCompiler} is not available; only bundled solc ${BUNDLED_SOLC} can be reproduced. Source is user-submitted and not confirmed against deployed bytecode.` };
  }
  const res = await compileSource(source, opts);
  if (!res.ok) return { status: 'compile_failed', contract: null, solcVersion: res.solcVersion, detail: `Compilation with solc ${res.solcVersion} failed: ${res.errors[0] ?? 'unknown error'}. Source is user-submitted and not confirmed against deployed bytecode.` };
  const cmp = compareBytecode(res.contracts, onchainHex);
  if (cmp.status === 'mismatch') return { status: 'mismatch', contract: null, solcVersion: res.solcVersion, detail: 'Compiled bytecode does not match the deployed bytecode with these settings (compiler version, optimiser runs, EVM version and source must all be identical). Source is not confirmed.' };
  return {
    status: cmp.status, contract: cmp.contract, solcVersion: res.solcVersion,
    detail: cmp.status === 'verified_full'
      ? `Recompiled with solc ${res.solcVersion}; runtime bytecode identical, including the metadata hash.`
      : `Recompiled with solc ${res.solcVersion}; runtime bytecode identical after removing the metadata hash (partial match).`,
  };
}
