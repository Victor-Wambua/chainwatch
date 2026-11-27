/** Contract report: verification status, analysis, proxy state, indicators. Pinned to a block for reproducibility. */
import type { Ctx } from '../ctx.ts';
import { analyzeSource, SOURCE_ANALYZER_VERSION } from '../analyzer/source.ts';
import { analyzeBytecode, BYTECODE_ANALYZER_VERSION, EIP1967_IMPL_SLOT, EIP1967_ADMIN_SLOT, UPGRADED_EVENT_TOPIC, minimalProxyTarget } from '../analyzer/bytecode.ts';
import { verifySource, BUNDLED_SOLC, type VerificationStatus } from '../analyzer/compile.ts';
import { RULESET_VERSION } from '../analyzer/rules.ts';
import type { Analysis } from '../analyzer/types.ts';
import { addressSummary, holders as getHolders, readOwner, type HolderSet, type OwnerState, type TokenInfo } from './chain.ts';
import { computeIndicators, INDICATOR_VERSION, type IndicatorInput, type Indicator, type Verdict, type IntelRef } from './indicators.ts';
import { intelForSubject } from './intel.ts';
import { sha256, canonical, normAddr, hexToBytes, keccakHex, ZERO_ADDRESS } from '../util.ts';
import type { Severity } from '../analyzer/types.ts';

export interface SourceRow { id: number; origin: string; fileName: string; source: string; sha: string; verification: VerificationStatus; detail: string; solc: string | null; contract: string | null; createdAt: string }

export function latestSource(c: Ctx, addr: string): SourceRow | null {
  const r = c.db.get('SELECT * FROM sources WHERE address=? ORDER BY id DESC LIMIT 1', normAddr(addr));
  return r ? { id: r.id, origin: r.origin, fileName: r.file_name, source: r.source, sha: r.source_sha256, verification: r.verification_status, detail: r.verification_detail, solc: r.solc_version, contract: r.contract_name, createdAt: r.created_at } : null;
}

export async function submitSource(c: Ctx, addr: string, source: string, opts: { userId: number | null; origin: string; fileName?: string; runs?: number; optimize?: boolean; evmVersion?: string | null; requestedCompiler?: string }): Promise<SourceRow> {
  if (Buffer.byteLength(source) > c.cfg.maxSourceBytes) throw new Error(`source too large (max ${c.cfg.maxSourceBytes} bytes)`);
  const code = await c.rpc.getCode(normAddr(addr));
  if (code === '0x') throw new Error('address has no contract code');
  const v = await verifySource(source, code, { fileName: opts.fileName, runs: opts.runs, optimize: opts.optimize, evmVersion: opts.evmVersion, requestedCompiler: opts.requestedCompiler });
  const sha = sha256(source);
  c.db.run(
    'INSERT INTO sources(address,submitted_by,origin,file_name,source,source_sha256,settings,verification_status,verification_detail,solc_version,contract_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    normAddr(addr), opts.userId, opts.origin, opts.fileName ?? 'Contract.sol', source, sha, JSON.stringify({ runs: opts.runs ?? 200, optimize: opts.optimize ?? false, evmVersion: opts.evmVersion ?? null }), v.status, v.detail, v.solcVersion, v.contract, new Date().toISOString(),
  );
  return latestSource(c, addr)!;
}

export interface ProxyState { isProxy: boolean; kind: 'eip1967' | 'eip1167' | 'none'; implementation: string | null; admin: string | null; upgrades: { block: number; implementation: string }[] }

async function proxyState(c: Ctx, addr: string, code: string, head: number): Promise<ProxyState> {
  const minimal = minimalProxyTarget(code);
  if (minimal) return { isProxy: true, kind: 'eip1167', implementation: minimal, admin: null, upgrades: [] };
  const implSlot = await c.rpc.getStorageAt(addr, EIP1967_IMPL_SLOT, head);
  const impl = /^0x0*$/.test(implSlot) ? null : '0x' + implSlot.slice(-40);
  const adminSlot = await c.rpc.getStorageAt(addr, EIP1967_ADMIN_SLOT, head);
  const admin = /^0x0*$/.test(adminSlot) ? null : '0x' + adminSlot.slice(-40);
  const ups = c.db.all<{ block: number; topic1: string }>('SELECT block, topic1 FROM chain_events WHERE address=? AND topic0=? AND block<=? ORDER BY block, log_index', addr, UPGRADED_EVENT_TOPIC, head);
  return { isProxy: !!impl, kind: impl ? 'eip1967' : 'none', implementation: impl, admin, upgrades: ups.map((u) => ({ block: u.block, implementation: '0x' + (u.topic1 ?? '').slice(-40) })) };
}

export interface ContractReport {
  address: string;
  chainId: number;
  blockHeight: number;
  isContract: boolean;
  codeHash: string | null;
  codeSize: number;
  token: TokenInfo | null;
  verification: { status: VerificationStatus | 'none'; detail: string; origin: string | null; solc: string | null; contract: string | null; sourceSha: string | null };
  analysis: Analysis | null;
  bytecodeAnalysis: Analysis | null;
  implementation: { address: string; analysis: Analysis; hasSource: boolean } | null;
  proxy: ProxyState;
  owner: OwnerState | null;
  holders: HolderSet | null;
  intel: IntelRef[];
  indicators: Indicator[];
  verdict: Verdict;
  counts: Record<Severity, number>;
  stamp: ReproStamp;
}

export interface ReproStamp { chainId: number; blockHeight: number; toolVersions: Record<string, string>; rulesetVersion: string; indicatorVersion: string; inputsHash: string }

export async function buildContractReport(c: Ctx, addr: string, blockOpt?: number): Promise<ContractReport> {
  const a = normAddr(addr);
  const head = blockOpt ?? (await c.rpc.blockNumber());
  const sum = await addressSummary(c, a, head);
  const code = sum.kind === 'contract' ? await c.rpc.getCode(a, head) : '0x';
  const isContract = sum.kind === 'contract';
  const src = isContract ? latestSource(c, a) : null;
  const bytecodeAnalysis = isContract ? analyzeBytecode(code) : null;
  let analysis: Analysis | null = bytecodeAnalysis;
  if (src) analysis = analyzeSource(src.source, { fileName: src.fileName });
  const proxy: ProxyState = isContract ? await proxyState(c, a, code, head) : { isProxy: false, kind: 'none', implementation: null, admin: null, upgrades: [] };
  let implementation: ContractReport['implementation'] = null;
  if (proxy.implementation) {
    const ic = await c.rpc.getCode(proxy.implementation, head);
    if (ic !== '0x') {
      const isrc = latestSource(c, proxy.implementation);
      implementation = { address: proxy.implementation, analysis: isrc ? analyzeSource(isrc.source) : analyzeBytecode(ic), hasSource: !!isrc };
    }
  }
  const owner = isContract ? await readOwner(c, a, head) : null;
  const holders = sum.isToken ? getHolders(c, a, head) : null;
  const intel = intelForSubject(c, a);
  const verification = src
    ? { status: src.verification as VerificationStatus, detail: src.detail, origin: src.origin, solc: src.solc, contract: src.contract, sourceSha: src.sha }
    : { status: 'none' as const, detail: isContract ? 'No source code is known for this contract. Analysis is limited to deployed bytecode.' : 'Not a contract.', origin: null, solc: null, contract: null, sourceSha: null };

  const input: IndicatorInput = { kind: isContract ? 'contract' : 'eoa', isToken: sum.isToken, verification: verification.status, holders, owner, analysis, implAnalysis: implementation?.analysis ?? null, proxy: isContract ? { isProxy: proxy.isProxy, upgrades: proxy.upgrades, admin: proxy.admin } : null, intel, headBlock: head };
  const ind = isContract || intel.length > 0 ? computeIndicators(input) : { indicators: [], verdict: 'few' as Verdict, counts: { critical: 0, high: 0, medium: 0, low: 0, info: 0 } };

  const toolVersions: Record<string, string> = { source_analyzer: SOURCE_ANALYZER_VERSION, bytecode_analyzer: BYTECODE_ANALYZER_VERSION, solc: BUNDLED_SOLC };
  const inputsHash = sha256(canonical({
    chainId: c.cfg.chainId, address: a, block: head, codeHash: sum.codeHash, sourceSha: verification.sourceSha, verification: verification.status, owner, proxy,
    holders: holders ? { top: holders.holders, n: holders.holderCount } : null, intel: intel.map((r) => ({ id: r.id, status: r.status, confidence: r.confidence, asOf: r.asOf })),
    ruleset: RULESET_VERSION, ind: INDICATOR_VERSION, toolVersions, implementation: implementation?.address ?? null,
  }));
  return {
    address: a, chainId: c.cfg.chainId, blockHeight: head, isContract, codeHash: sum.codeHash, codeSize: sum.codeSize, token: sum.token, verification, analysis, bytecodeAnalysis,
    implementation, proxy, owner, holders, intel, indicators: ind.indicators, verdict: ind.verdict, counts: ind.counts,
    stamp: { chainId: c.cfg.chainId, blockHeight: head, toolVersions, rulesetVersion: RULESET_VERSION, indicatorVersion: INDICATOR_VERSION, inputsHash },
  };
}

export const _unused = { hexToBytes, keccakHex, ZERO_ADDRESS };
