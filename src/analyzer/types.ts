export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Confidence = 'high' | 'medium' | 'low';

export const SEVERITY_ORDER: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

export interface RuleMeta {
  id: string;
  title: string;
  severity: Severity;
  confidence: Confidence;
  category: 'vulnerability' | 'access-control' | 'privilege';
  explanation: string;
  falsePositive: string;
  /** Short reference tags (cited by name only; descriptions are original to ChainWatch). */
  taxonomy: string[];
  explainer: string;
}

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  confidence: Confidence;
  category: RuleMeta['category'];
  contract: string;
  fn: string;
  line: number;
  excerpt: string;
  /** Plain-language explanation (rule-level text plus a sentence about this instance). */
  explanation: string;
  falsePositive: string;
  taxonomy: string[];
  explainer: string;
  origin: 'analysis';
}

export type Capability =
  | 'owner_admin'
  | 'mint'
  | 'pause'
  | 'blacklist'
  | 'upgrade'
  | 'fee_limits'
  | 'liquidity'
  | 'selfdestruct'
  | 'delegatecall';

export interface MatrixRow {
  capability: Capability;
  label: string;
  present: boolean;
  /** 'anyone', 'restricted (onlyOwner)', 'unknown' ... */
  whoCanCall: string;
  evidence: string;
  location: string;
  basis: 'source' | 'bytecode' | 'chain-state' | 'not-observed';
}

export type AnalysisMode = 'source' | 'bytecode';

export interface Analysis {
  mode: AnalysisMode;
  rulesetVersion: string;
  toolVersions: Record<string, string>;
  coverage: string[];
  notCovered: string[];
  matrix: MatrixRow[];
  findings: Finding[];
  parseErrors: string[];
  contracts: string[];
  /** Selectors recognised in bytecode mode. */
  selectors?: { selector: string; signature: string | null }[];
}

export const CAPABILITY_LABELS: Record<Capability, string> = {
  owner_admin: 'Owner / admin control',
  mint: 'Minting new supply',
  pause: 'Pausing transfers',
  blacklist: 'Blocking addresses (blacklist)',
  upgrade: 'Upgradeability (implementation change)',
  fee_limits: 'Fees / limits adjustable',
  liquidity: 'Trading / liquidity-related controls',
  selfdestruct: 'Self-destruct',
  delegatecall: 'Delegatecall',
};
