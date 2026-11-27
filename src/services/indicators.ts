/**
 * Explainable risk-indicator engine (methodology cw-indicators/1.0.0). Pure function: same inputs, same output.
 * Output is "indicators observed", never an accusation. There is no "safe" outcome.
 */
import type { Analysis, Severity, MatrixRow } from '../analyzer/types.ts';
import { SEVERITY_ORDER } from '../analyzer/types.ts';
import type { HolderSet, OwnerState } from './chain.ts';
import type { VerificationStatus } from '../analyzer/compile.ts';

export const INDICATOR_VERSION = 'cw-indicators/1.0.0';

export type Origin = 'on-chain' | 'analysis' | 'third-party';
export type Verdict = 'many' | 'some' | 'few';

export interface IntelRef {
  id: number; rtype: string; title: string; summary: string; sourceName: string; sourceUrl: string | null; evidenceUrl: string | null;
  evidenceNote: string; confidence: 'high' | 'medium' | 'low'; status: 'active' | 'disputed' | 'retracted' | 'expired'; dataClass: string; asOf: string;
}

export interface IndicatorInput {
  kind: 'eoa' | 'contract';
  isToken: boolean;
  verification: VerificationStatus | 'none';
  holders: HolderSet | null;
  owner: OwnerState | null;
  analysis: Analysis | null;
  implAnalysis?: Analysis | null;
  proxy: { isProxy: boolean; upgrades: { block: number; implementation: string }[]; admin: string | null } | null;
  intel: IntelRef[];
  headBlock: number;
}

export interface Evidence { label: string; value: string; origin: Origin }
export interface Indicator {
  id: string;
  title: string;
  level: Severity;
  plain: string;
  evidence: Evidence[];
  origin: Origin;
  explainer: string;
  falsePositive: string;
  /** false for disputed/retracted third-party items shown for transparency but not counted in the verdict */
  counted: boolean;
}

/** Neutral display labels: a record type names the kind of third-party claim, never a ChainWatch verdict. */
export const RTYPE_LABEL: Record<string, string> = {
  'reported-scam-contract': 'Contract reported by a source as abusive',
  'phishing-domain': 'Look-alike / phishing domain report',
  'reported-malicious-address': 'Address reported by a source',
  'known-exploit': 'Reported exploit',
  'vulnerability-pattern': 'Vulnerability pattern',
};

export const THRESHOLDS = { top1High: 50, top1Medium: 30, top5Medium: 80, recentUpgradeBlocks: 7200 };
const lv = (a: Severity, b: Severity): Severity => (SEVERITY_ORDER[a] >= SEVERITY_ORDER[b] ? a : b);

function row(m: Analysis | null | undefined, cap: MatrixRow['capability']): MatrixRow | null {
  const r = m?.matrix.find((x) => x.capability === cap);
  return r && r.present ? r : null;
}

export function computeIndicators(i: IndicatorInput): { indicators: Indicator[]; verdict: Verdict; counts: Record<Severity, number> } {
  const out: Indicator[] = [];
  const ownerActive = !!i.owner?.hasOwnerFn && !i.owner.renounced;
  const sourceNote = i.verification === 'verified_full' || i.verification === 'verified_partial' ? '' : ' (source not confirmed to match the deployed code)';

  if (i.kind === 'contract') {
    if (['none', 'mismatch', 'compile_failed', 'unsupported_compiler', 'not_attempted'].includes(i.verification)) {
      out.push({
        id: 'CW-IND-UNVERIFIED', title: 'Source code is not verified', level: 'medium', origin: 'on-chain', explainer: 'unverified-source', counted: true,
        plain: i.verification === 'none'
          ? 'No source code is known for this contract, so only its compiled code could be examined. Fewer things can be checked.'
          : 'Source was submitted but could not be reproduced against the deployed code, so it is not treated as confirmed.',
        evidence: [{ label: 'verification status', value: i.verification, origin: 'analysis' }],
        falsePositive: 'Many legitimate contracts are unverified, especially older or private ones. It limits what we can see; it does not show intent.',
      });
    } else if (i.verification === 'verified_partial') {
      out.push({
        id: 'CW-IND-UNVERIFIED', title: 'Source matches only after metadata is ignored (partial match)', level: 'info', origin: 'analysis', explainer: 'unverified-source', counted: true,
        plain: 'The submitted source reproduces the deployed code except for the trailing compiler metadata. Behaviour is the same; the exact file set may differ.',
        evidence: [{ label: 'verification status', value: 'verified_partial', origin: 'analysis' }], falsePositive: 'Partial matches are common and usually harmless.',
      });
    }
  }

  if (i.isToken && i.holders && i.holders.holders.length > 0) {
    const top1 = i.holders.holders[0].share;
    const top5 = i.holders.holders.slice(0, 5).reduce((s, h) => s + h.share, 0);
    let level: Severity | null = null;
    if (top1 >= THRESHOLDS.top1High) level = 'high';
    else if (top1 >= THRESHOLDS.top1Medium || top5 >= THRESHOLDS.top5Medium) level = 'medium';
    if (level) {
      out.push({
        id: 'CW-IND-CONCENTRATION', title: 'Token supply is concentrated in a few addresses', level, origin: 'analysis', explainer: 'concentration', counted: true,
        plain: `The largest holder has ${top1.toFixed(1)}% of the supply that ChainWatch could reconstruct and the top five have ${top5.toFixed(1)}%. A few holders selling can move the price sharply.${i.holders.complete ? '' : ' Our index may not cover the full history, so shares may be off.'}`,
        evidence: [
          { label: 'largest holder', value: `${i.holders.holders[0].address} (${top1.toFixed(2)}%)`, origin: 'analysis' },
          { label: 'top 5 combined', value: `${top5.toFixed(2)}%`, origin: 'analysis' },
          { label: 'basis', value: i.holders.basis, origin: 'analysis' },
        ],
        falsePositive: 'Treasuries, exchanges, vesting contracts, liquidity pools and burn addresses are legitimate large holders. ChainWatch does not label them, so a concentrated holder may be benign.',
      });
    }
  }

  const a = i.analysis;
  const mint = row(a, 'mint') ?? row(i.implAnalysis, 'mint');
  if (mint) {
    const open = mint.whoCanCall === 'anyone';
    const renounced = !open && i.owner?.renounced;
    const level: Severity = open ? 'critical' : renounced ? 'info' : mint.basis === 'bytecode' ? 'medium' : 'high';
    out.push({
      id: 'CW-IND-MINT', title: open ? 'New tokens can be minted by anyone' : renounced ? 'Mint function exists; owner is renounced' : 'A privileged account can mint new tokens', level, origin: 'analysis', explainer: 'minting', counted: true,
      plain: open
        ? 'The code lets any caller create new tokens. Supply is not fixed.'
        : renounced
          ? 'The code contains a mint function restricted to the owner, and the owner address is now the zero address, so the owner path cannot be used. Other roles could still exist.'
          : `The code contains a mint function (${mint.whoCanCall}). Supply is not fixed and holders rely on whoever controls it.${sourceNote}`,
      evidence: [{ label: 'mint capability', value: `${mint.evidence} at ${mint.location}`, origin: 'analysis' }, ...(i.owner?.hasOwnerFn ? [{ label: 'owner()', value: i.owner.owner ?? '-', origin: 'on-chain' as Origin }] : [])],
      falsePositive: 'Controlled minting is normal for stablecoins, reward and governance tokens. The concern is who holds the role and whether there are limits.',
    });
  }

  const dangerous: { cap: string; r: MatrixRow }[] = [];
  for (const cap of ['blacklist', 'fee_limits', 'liquidity', 'pause', 'selfdestruct'] as const) {
    const r = row(a, cap) ?? row(i.implAnalysis, cap);
    if (r) dangerous.push({ cap, r });
  }
  const openAdmin = a?.findings.filter((f) => f.ruleId === 'CW-ACC-ADMIN-OPEN' || f.ruleId === 'CW-VUL-SELFDESTRUCT-OPEN') ?? [];
  const uncappedFee = a?.findings.some((f) => f.ruleId === 'CW-PRIV-FEE-UNCAPPED') ?? false;
  if (dangerous.length > 0 && !(i.owner?.renounced && openAdmin.length === 0)) {
    let level: Severity = dangerous.length >= 3 || uncappedFee ? 'high' : 'medium';
    if (openAdmin.length > 0) level = 'critical';
    out.push({
      id: 'CW-IND-ADMIN', title: openAdmin.length > 0 ? 'Administrative controls reachable without an access check' : 'Administrative controls can change how the token behaves', level, origin: 'analysis', explainer: 'admin-permissions', counted: true,
      plain: `The code includes ${dangerous.map((d) => d.r.label.toLowerCase()).join(', ')}. Whoever holds these powers can change who can trade or what it costs${uncappedFee ? ', and at least one fee setter has no upper limit' : ''}.${ownerActive ? '' : ' The owner could not be confirmed as active.'}${sourceNote}`,
      evidence: dangerous.map((d) => ({ label: d.r.label, value: `${d.r.whoCanCall}; ${d.r.evidence}`, origin: 'analysis' as Origin })),
      falsePositive: 'These controls are common in compliance-oriented or newly launched tokens. They show capability, not misuse. A privileged account may be a multisig or a timelock.',
    });
  }

  const up = row(a, 'upgrade') ?? row(i.implAnalysis, 'upgrade');
  if (i.proxy?.isProxy || up) {
    const open = a?.findings.some((f) => f.ruleId === 'CW-ACC-UPGRADE-OPEN') ?? false;
    out.push({
      id: 'CW-IND-UPGRADEABLE', title: open ? 'Contract logic can be replaced by anyone' : 'Contract logic can be replaced (upgradeable)', level: open ? 'critical' : 'medium', origin: 'analysis', explainer: 'upgradeability', counted: true,
      plain: open ? 'The upgrade function has no access check.' : 'This contract forwards calls to an implementation that an admin can change, so its behaviour can differ in future from what is visible today.',
      evidence: [...(i.proxy?.isProxy ? [{ label: 'proxy', value: 'implementation reference observed in chain state or code', origin: 'on-chain' as Origin }] : []), ...(i.proxy?.admin ? [{ label: 'proxy admin (EIP-1967 slot)', value: i.proxy.admin, origin: 'on-chain' as Origin }] : []), ...(up ? [{ label: 'upgrade capability', value: `${up.whoCanCall}; ${up.evidence}`, origin: 'analysis' as Origin }] : [])],
      falsePositive: 'Upgradeable contracts are widely used and can be well governed (timelock, multisig).',
    });
  }
  if (i.proxy && i.proxy.upgrades.length > 0) {
    const last = i.proxy.upgrades[i.proxy.upgrades.length - 1];
    const recent = i.headBlock - last.block <= THRESHOLDS.recentUpgradeBlocks;
    const changed = i.proxy.upgrades.length >= 2;
    if (changed || recent) {
      out.push({
        id: 'CW-IND-IMPL-CHANGED', title: recent ? 'Implementation was changed recently' : 'Implementation has been changed since deployment', level: recent && changed ? 'high' : 'medium', origin: 'on-chain', explainer: 'implementation-change', counted: true,
        plain: `The proxy emitted ${i.proxy.upgrades.length} upgrade event(s); the latest at block ${last.block} (${i.headBlock - last.block} blocks before the analysed block). Code that was reviewed earlier may no longer be the code in use.`,
        evidence: i.proxy.upgrades.map((u) => ({ label: `Upgraded at block ${u.block}`, value: u.implementation, origin: 'on-chain' as Origin })),
        falsePositive: 'Routine upgrades (bug fixes, features) look the same as harmful ones. Compare implementations before and after.',
      });
    }
  }

  const vulns = (a?.findings ?? []).filter((f) => f.category === 'vulnerability' && f.confidence !== 'low');
  if (vulns.length > 0) {
    const worst = vulns.reduce<Severity>((s, f) => lv(s, f.severity), 'info');
    out.push({
      id: 'CW-IND-PATTERNS', title: 'Code patterns commonly associated with vulnerabilities', level: worst, origin: 'analysis', explainer: 'vulnerable-patterns', counted: true,
      plain: `${vulns.length} pattern(s) matched (${[...new Set(vulns.map((v) => v.ruleId))].join(', ')}). These are static-analysis matches, not proof that anything can be exploited.${sourceNote}`,
      evidence: vulns.slice(0, 6).map((v) => ({ label: `${v.ruleId} (${v.severity}, ${v.confidence} confidence)`, value: `${v.contract}.${v.fn} line ${v.line}`, origin: 'analysis' as Origin })),
      falsePositive: 'Pattern matching has false positives; each finding lists its own note.',
    });
  }

  if (i.owner?.renounced) {
    out.push({
      id: 'CW-IND-OWNER-RENOUNCED', title: 'Owner address is the zero address', level: 'info', origin: 'on-chain', explainer: 'ownership', counted: true,
      plain: 'owner() returns the zero address, so functions restricted to a single owner cannot be called by an owner. This is a fact about one role only; it does not rule out other roles, proxies or open functions.',
      evidence: [{ label: 'owner()', value: '0x0000…0000', origin: 'on-chain' }], falsePositive: 'Not an assurance of safety.',
    });
  }

  for (const r of i.intel) {
    const counted = r.status === 'active';
    const level: Severity = !counted ? 'info' : r.confidence === 'high' ? 'high' : r.confidence === 'medium' ? 'medium' : 'low';
    out.push({
      id: `CW-IND-INTEL-${r.id}`, title: counted ? `A third-party report is linked to this address (${RTYPE_LABEL[r.rtype] ?? 'report'})` : `A third-party report exists but is ${r.status}`, level, origin: 'third-party', explainer: 'threat-intel', counted,
      plain: `${r.sourceName} states: ${r.summary} ChainWatch has not independently verified this. ${counted ? '' : `Status is ${r.status}, so it is shown for transparency and not counted.`}`,
      evidence: [
        { label: 'source', value: `${r.sourceName}${r.sourceUrl ? ' - ' + r.sourceUrl : ''}`, origin: 'third-party' },
        { label: 'evidence', value: r.evidenceUrl ?? r.evidenceNote, origin: 'third-party' },
        { label: 'confidence / as of', value: `${r.confidence} / ${r.asOf}${r.dataClass === 'sample-synthetic' ? ' / SYNTHETIC SAMPLE' : ''}`, origin: 'third-party' },
      ],
      falsePositive: 'A report is a claim by its source. Records can be wrong, outdated or disputed; use the dispute path on the record.',
    });
  }

  out.sort((x, y) => SEVERITY_ORDER[y.level] - SEVERITY_ORDER[x.level] || x.id.localeCompare(y.id));
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const x of out) if (x.counted) counts[x.level]++;
  return { indicators: out, verdict: verdictOf(counts), counts };
}

export function verdictOf(c: Record<Severity, number>): Verdict {
  if (c.critical >= 1 || c.high >= 3) return 'many';
  if (c.high >= 1 || c.medium >= 2) return 'some';
  return 'few';
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  many: 'Many risk indicators observed',
  some: 'Some risk indicators observed',
  few: 'Few risk indicators observed',
};
