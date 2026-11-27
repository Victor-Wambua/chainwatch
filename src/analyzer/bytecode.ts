/**
 * Bytecode / ABI-selector analysis for contracts whose source is not available.
 * Reports what the deployed code contains (selectors, opcodes). Selector presence shows a function
 * exists in the dispatcher; it does NOT show who may call it or that it is reachable.
 */
import { RULES, RULESET_VERSION } from './rules.ts';
import type { Analysis, Capability, Finding, MatrixRow } from './types.ts';
import { CAPABILITY_LABELS } from './types.ts';
import { hexToBytes, selectorOf } from '../util.ts';
import { matrixFromRows } from './source.ts';

export const BYTECODE_ANALYZER_VERSION = 'cw-bytecode-analyzer/1.0.0';

const SIGNATURES: { sig: string; cap?: Capability }[] = [
  { sig: 'mint(address,uint256)', cap: 'mint' }, { sig: 'mint(uint256)', cap: 'mint' }, { sig: 'mint(address)', cap: 'mint' },
  { sig: 'pause()', cap: 'pause' }, { sig: 'unpause()', cap: 'pause' }, { sig: 'setPaused(bool)', cap: 'pause' },
  { sig: 'blacklist(address)', cap: 'blacklist' }, { sig: 'addToBlacklist(address)', cap: 'blacklist' },
  { sig: 'blacklistAddress(address)', cap: 'blacklist' }, { sig: 'setBlacklist(address,bool)', cap: 'blacklist' },
  { sig: 'addBot(address)', cap: 'blacklist' }, { sig: 'isBlacklisted(address)', cap: 'blacklist' },
  { sig: 'upgradeTo(address)', cap: 'upgrade' }, { sig: 'upgradeToAndCall(address,bytes)', cap: 'upgrade' },
  { sig: 'setImplementation(address)', cap: 'upgrade' }, { sig: 'implementation()' }, { sig: 'changeAdmin(address)', cap: 'upgrade' },
  { sig: 'transferOwnership(address)', cap: 'owner_admin' }, { sig: 'renounceOwnership()', cap: 'owner_admin' },
  { sig: 'owner()', cap: 'owner_admin' }, { sig: 'setOwner(address)', cap: 'owner_admin' },
  { sig: 'setFee(uint256)', cap: 'fee_limits' }, { sig: 'setTax(uint256)', cap: 'fee_limits' }, { sig: 'setSellFee(uint256)', cap: 'fee_limits' },
  { sig: 'setBuyFee(uint256)', cap: 'fee_limits' }, { sig: 'setTaxFee(uint256)', cap: 'fee_limits' },
  { sig: 'enableTrading()', cap: 'liquidity' }, { sig: 'openTrading()', cap: 'liquidity' }, { sig: 'setMaxTxAmount(uint256)', cap: 'liquidity' },
  { sig: 'setMaxWalletSize(uint256)', cap: 'liquidity' }, { sig: 'removeLiquidity(address,uint256)', cap: 'liquidity' },
  { sig: 'initialize()' }, { sig: 'initialize(address)' },
  { sig: 'transfer(address,uint256)' }, { sig: 'transferFrom(address,address,uint256)' }, { sig: 'approve(address,uint256)' },
  { sig: 'balanceOf(address)' }, { sig: 'totalSupply()' }, { sig: 'decimals()' }, { sig: 'name()' }, { sig: 'symbol()' }, { sig: 'allowance(address,address)' },
  { sig: 'ownerOf(uint256)' }, { sig: 'safeTransferFrom(address,address,uint256)' }, { sig: 'setApprovalForAll(address,bool)' },
];
const DICT = new Map<string, { sig: string; cap?: Capability }>(SIGNATURES.map((s) => [selectorOf(s.sig), s]));

export const EIP1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
export const EIP1967_ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
export const EIP1967_BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
export const UPGRADED_EVENT_TOPIC = '0xbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b';

export interface OpcodeScan {
  selectors: string[];
  hasSelfdestruct: boolean;
  hasDelegatecall: boolean;
  hasCreate: boolean;
  pushedWords: string[];
  length: number;
}

export function scanBytecode(codeHex: string): OpcodeScan {
  const code = hexToBytes(codeHex);
  const selectors = new Set<string>();
  const words: string[] = [];
  let sd = false, dc = false, cr = false;
  // The trailing CBOR metadata is data, not code; skip it so data bytes are not read as opcodes.
  let end = code.length;
  if (end > 2) {
    const metaLen = (code[end - 2] << 8) | code[end - 1];
    if (metaLen > 0 && metaLen + 2 <= end && code[end - 2 - metaLen] >= 0xa0 && code[end - 2 - metaLen] <= 0xbf) end -= metaLen + 2;
  }
  for (let i = 0; i < end; ) {
    const op = code[i];
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f;
      if (n === 4) selectors.add('0x' + Buffer.from(code.slice(i + 1, i + 5)).toString('hex'));
      if (n === 32) words.push('0x' + Buffer.from(code.slice(i + 1, i + 33)).toString('hex'));
      i += 1 + n;
      continue;
    }
    if (op === 0xff) sd = true;
    if (op === 0xf4) dc = true;
    if (op === 0xf0 || op === 0xf5) cr = true;
    i++;
  }
  return { selectors: [...selectors].sort(), hasSelfdestruct: sd, hasDelegatecall: dc, hasCreate: cr, pushedWords: words, length: code.length };
}

/** EIP-1167 minimal proxy: returns the implementation address, else null. */
export function minimalProxyTarget(codeHex: string): string | null {
  const h = codeHex.toLowerCase().replace(/^0x/, '');
  const m = /^363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/.exec(h);
  return m ? '0x' + m[1] : null;
}

export function analyzeBytecode(codeHex: string): Analysis {
  const scan = scanBytecode(codeHex);
  const found = scan.selectors.map((s) => ({ selector: s, signature: DICT.get(s)?.sig ?? null }));
  const rows: MatrixRow[] = [];
  const findings: Finding[] = [];
  const byCap = new Map<Capability, string[]>();
  for (const f of found) {
    const cap = DICT.get(f.selector)?.cap;
    if (cap && f.signature) byCap.set(cap, [...(byCap.get(cap) ?? []), f.signature]);
  }
  for (const [cap, sigs] of byCap) {
    rows.push({ capability: cap, label: CAPABILITY_LABELS[cap], present: true, whoCanCall: 'unknown (bytecode only)', evidence: `selector(s) in dispatcher: ${sigs.join(', ')}`, location: 'runtime bytecode', basis: 'bytecode' });
  }
  const proxySlot = scan.pushedWords.includes(EIP1967_IMPL_SLOT) || scan.pushedWords.includes(EIP1967_BEACON_SLOT);
  const minimal = minimalProxyTarget(codeHex);
  if (proxySlot || minimal) {
    rows.push({ capability: 'upgrade', label: CAPABILITY_LABELS.upgrade, present: true, whoCanCall: 'unknown (bytecode only)', evidence: minimal ? `EIP-1167 minimal proxy to ${minimal} (fixed target)` : 'code references the EIP-1967 implementation/beacon slot', location: 'runtime bytecode', basis: 'bytecode' });
  }
  if (scan.hasSelfdestruct) rows.push({ capability: 'selfdestruct', label: CAPABILITY_LABELS.selfdestruct, present: true, whoCanCall: 'unknown (bytecode only)', evidence: 'SELFDESTRUCT opcode present in code', location: 'runtime bytecode', basis: 'bytecode' });
  if (scan.hasDelegatecall) rows.push({ capability: 'delegatecall', label: CAPABILITY_LABELS.delegatecall, present: true, whoCanCall: 'unknown (bytecode only)', evidence: 'DELEGATECALL opcode present in code', location: 'runtime bytecode', basis: 'bytecode' });

  const pushFinding = (ruleId: string, detail: string): void => {
    const meta = RULES[ruleId];
    findings.push({
      ruleId, title: meta.title, severity: meta.severity, confidence: 'low', category: meta.category, contract: '(bytecode)', fn: '-', line: 0,
      excerpt: detail, explanation: `${meta.explanation} Bytecode-only observation: ${detail}. Who can call it cannot be determined without source.`,
      falsePositive: `${meta.falsePositive} A selector can exist without being callable by anyone but a role holder.`, taxonomy: meta.taxonomy, explainer: meta.explainer, origin: 'analysis',
    });
  };
  const map: [Capability, string][] = [['mint', 'CW-PRIV-MINT'], ['pause', 'CW-PRIV-PAUSE'], ['blacklist', 'CW-PRIV-BLACKLIST'], ['upgrade', 'CW-PRIV-UPGRADE'], ['liquidity', 'CW-PRIV-LIQUIDITY']];
  for (const [cap, rule] of map) {
    const sigs = byCap.get(cap);
    if (sigs?.length) pushFinding(rule, `selector for ${sigs.join(', ')} present`);
    else if (cap === 'upgrade' && (proxySlot || minimal)) pushFinding(rule, minimal ? 'EIP-1167 minimal proxy' : 'EIP-1967 slot referenced');
  }
  if (scan.hasSelfdestruct) pushFinding('CW-PRIV-SELFDESTRUCT', 'SELFDESTRUCT opcode present');

  return {
    mode: 'bytecode', rulesetVersion: RULESET_VERSION, toolVersions: { analyzer: BYTECODE_ANALYZER_VERSION },
    coverage: ['Deployed runtime bytecode: PUSH4 selectors matched against a built-in signature list, SELFDESTRUCT/DELEGATECALL/CREATE opcodes, EIP-1167 and EIP-1967 proxy shapes.'],
    notCovered: [
      'Source not available: access control, vulnerable code patterns and business logic are NOT analysed.',
      'Selectors not in the built-in list are shown as unknown; function names cannot be recovered from bytecode.',
      'A selector in the dispatcher does not prove the function is reachable or who may call it.',
    ],
    matrix: matrixFromRows(rows), findings, parseErrors: [], contracts: [], selectors: found,
  };
}
