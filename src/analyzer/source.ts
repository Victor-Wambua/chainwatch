/**
 * ChainWatch source analyzer. Pattern analysis over a Solidity AST produced by @solidity-parser/parser (MIT).
 * Original rule logic; no third-party analyzer code is used or shipped.
 */
import parser from '@solidity-parser/parser';
import { RULES, RULESET_VERSION } from './rules.ts';
import type { Analysis, Capability, Finding, MatrixRow } from './types.ts';
import { CAPABILITY_LABELS } from './types.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const parserVersion = '0.20.2';
export const SOURCE_ANALYZER_VERSION = `cw-source-analyzer/1.0.0 (solidity-parser ${parserVersion})`;

function walk(n: N, cb: (n: N, parent: N | null) => boolean | void, parent: N | null = null): void {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) {
    for (const c of n) walk(c, cb, parent);
    return;
  }
  if (typeof n.type === 'string') {
    if (cb(n, parent) === false) return;
  }
  for (const k of Object.keys(n)) {
    if (k === 'loc' || k === 'range') continue;
    const v = n[k];
    if (v && typeof v === 'object') walk(v, cb, typeof n.type === 'string' ? n : parent);
  }
}

interface FnInfo {
  contract: string;
  contractKind: string;
  name: string;
  kind: 'function' | 'constructor' | 'fallback' | 'receive' | 'modifier';
  visibility: string;
  mutability: string | null;
  modifiers: string[];
  params: string[];
  body: N;
  node: N;
  line: number;
}

const ACCESS_MOD_RE = /(^only|auth|restricted|^admin|owner|^requires?role|^role|governance|^guard$|^isOwner)/i;
const NOT_ACCESS_MOD_RE = /(nonreentrant|reentran|whennotpaused|whenpaused|initializer|onlyinitializing|lock$)/i;
const GUARD_CALL_RE = /^(_checkOwner|_checkRole|_onlyOwner|_requireOwner|_authorizeUpgrade|_checkAdmin|checkOwner|_auth|hasRole|isOwner|_onlyRole)$/;
const REENTRANCY_MOD_RE = /(reentran|^lock$|^mutex$|^noReentrancy$)/i;

export function lineOf(n: N): number {
  return n?.loc?.start?.line ?? 0;
}

function excerptAround(lines: string[], line: number, before = 1, after = 1): string {
  const start = Math.max(1, line - before);
  const end = Math.min(lines.length, line + after);
  const out: string[] = [];
  for (let i = start; i <= end; i++) out.push(`${String(i).padStart(4, ' ')}${i === line ? ' >' : '  '} ${lines[i - 1] ?? ''}`);
  return out.join('\n').slice(0, 600);
}

export function legacyPragma(value: string): boolean {
  if (value.includes('||')) return false;
  for (const tok of value.trim().split(/\s+/)) {
    let m = /^[\^~=]?0\.(\d+)(?:\.\d+)?$/.exec(tok);
    if (m && Number(m[1]) < 8) return true;
    m = /^<0\.(\d+)(?:\.(\d+))?$/.exec(tok);
    if (m && (Number(m[1]) < 8 || (Number(m[1]) === 8 && Number(m[2] ?? 0) === 0))) return true;
    m = /^<=0\.(\d+)/.exec(tok);
    if (m && Number(m[1]) < 8) return true;
  }
  return false;
}

const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<=', '>>=']);
const isAssign = (x: N): boolean => (x.type === 'Assignment' || x.type === 'BinaryOperation') && ASSIGN_OPS.has(x.operator);

function unwrapCallee(c: N): N {
  let cur = c;
  while (cur && cur.type === 'NameValueExpression') cur = cur.expression;
  return cur;
}

/** Returns the low-level member name (call/delegatecall/send/staticcall) of a call expression, if any. */
function lowLevelMember(call: N): string | null {
  if (!call || call.type !== 'FunctionCall') return null;
  const callee = unwrapCallee(call.expression);
  if (callee?.type === 'MemberAccess' && ['call', 'delegatecall', 'staticcall', 'send'].includes(callee.memberName)) return callee.memberName;
  // legacy .call.value(x)(...)
  if (callee?.type === 'FunctionCall') {
    const inner = unwrapCallee(callee.expression);
    if (inner?.type === 'MemberAccess' && inner.memberName === 'value' && inner.expression?.type === 'MemberAccess' && inner.expression.memberName === 'call') return 'call';
  }
  return null;
}

function rootIdent(n: N): string | null {
  let cur = n;
  while (cur) {
    if (cur.type === 'Identifier') return cur.name;
    if (cur.type === 'IndexAccess' || cur.type === 'IndexRangeAccess') cur = cur.base;
    else if (cur.type === 'MemberAccess') cur = cur.expression;
    else if (cur.type === 'TupleExpression') cur = cur.components?.[0];
    else return null;
  }
  return null;
}

function isMsgSender(n: N): boolean {
  if (!n) return false;
  if (n.type === 'MemberAccess' && n.memberName === 'sender' && n.expression?.type === 'Identifier' && n.expression.name === 'msg') return true;
  if (n.type === 'FunctionCall' && n.expression?.type === 'Identifier' && (n.expression.name === '_msgSender' || n.expression.name === 'msgSender')) return true;
  return false;
}

function containsMsgSender(n: N): boolean {
  let found = false;
  walk(n, (x) => {
    if (isMsgSender(x)) found = true;
    return !found;
  });
  return found;
}

function bodyRestriction(fn: FnInfo): string | null {
  // inline require/if/assert on msg.sender, or a call to a known guard helper
  let by: string | null = null;
  walk(fn.body, (x) => {
    if (by) return false;
    if (x.type === 'FunctionCall' && x.expression?.type === 'Identifier') {
      const nm: string = x.expression.name;
      if ((nm === 'require' || nm === 'assert') && x.arguments?.[0] && containsMsgSender(x.arguments[0])) by = 'require on msg.sender';
      else if (GUARD_CALL_RE.test(nm)) by = `${nm}()`;
    }
    if (x.type === 'IfStatement' && containsMsgSender(x.condition)) by = 'if-check on msg.sender';
    return undefined;
  });
  return by;
}

export interface SourceAnalysisOptions {
  fileName?: string;
}

export function analyzeSource(source: string, _opts: SourceAnalysisOptions = {}): Analysis {
  const lines = source.split(/\r?\n/);
  const parseErrors: string[] = [];
  let ast: N;
  try {
    ast = parser.parse(source, { loc: true, range: true, tolerant: true });
    if (ast.errors?.length) for (const e of ast.errors) parseErrors.push(`line ${e.line}: ${String(e.message).slice(0, 160)}`);
  } catch (e) {
    return {
      mode: 'source', rulesetVersion: RULESET_VERSION,
      toolVersions: { analyzer: SOURCE_ANALYZER_VERSION },
      coverage: [], notCovered: ['Source could not be parsed; no source analysis was possible.'],
      matrix: matrixFromRows([]), findings: [],
      parseErrors: [`parse failure: ${String((e as Error).message).slice(0, 200)}`], contracts: [],
    };
  }

  const pragmas: string[] = [];
  const usesSafeMath = new Set<string>();
  for (const c of ast.children) if (c.type === 'PragmaDirective' && c.name === 'solidity') pragmas.push(c.value);
  const legacy = pragmas.some(legacyPragma);

  const findings: Finding[] = [];
  const rows: MatrixRow[] = [];
  const contractNames: string[] = [];
  const seen = new Set<string>();

  const add = (ruleId: string, fn: FnInfo, node: N, detail: string): void => {
    const meta = RULES[ruleId];
    const line = lineOf(node) || fn.line;
    const key = `${ruleId}|${fn.contract}|${fn.name}|${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({
      ruleId, title: meta.title, severity: meta.severity, confidence: meta.confidence, category: meta.category,
      contract: fn.contract, fn: fn.name, line, excerpt: excerptAround(lines, line),
      explanation: `${meta.explanation} In this contract: ${detail}`, falsePositive: meta.falsePositive,
      taxonomy: meta.taxonomy, explainer: meta.explainer, origin: 'analysis',
    });
  };

  for (const c of ast.children) {
    if (c.type !== 'ContractDefinition') continue;
    contractNames.push(c.name);
    const subs: N[] = c.subNodes ?? [];
    const stateVars = new Set<string>();
    const modAccess = new Map<string, boolean>();
    const bases: string[] = (c.baseContracts ?? []).map((b: N) => b.baseName?.namePath ?? '');
    for (const s of subs) {
      if (s.type === 'StateVariableDeclaration') for (const v of s.variables) stateVars.add(v.name);
      if (s.type === 'UsingForDeclaration' && /safemath/i.test(s.libraryName ?? '')) usesSafeMath.add(c.name);
      if (s.type === 'ModifierDefinition') {
        let access = false;
        walk(s.body, (x) => {
          if (x.type === 'FunctionCall' && x.expression?.type === 'Identifier') {
            const nm = x.expression.name;
            if ((nm === 'require' || nm === 'assert') && x.arguments?.[0] && containsMsgSender(x.arguments[0])) access = true;
            if (GUARD_CALL_RE.test(nm)) access = true;
          }
          if (x.type === 'IfStatement' && containsMsgSender(x.condition)) access = true;
        });
        modAccess.set(s.name, access);
      }
    }
    const fns: FnInfo[] = [];
    for (const s of subs) {
      if (s.type !== 'FunctionDefinition') continue;
      const kind: FnInfo['kind'] = s.isConstructor ? 'constructor' : s.isFallback ? 'fallback' : s.isReceiveEther ? 'receive' : 'function';
      fns.push({
        contract: c.name, contractKind: c.kind, name: s.name ?? kind, kind,
        visibility: s.visibility ?? 'public', mutability: s.stateMutability ?? null,
        modifiers: (s.modifiers ?? []).map((m: N) => m.name), params: (s.parameters ?? []).map((p: N) => p.name).filter(Boolean),
        body: s.body, node: s, line: lineOf(s),
      });
    }

    const capHit = new Map<Capability, { who: string; evidence: string; location: string; basis: MatrixRow['basis'] }>();
    const setCap = (cap: Capability, who: string, evidence: string, location: string, basis: MatrixRow['basis'] = 'source'): void => {
      const cur = capHit.get(cap);
      // prefer the weakest access (anyone) as the reported "who"
      if (!cur || (who === 'anyone' && cur.who !== 'anyone')) capHit.set(cap, { who, evidence, location, basis });
    };

    // inheritance hints (imports are not resolved: coverage note)
    for (const b of bases) {
      if (/^(Ownable|Ownable2Step|AccessControl|AccessControlEnumerable)$/.test(b)) setCap('owner_admin', 'role holder (inherited)', `inherits ${b}`, `contract ${c.name}`);
      if (/^Pausable$/.test(b)) setCap('pause', 'see inherited Pausable (source not provided)', `inherits ${b}`, `contract ${c.name}`);
      if (/^(UUPSUpgradeable|Initializable|TransparentUpgradeableProxy|ERC1967Proxy|BeaconProxy)$/.test(b)) setCap('upgrade', 'see inherited base (source not provided)', `inherits ${b}`, `contract ${c.name}`);
    }

    for (const fn of fns) {
      if (!fn.body) continue;
      const isPublic = fn.visibility === 'public' || fn.visibility === 'external' || fn.kind === 'fallback' || fn.kind === 'receive';
      const modAcc = fn.modifiers.find((m) => (modAccess.get(m) ?? false) || (ACCESS_MOD_RE.test(m) && !NOT_ACCESS_MOD_RE.test(m)));
      const inline = bodyRestriction(fn);
      const restrictedBy = modAcc ? `modifier ${modAcc}` : inline;
      const restricted = restrictedBy !== null;
      const who = restricted ? `restricted (${restrictedBy})` : 'anyone';
      const loc = `${fn.contract}.${fn.name} (line ${fn.line})`;
      const nm = fn.name;
      const reentrancyGuarded = fn.modifiers.some((m) => REENTRANCY_MOD_RE.test(m));

      // ---------- capabilities ----------
      const caps: Capability[] = [];
      let touchesSupply = false;
      let assignsOwner = false;
      let hasSelfDestruct = false;
      let hasDelegate = false;
      walk(fn.body, (x) => {
        if (isAssign(x) && ['+=', '='].includes(x.operator) && /^_?totalSupply$/i.test(rootIdent(x.left) ?? '') && x.operator === '+=') touchesSupply = true;
        if (isAssign(x) && x.operator === '=' && x.left?.type === 'Identifier' && /^(owner|_owner|admin|_admin|governance|governor|operator)$/i.test(x.left.name)) assignsOwner = true;
        if (x.type === 'FunctionCall' && x.expression?.type === 'Identifier' && /^(selfdestruct|suicide)$/.test(x.expression.name)) hasSelfDestruct = true;
        if (x.type === 'MemberAccess' && x.memberName === 'delegatecall') hasDelegate = true;
      });
      const isInit = /^(initialize|initialise|init|__init)\w*$/i.test(nm);
      if (fn.kind === 'function' && (/^_?mint/i.test(nm) || touchesSupply)) caps.push('mint');
      if (fn.kind === 'function' && /^(pause|unpause|setPaused|_pause|_unpause)$/i.test(nm)) caps.push('pause');
      if (fn.kind === 'function' && /(blacklist|blocklist|denylist|addbot|setbot|delbot|banaddress|^ban$|^unban$|setisblacklisted)/i.test(nm)) caps.push('blacklist');
      if (fn.kind === 'function' && (/^upgradeTo(AndCall)?$|^setImplementation$|^changeImplementation$|^_authorizeUpgrade$|^setLogic$/i.test(nm))) caps.push('upgrade');
      if (fn.kind === 'function' && /^set\w*(fee|tax)\w*$/i.test(nm)) caps.push('fee_limits');
      if (fn.kind === 'function' && /(enableTrading|openTrading|startTrading|settrading|removeLiquidity|setPair|lockLiquidity|setMaxTx|setMaxWallet|setMaxTransaction|setLimits|excludeFrom)/i.test(nm)) caps.push('liquidity');
      if (fn.kind === 'function' && /^(transferOwnership|renounceOwnership|setOwner|changeOwner|setAdmin|changeAdmin)$/i.test(nm)) caps.push('owner_admin');
      if (assignsOwner && fn.kind === 'function' && !isInit && !caps.includes('owner_admin')) caps.push('owner_admin');
      if (hasSelfDestruct) caps.push('selfdestruct');
      if (hasDelegate) caps.push('delegatecall');

      if (isPublic) for (const cap of caps) setCap(cap, who, `function ${nm}`, loc);

      // ---------- capability findings ----------
      if (isPublic && fn.kind === 'function') {
        if (caps.includes('mint')) {
          if (!restricted) add('CW-ACC-MINT-OPEN', fn, fn.node, `${nm}() increases supply and has no access check.`);
          else add('CW-PRIV-MINT', fn, fn.node, `${nm}() mints and is ${who}.`);
        }
        if (caps.includes('owner_admin') && !restricted && !isInit && assignsOwner) add('CW-ACC-OWNER-OPEN', fn, fn.node, `${nm}() assigns the owner/admin variable and has no access check.`);
        if (caps.includes('upgrade')) {
          if (!restricted) add('CW-ACC-UPGRADE-OPEN', fn, fn.node, `${nm}() changes the implementation and has no access check.`);
          else add('CW-PRIV-UPGRADE', fn, fn.node, `${nm}() changes the implementation and is ${who}.`);
        }
        for (const cap of ['pause', 'blacklist', 'fee_limits', 'liquidity'] as Capability[]) {
          if (!caps.includes(cap)) continue;
          if (!restricted) add('CW-ACC-ADMIN-OPEN', fn, fn.node, `${nm}() (${CAPABILITY_LABELS[cap].toLowerCase()}) has no access check.`);
          else if (cap === 'pause') add('CW-PRIV-PAUSE', fn, fn.node, `${nm}() is ${who}.`);
          else if (cap === 'blacklist') add('CW-PRIV-BLACKLIST', fn, fn.node, `${nm}() is ${who}.`);
          else if (cap === 'liquidity') add('CW-PRIV-LIQUIDITY', fn, fn.node, `${nm}() is ${who}.`);
          else if (cap === 'fee_limits') {
            // uncapped if no comparison on a parameter inside the body
            let capped = false;
            walk(fn.body, (x) => {
              if (x.type === 'BinaryOperation' && ['<', '<=', '>', '>='].includes(x.operator)) {
                const ids: string[] = [];
                walk(x, (y) => { if (y.type === 'Identifier') ids.push(y.name); });
                if (ids.some((i) => fn.params.includes(i))) capped = true;
              }
            });
            if (!capped && fn.params.length > 0) add('CW-PRIV-FEE-UNCAPPED', fn, fn.node, `${nm}() stores a new value with no upper bound check.`);
          }
        }
      }
      if (hasSelfDestruct && isPublic) {
        if (!restricted) add('CW-VUL-SELFDESTRUCT-OPEN', fn, fn.node, `${nm}() reaches selfdestruct with no access check.`);
        else add('CW-PRIV-SELFDESTRUCT', fn, fn.node, `${nm}() reaches selfdestruct and is ${who}.`);
      }

      // ---------- vulnerability rules ----------
      // initialize
      if (isInit && isPublic && fn.kind === 'function' && !restricted) {
        const guardedMod = fn.modifiers.some((m) => /initializer|reinitializer/i.test(m));
        let guardedBody = false;
        walk(fn.body, (x) => {
          if (x.type === 'FunctionCall' && x.expression?.type === 'Identifier' && ['require', 'assert'].includes(x.expression.name)) {
            walk(x.arguments, (y) => { if (y.type === 'Identifier' && /^_?(initialized|initializing|isInitialized|init)$/i.test(y.name)) guardedBody = true; });
          }
          if (x.type === 'IfStatement') walk(x.condition, (y) => { if (y.type === 'Identifier' && /^_?(initialized|initializing|isInitialized|init)$/i.test(y.name)) guardedBody = true; });
        });
        if (!guardedMod && !guardedBody) add('CW-VUL-INIT-OPEN', fn, fn.node, `${nm}() is ${who} and has no initialised-once guard.`);
      }

      // statement-ordered analyses
      const calls: { node: N; start: number; end: number }[] = [];
      const writes: { node: N; start: number }[] = [];
      walk(fn.body, (x) => {
        if (x.type === 'FunctionCall') {
          const mem = lowLevelMember(x);
          if (mem === 'call' && x.range) calls.push({ node: x, start: x.range[0], end: x.range[1] });
        }
        if (isAssign(x) && x.range) {
          const r = rootIdent(x.left);
          if (r && stateVars.has(r)) writes.push({ node: x, start: x.range[0] });
        }
        if (x.type === 'UnaryOperation' && ['++', '--', 'delete'].includes(x.operator) && x.range) {
          const r = rootIdent(x.subExpression);
          if (r && stateVars.has(r)) writes.push({ node: x, start: x.range[0] });
        }
      });
      if (fn.kind !== 'constructor' && !reentrancyGuarded && fn.mutability !== 'view' && fn.mutability !== 'pure' && calls.length > 0) {
        const firstCall = calls.reduce((a, b) => (a.start <= b.start ? a : b));
        const later = writes.find((w) => w.start > firstCall.end);
        if (later) add('CW-VUL-REENT', fn, firstCall.node, `${nm}() makes a value call at line ${lineOf(firstCall.node)} and writes state at line ${lineOf(later.node)} afterwards.`);
      }

      // unchecked low-level call
      walk(fn.body, (x) => {
        if (x.type === 'ExpressionStatement' && x.expression?.type === 'FunctionCall') {
          const mem = lowLevelMember(x.expression);
          if (mem) add('CW-VUL-UNCHECKED-CALL', fn, x, `a ${mem} result is discarded in ${nm}().`);
        }
        if (x.type === 'VariableDeclarationStatement' && x.initialValue?.type === 'FunctionCall') {
          const mem = lowLevelMember(x.initialValue);
          if (mem && mem !== 'staticcall') {
            const first = (x.variables ?? [])[0];
            const flag: string | undefined = first?.name;
            if (!flag) add('CW-VUL-UNCHECKED-CALL', fn, x, `a ${mem} success flag is not captured in ${nm}().`);
            else {
              let used = false;
              const after = x.range?.[1] ?? 0;
              walk(fn.body, (y) => { if (y.type === 'Identifier' && y.name === flag && (y.range?.[0] ?? 0) > after) used = true; });
              if (!used) add('CW-VUL-UNCHECKED-CALL', fn, x, `the success flag '${flag}' of a ${mem} is never read in ${nm}().`);
            }
          }
        }
      });

      // tx.origin used for authorisation
      const originIn = (n: N): boolean => {
        let f = false;
        walk(n, (y) => { if (y.type === 'MemberAccess' && y.memberName === 'origin' && y.expression?.type === 'Identifier' && y.expression.name === 'tx') f = true; });
        return f;
      };
      walk(fn.body, (x) => {
        if (x.type === 'FunctionCall' && x.expression?.type === 'Identifier' && ['require', 'assert'].includes(x.expression.name) && originIn(x.arguments?.[0])) {
          add('CW-VUL-TXORIGIN', fn, x, `${nm}() compares tx.origin in a require/assert.`);
        }
        if (x.type === 'IfStatement' && originIn(x.condition)) add('CW-VUL-TXORIGIN', fn, x, `${nm}() branches on tx.origin.`);
      });

      // delegatecall to caller-supplied address
      if (isPublic && !restricted) {
        walk(fn.body, (x) => {
          if (x.type === 'MemberAccess' && x.memberName === 'delegatecall') {
            let target = x.expression;
            if (target?.type === 'FunctionCall' && target.expression?.type === 'ElementaryTypeName' && target.arguments?.[0]) target = target.arguments[0];
            if (target?.type === 'Identifier' && fn.params.includes(target.name)) {
              add('CW-VUL-DELEGATECALL-USER', fn, x, `${nm}() delegatecalls to the parameter '${target.name}', which the caller controls.`);
            }
          }
        });
      }

      // legacy arithmetic
      if (legacy && c.kind !== 'library' && !/safemath/i.test(c.name) && !usesSafeMath.has(c.name) && fn.kind !== 'constructor') {
        let hit: N = null;
        walk(fn.body, (x) => {
          if (hit) return false;
          if (x.type === 'BinaryOperation' && ['+', '-', '*'].includes(x.operator) && !(x.left?.type === 'NumberLiteral' && x.right?.type === 'NumberLiteral')) hit = x;
          if (isAssign(x) && ['+=', '-=', '*='].includes(x.operator)) hit = x;
          return undefined;
        });
        if (hit) add('CW-VUL-OVERFLOW-LEGACY', fn, hit, `pragma restricts the compiler below 0.8 and ${nm}() does arithmetic without a checked-math library.`);
      }
    }

    // proxy-like fallback delegatecall to storage target is reported in the matrix by hasDelegate above
    for (const [cap, v] of capHit) rows.push({ capability: cap, label: CAPABILITY_LABELS[cap], present: true, whoCanCall: v.who, evidence: v.evidence, location: `${c.name}: ${v.location}`, basis: v.basis });
  }

  const matrix = matrixFromRows(rows);
  findings.sort((a, b) => a.line - b.line || a.ruleId.localeCompare(b.ruleId));
  return {
    mode: 'source', rulesetVersion: RULESET_VERSION, toolVersions: { analyzer: SOURCE_ANALYZER_VERSION },
    coverage: [
      'Single-file Solidity source parsed to an AST; function-level pattern rules (see METHODOLOGY).',
      'Access-control detection: modifiers that compare msg.sender, inline require/if on msg.sender, common guard helpers.',
      'Capability detection by function name and body (mint, pause, blocklist, upgrade, fee/limit, liquidity, selfdestruct, delegatecall).',
    ],
    notCovered: [
      'Imported files and library code are not resolved; inherited behaviour is reported only from base-contract names.',
      'No data-flow, symbolic execution, or cross-contract analysis; economic and oracle risks are not assessed.',
      'Source is only as trustworthy as its link to the deployed bytecode (see verification status).',
    ],
    matrix, findings, parseErrors, contracts: contractNames,
  };
}

export function matrixFromRows(rows: MatrixRow[]): MatrixRow[] {
  const order = Object.keys(CAPABILITY_LABELS) as Capability[];
  const byCap = new Map<Capability, MatrixRow>();
  for (const r of rows) {
    const cur = byCap.get(r.capability);
    if (!cur || (r.whoCanCall === 'anyone' && cur.whoCanCall !== 'anyone')) byCap.set(r.capability, r);
  }
  return order.map((cap) => byCap.get(cap) ?? {
    capability: cap, label: CAPABILITY_LABELS[cap], present: false, whoCanCall: '-', evidence: 'not observed in analysed code', location: '-', basis: 'not-observed' as const,
  });
}
