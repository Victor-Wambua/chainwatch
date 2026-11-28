import { esc, fmtUnits, shortAddr, checksum } from '../util.ts';
import { addr, copyBtn, csrfField, eth, legend, lvTag, originTag, originClass, statusPill, RTYPE_LABEL, verifyMark, when, SYN } from './layout.ts';
import type { ContractReport } from '../services/contract.ts';
import type { AddressSummary, TxRow, TransferRow, Counterparty, HolderSet } from '../services/chain.ts';
import type { Indicator } from '../services/indicators.ts';
import { VERDICT_TEXT } from '../services/indicators.ts';
import type { IntelRow } from '../services/intel.ts';
import { RTYPES, STATUSES, CONFIDENCES } from '../services/intel.ts';
import type { TraceResult } from '../services/trace.ts';
import type { Finding, Severity } from '../analyzer/types.ts';
import { SEVERITY_ORDER } from '../analyzer/types.ts';
import type { Inv, Item } from '../services/investigations.ts';
import { TOPICS, TOPIC_BY_ID } from './learn.ts';
import type { ApiKey } from '../services/auth.ts';

const SELECTOR_NAMES: Record<string, string> = {
  '0xa9059cbb': 'transfer', '0x095ea7b3': 'approve', '0x23b872dd': 'transferFrom', '0x40c10f19': 'mint', '0x3659cfe6': 'upgradeTo', '0xd0e30db0': 'deposit', '0x2e1a7d4d': 'withdraw',
};
export const methodName = (sel: string | null): string => (sel ? (SELECTOR_NAMES[sel] ?? sel) : 'transfer / call');

export const synBadge = (on: boolean): string => (on ? SYN : '');

export function home(a: { activity: { blocks: number; txs: number; transfers: number; first: number | null; last: number | null; busiest: { block: number; txs: number } | null; topContracts: { address: string; txs: number }[] }; syn: boolean; sample: { token: string; label: string }[]; csrf: string }): string {
  const samples = a.sample.length
    ? `<h2>Try a ${a.syn ? 'synthetic ' : ''}example</h2><ul class="tl-list">${a.sample.map((s) => `<li><a href="/quick/${esc(s.token)}">${esc(s.label)}</a> <span class="addr">${esc(shortAddr(s.token))}</span> ${a.syn ? SYN : ''}</li>`).join('')}</ul>`
    : '';
  return `<section class="hero"><h1>Look up a wallet, transaction or token contract</h1>
<p class="sub">Inspect public chain data, see risk indicators with their evidence, and save findings to a reproducible report. Read-only: no wallet connection, no keys, no trading.</p>
<form method="post" action="/search" class="formrow" aria-label="Search">${csrfField(a.csrf)}
 <div class="field" style="flex:1;min-width:260px"><label for="hq">Address (0x + 40 hex) or transaction hash (0x + 64 hex)</label><input id="hq" name="q" style="width:100%;font-family:var(--font-mono)" spellcheck="false" autocomplete="off" maxlength="300" data-keyguard></div>
 <button class="btn pri" type="submit">Look up</button></form>
<div class="hint" id="keywarn" role="alert" hidden></div>
<p class="hint">Never paste a private key or recovery phrase. A 64-character transaction hash looks like a key: only paste hashes you copied from a block explorer.</p></section>
<div class="grid g2"><div class="card"><h2>Network activity ${synBadge(a.syn)}</h2>
 <dl class="kv"><dt>Indexed blocks</dt><dd>${a.activity.first ?? '-'} to ${a.activity.last ?? '-'} (${a.activity.blocks} blocks)</dd><dt>Transactions</dt><dd>${a.activity.txs}</dd><dt>Token transfers</dt><dd>${a.activity.transfers}</dd>
 <dt>Busiest block</dt><dd>${a.activity.busiest ? `${a.activity.busiest.block} (${a.activity.busiest.txs} txs)` : '-'}</dd></dl>
 <p class="hint">Activity covers only blocks ChainWatch has indexed. Missing history is not evidence of no activity.</p>
 ${a.activity.topContracts.length ? `<h3>Most-called contracts</h3><ol>${a.activity.topContracts.map((t) => `<li>${addr(t.address)} &middot; ${t.txs} calls</li>`).join('')}</ol>` : ''}</div>
<div class="card"><h2>How to read ChainWatch</h2>${legend()}<p>Each result states its origin. <b>Indicators observed</b> are not accusations and never a statement that something is safe. See <a href="/learn">Learn</a>.</p>${samples}</div></div>`;
}

export function errorPage(title: string, message: string, extra = ''): string {
  return `<h1>${esc(title)}</h1><div class="note" role="alert">${esc(message)}</div>${extra}<p><a href="/">Back to search</a></p>`;
}

export function secretRejected(warning: string): string {
  return `<h1>Not accepted</h1><div class="secret-warn" role="alert">${esc(warning)}</div>
<p>ChainWatch is read-only. It never needs a private key or recovery phrase and does not connect to wallets. What you entered was discarded and not stored or logged.</p><p><a href="/">Back to search</a></p>`;
}

// ---------------- quick check ----------------
export function quickForm(csrf: string, err?: string, samples: { token: string; label: string }[] = []): string {
  return `<div class="qc"><h1>Quick check before you buy</h1>
<p class="sub">Paste a token contract address. We show risk indicators in plain language. This is not proof and not advice.</p>
<form method="post" action="/quick" novalidate>${csrfField(csrf)}
<div class="field"><label for="qa">Token contract address</label><input id="qa" class="big" name="q" placeholder="0x..." spellcheck="false" autocomplete="off" maxlength="300" data-keyguard ${err ? 'aria-invalid="true" aria-describedby="qe"' : ''}>${err ? `<div class="err" id="qe" role="alert">${esc(err)}</div>` : ''}</div>
<div class="hint" id="keywarn" role="alert" hidden></div>
<div class="row"><button class="btn" type="button" data-paste="qa">Paste</button><button class="btn pri bigbtn" type="submit" style="flex:1">Check before I buy</button></div></form>
${samples.length ? `<p class="hint">Synthetic examples: ${samples.map((x) => `<a class="chip" href="/quick/${esc(x.token)}">${esc(x.label.split(' ')[0])}</a>`).join(' ')}</p>` : ''}
<p class="hint">Network: one EVM network only. Tokens on other networks (for example Tron) are not covered.</p></div>`;
}

export function quickResult(r: ContractReport, wallet: boolean): string {
  if (wallet) {
    return `<div class="qc"><h1>That is a wallet, not a token</h1><div class="note">The address has no contract code. A wallet has no token risks to check here. ${r.intel.length ? 'Third-party reports exist for this address; see its page.' : 'No reports are linked to it in our data, which says nothing either way.'}</div><p><a class="btn" href="/address/${esc(r.address)}">View address page</a> <a class="btn" href="/quick">Check another</a></p></div>`;
  }
  const filled = r.verdict === 'many' ? 5 : r.verdict === 'some' ? 3 : 1;
  const meter = `<div class="meter" role="img" aria-label="${filled} of 5 segments filled">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= filled ? 'f' : ''}"></i>`).join('')}</div>`;
  const top = r.indicators.filter((i) => i.counted && i.level !== 'info').slice(0, 3);
  const name = r.token ? `${esc(r.token.name ?? 'Token')} (${esc(r.token.symbol ?? '?')})` : 'Contract';
  return `<div class="qc"><h1>${name}</h1><div class="row"><span class="addr" title="${esc(r.address)}">${esc(shortAddr(r.address))}</span> ${copyBtn(r.address, 'full address')}</div>
<div class="verdict v-${r.verdict}" role="status"><div class="hint">Result</div><div class="big">${esc(VERDICT_TEXT[r.verdict])}</div>${meter}
<div>${verifyMark(r.verification.status)}</div><p class="hint">This is a list of indicators, not proof of anything and not advice to buy or sell. ${r.verdict === 'few' ? 'Few indicators does not mean low risk: we can only see what is in our checks.' : ''}</p></div>
<h2>Why</h2>${top.length ? `<ol class="three" style="padding-left:18px">${top.map((i) => `<li>${lvTag(i.level)} <b>${esc(i.title)}</b><br>${esc(i.plain)} <a href="/learn/${esc(i.explainer)}">What does this mean?</a></li>`).join('')}</ol>` : '<p>No medium or higher indicators were observed by our checks.</p>'}
${r.verification.status === 'none' ? '<div class="note">Source is not published for this contract, so only its compiled code was checked.</div>' : ''}
<div class="disc"><b>What we cannot see:</b> off-chain promises, who controls the keys, liquidity locks outside the chain data we read, and most economic risks. Reports use a fixed method (${esc(r.stamp.indicatorVersion)}).</div>
<p class="row"><a class="btn pri" href="/report/${esc(r.address)}">Full report</a> <button class="btn" type="button" data-copy="${esc(`ChainWatch check of ${shortAddr(r.address)}: ${VERDICT_TEXT[r.verdict]}. Indicators, not advice.`)}">Copy summary</button> <a class="btn" href="/quick">Check another</a></p></div>`;
}

// ---------------- address / token ----------------
function tabs(base: string, current: string, list: [string, string][]): string {
  return `<nav class="tabs" aria-label="Sections">${list.map(([k, l]) => `<a href="${base}?tab=${k}"${k === current ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}

export function txTable(rows: TxRow[], self: string | null, syn: boolean): string {
  if (!rows.length) return '<div class="empty">No transactions in the indexed range. This does not mean there is no activity.</div>';
  return `<div class="tw"><table class="stack"><thead><tr><th>Tx</th><th>Block</th><th>Time</th><th>Method</th><th>From</th><th>To</th><th class="num">Value</th><th>Status</th></tr></thead><tbody>${rows.map((t) => `<tr><td data-l="Tx"><a href="/tx/${esc(t.hash)}" class="addr">${esc(shortAddr(t.hash))}</a>${synBadge(syn)}</td><td data-l="Block" class="num">${t.block}</td><td data-l="Time">${when(t.ts)}</td><td data-l="Method">${esc(t.contractCreated ? 'contract creation' : methodName(t.selector))}</td><td data-l="From">${t.from === self ? '<b>this</b>' : addr(t.from)}</td><td data-l="To">${t.to === null ? 'new contract' : t.to === self ? '<b>this</b>' : addr(t.to)}</td><td data-l="Value" class="num">${eth(t.value)}</td><td data-l="Status">${t.status ? 'ok' : 'failed'}</td></tr>`).join('')}</tbody></table></div>`;
}

export function transferTable(rows: TransferRow[], decimalsOf: (t: string) => number, symbolOf: (t: string) => string): string {
  if (!rows.length) return '<div class="empty">No token transfers in the indexed range.</div>';
  return `<div class="tw"><table class="stack"><thead><tr><th>Block</th><th>Token</th><th>From</th><th>To</th><th class="num">Amount</th><th>Standard</th></tr></thead><tbody>${rows.map((t) => `<tr><td data-l="Block" class="num">${t.block}</td><td data-l="Token">${addr(t.token)} ${esc(symbolOf(t.token))}</td><td data-l="From">${addr(t.from)}</td><td data-l="To">${addr(t.to)}</td><td data-l="Amount" class="num">${t.standard === 'erc721' ? 'token #' + esc(t.amount.length > 12 ? t.amount.slice(0, 12) + '…' : t.amount) : esc(fmtUnits(BigInt(t.amount), decimalsOf(t.token), 4))}</td><td data-l="Standard">${esc(t.standard.toUpperCase())}</td></tr>`).join('')}</tbody></table></div>`;
}

export function indicatorList(inds: Indicator[]): string {
  if (!inds.length) return '<p>No indicators observed by ChainWatch checks. That is not a statement that nothing is wrong.</p>';
  return inds.map((i) => `<article class="card ${originClass(i.origin)}" style="margin-bottom:8px"><div class="row">${lvTag(i.level)} <b>${esc(i.title)}</b> ${i.counted ? '' : '<span class="st st-disputed">not counted</span>'}</div>
<p>${esc(i.plain)}</p><details><summary>Evidence and limits</summary><ul>${i.evidence.map((e) => `<li><b>${esc(e.label)}:</b> <span class="addr">${esc(e.value)}</span> ${originTag(e.origin)}</li>`).join('')}</ul><div class="fp"><b>When this can be normal:</b> ${esc(i.falsePositive)}</div></details>
<a href="/learn/${esc(i.explainer)}">What does this mean?</a></article>`).join('');
}

export function labelsTab(intel: IntelRow[], syn: boolean): string {
  if (!intel.length) return '<div class="empty">No third-party reports are linked to this address in ChainWatch data. No label is not a signal either way.</div>';
  return `<div class="tw"><table class="stack"><thead><tr><th>Report</th><th>Type</th><th>Source</th><th>Confidence</th><th>Status</th><th>As of</th></tr></thead><tbody>${intel.map((r) => `<tr class="${r.status === 'retracted' ? 'retracted' : ''}"><td data-l="Report"><a href="/intel/${r.id}">${esc(r.title)}</a></td><td data-l="Type">${esc(RTYPE_LABEL[r.rtype] ?? r.rtype)}</td><td data-l="Source" class="o-report">${esc(r.sourceName)}${r.dataClass === 'sample-synthetic' ? SYN : ''}</td><td data-l="Confidence">${esc(r.confidence)}</td><td data-l="Status">${statusPill(r.status)}</td><td data-l="As of">${esc(r.asOf)}</td></tr>`).join('')}</tbody></table></div><p class="hint">Reports are claims by their sources, not findings by ChainWatch. Open a report to see evidence and to dispute it.${syn ? ' All records in this demo are synthetic samples.' : ''}</p>`;
}

export interface AddressPageData {
  sum: AddressSummary; tab: string; rep: ContractReport | null; txs: { rows: TxRow[]; total: number }; transfers: { rows: TransferRow[]; total: number }; cps: Counterparty[];
  intel: IntelRow[]; syn: boolean; decimalsOf: (t: string) => number; symbolOf: (t: string) => string; csrf: string; canInvestigate: boolean; invs: { id: number; title: string }[]; trace: TraceResult | null; traceForm: { dir: string; asset: string; depth: number }; view: string; traceInfo?: NodeInfo;
}

export function addressPage(d: AddressPageData): string {
  const s = d.sum;
  const base = `/address/${s.address}`;
  const t: [string, string][] = [['overview', 'Overview'], ['activity', 'Activity'], ['transfers', 'Transfers'], ['counterparties', 'Counterparties'], ['flow', 'Fund flow'], ['labels', 'Labels']];
  let body: string;
  if (d.tab === 'activity') body = `<p class="hint">${d.txs.total} transactions in the indexed range (blocks ${s.coverage.first ?? '-'} to ${s.coverage.last ?? '-'}).</p>${txTable(d.txs.rows, s.address, d.syn)}`;
  else if (d.tab === 'transfers') body = `<p class="hint">${d.transfers.total} token transfers (ERC-20 and ERC-721 Transfer events) in the indexed range.</p>${transferTable(d.transfers.rows, d.decimalsOf, d.symbolOf)}`;
  else if (d.tab === 'counterparties') body = d.cps.length ? `<div class="tw"><table class="stack"><thead><tr><th>Address</th><th class="num">Txs</th><th class="num">Sent to</th><th class="num">Received from</th></tr></thead><tbody>${d.cps.map((c) => `<tr><td data-l="Address">${addr(c.address)}</td><td data-l="Txs" class="num">${c.txs}</td><td data-l="Sent to" class="num">${eth(c.sentWei)}</td><td data-l="Received from" class="num">${eth(c.receivedWei)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No counterparties in the indexed range.</div>';
  else if (d.tab === 'labels') body = labelsTab(d.intel, d.syn);
  else if (d.tab === 'flow') body = flowSection(s.address, d.trace, d.traceForm, d.view, d.traceInfo);
  else {
    body = `<div class="grid g-main"><div class="card"><h2>Summary</h2><dl class="kv"><dt>Balance (native)</dt><dd>${eth(s.balanceWei)}</dd><dt>Transactions sent</dt><dd>${s.txCount}</dd><dt>Type</dt><dd>${s.kind === 'contract' ? 'Contract' : 'Wallet (externally owned)'}</dd>${s.kind === 'contract' ? `<dt>Code size</dt><dd>${s.codeSize} bytes</dd><dt>Code hash</dt><dd class="addr">${esc(s.codeHash ?? '')}</dd>` : ''}<dt>Block</dt><dd>${s.blockHeight}</dd></dl>
${s.kind === 'contract' ? `<p><a class="btn pri" href="/report/${esc(s.address)}">Contract risk report</a> ${s.isToken ? `<a class="btn" href="/token/${esc(s.address)}">Token page</a>` : ''}</p>` : ''}
<p class="hint">Recent activity covers indexed blocks only.</p></div>
<div class="card"><h2>Risk indicators</h2>${d.rep ? `<p><b>${esc(VERDICT_TEXT[d.rep.verdict])}</b></p>${indicatorList(d.rep.indicators.filter((i) => i.counted || true).slice(0, 6))}` : '<p>A wallet has no contract indicators. Third-party reports, if any, are under Labels.</p>'}</div></div>
${d.txs.rows.length ? `<h2>Recent activity</h2>${txTable(d.txs.rows.slice(0, 8), s.address, d.syn)}` : ''}`;
  }
  return `<h1>${s.kind === 'contract' ? (s.isToken && s.token ? esc(s.token.name ?? 'Token contract') : 'Contract') : 'Wallet address'} ${synBadge(d.syn)}</h1>
<div class="row"><span class="addr" id="fulladdr">${esc(s.address)}</span> ${copyBtn(s.address, 'address')}</div>
<div class="hint">EIP-55 checksum form: <span class="addr">${esc(checksum(s.address))}</span></div>
<div class="row" style="margin:6px 0">${s.kind === 'contract' && d.rep ? verifyMark(d.rep.verification.status) : ''} ${legend()}</div>
${tabs(base, d.tab, t)}${body}`;
}

export function tokenPage(d: { rep: ContractReport; holders: HolderSet; syn: boolean }): string {
  const r = d.rep;
  const tk = r.token!;
  const privileged = (r.analysis?.matrix ?? []).filter((m) => m.present && ['mint', 'pause', 'blacklist', 'upgrade', 'fee_limits', 'liquidity', 'owner_admin'].includes(m.capability));
  return `<h1>${esc(tk.name ?? 'Token')} (${esc(tk.symbol ?? '?')}) ${synBadge(d.syn)}</h1>
<div class="row"><span class="addr">${esc(r.address)}</span> ${copyBtn(r.address, 'address')} ${verifyMark(r.verification.status)}</div>
<div class="grid g-main" style="margin-top:12px"><div>
<div class="card o-chain"><h2>Token summary</h2><dl class="kv"><dt>Decimals</dt><dd>${tk.decimals}</dd><dt>Total supply</dt><dd>${esc(fmtUnits(BigInt(tk.totalSupply), tk.decimals, 4))} ${esc(tk.symbol ?? '')}</dd><dt>Holders (indexed)</dt><dd>${d.holders.holderCount}</dd><dt>Verification</dt><dd>${esc(r.verification.detail)}</dd></dl></div>
<div class="card o-derived" style="margin-top:12px"><h2>Holder concentration</h2>${d.holders.holders.length ? `<table><thead><tr><th>Holder</th><th class="num">Share</th><th>Distribution</th></tr></thead><tbody>${d.holders.holders.map((h) => `<tr><td>${addr(h.address)}</td><td class="num">${h.share.toFixed(2)}%</td><td style="width:40%"><div class="bar ${h.share >= 50 ? 'w' : ''}" role="img" aria-label="${h.share.toFixed(2)} percent"><i style="width:${Math.min(100, h.share)}%"></i></div></td></tr>`).join('')}</tbody></table>` : '<p>No holder data in the index.</p>'}
<p class="hint">${esc(d.holders.basis)} ${d.holders.complete ? '' : 'The index does not cover the token\'s creation, so shares may be incomplete. '}Large holders may be treasuries, exchanges or liquidity pools; ChainWatch does not label them.</p></div>
<div class="card" style="margin-top:12px"><h2>Privileged functions</h2>${privileged.length ? `<ul>${privileged.map((m) => `<li><b>${esc(m.label)}</b>: ${esc(m.whoCanCall)} <span class="hint">(${esc(m.basis)})</span></li>`).join('')}</ul>` : '<p>No privileged functions observed by our checks.</p>'}<a href="/report/${esc(r.address)}">Full contract report</a></div></div>
<div class="card"><h2>${esc(VERDICT_TEXT[r.verdict])}</h2>${indicatorList(r.indicators)}</div></div>`;
}

// ---------------- report ----------------
function findingCard(f: Finding, reviewed: boolean, csrf: string, addr0: string, canReview: boolean): string {
  const lines = f.excerpt.split('\n').map((l) => (l.includes(' > ') ? `<span class="hl">${esc(l)}</span>` : esc(l))).join('\n');
  return `<details class="find s-${f.severity}"><summary class="finding-h">${lvTag(f.severity)} <b>${esc(f.title)}</b> <span class="chip">${esc(f.confidence)} confidence</span> <span class="hint">${esc(f.ruleId)}</span> ${reviewed ? '<span class="chip">Reviewed</span>' : ''}</summary>
<div class="body"><p>${esc(f.explanation)}</p><div class="hint">${f.contract}.${esc(f.fn)}${f.line ? ` &middot; line ${f.line}` : ''} &middot; ${originTag('analysis')}</div>
<pre class="code" tabindex="0" aria-label="Code excerpt">${lines}</pre><div class="fp"><b>False-positive note:</b> ${esc(f.falsePositive)}</div>
<div class="hint">Taxonomy: ${esc(f.taxonomy.join(', '))} &middot; <a href="/learn/${esc(f.explainer)}">What does this mean?</a></div>
${canReview ? `<form method="post" action="/report/${esc(addr0)}/review" class="inline">${csrfField(csrf)}<input type="hidden" name="rule" value="${esc(f.ruleId)}"><button class="btn sm" type="submit">${reviewed ? 'Unmark reviewed' : 'Mark reviewed'}</button></form>` : ''}</div></details>`;
}

export function reportPage(d: { rep: ContractReport; sev: string; conf: string; syn: boolean; csrf: string; user: boolean; canSource: boolean; invs: { id: number; title: string }[]; reviewed: Set<string>; maxSource: number }): string {
  const r = d.rep;
  if (!r.isContract) return `<h1>Contract report</h1><div class="note">That address has no contract code, so there is nothing to analyse. <a href="/address/${esc(r.address)}">View the address</a>.</div>`;
  const a = r.analysis!;
  const unconfirmed = r.verification.status !== 'verified_full' && r.verification.status !== 'verified_partial';
  const mode = a.mode === 'bytecode'
    ? '<div class="note" role="note"><b>Partial coverage: bytecode only.</b> No source is available, so only selectors and opcodes in the deployed code were examined. Access control and vulnerable code patterns were NOT analysed.</div>'
    : unconfirmed
      ? '<div class="note" role="note"><b>Source not confirmed.</b> Source was supplied but is not confirmed to match the deployed code, so findings describe the supplied source, not necessarily what runs on-chain.</div>' : '';
  const findings = a.findings.filter((f) => (d.sev === 'all' || f.severity === d.sev) && (d.conf === 'all' || f.confidence === d.conf)).sort((x, y) => SEVERITY_ORDER[y.severity] - SEVERITY_ORDER[x.severity] || x.line - y.line);
  const q = (sev: string, conf: string): string => `/report/${esc(r.address)}?sev=${sev}&conf=${conf}`;
  const sevs: (Severity | 'all')[] = ['all', 'critical', 'high', 'medium', 'low', 'info'];
  const matrix = a.matrix.map((m) => `<tr><td data-l="Capability">${esc(m.label)}</td><td data-l="Status"><span class="yn ${m.present ? 'yn-y' : 'yn-n'}">${m.present ? 'Present' : 'Not observed'}</span></td><td data-l="Who can call">${esc(m.whoCanCall)}</td><td class="addr" data-l="Evidence">${esc(m.evidence)}</td><td data-l="Location">${esc(m.location)}</td></tr>`).join('');
  const proxy = r.proxy.isProxy
    ? `<div class="card o-chain" style="margin-top:12px"><h2>Proxy state</h2><dl class="kv"><dt>Kind</dt><dd>${esc(r.proxy.kind)}</dd><dt>Implementation</dt><dd>${r.proxy.implementation ? addr(r.proxy.implementation) : '-'}${r.implementation ? (r.implementation.hasSource ? '' : ' (bytecode only)') : ''}</dd><dt>Admin</dt><dd>${r.proxy.admin ? addr(r.proxy.admin) : '-'}</dd></dl>${r.proxy.upgrades.length ? `<h3>Upgrade history (from indexed events)</h3><ol>${r.proxy.upgrades.map((u) => `<li>block ${u.block}: ${addr(u.implementation)}</li>`).join('')}</ol>` : ''}</div>` : '';
  const impl = r.implementation ? `<details class="card" style="margin-top:12px"><summary><b>Current implementation analysis (${r.implementation.hasSource ? 'source' : 'bytecode only'})</b></summary><table class="matrix stack"><thead><tr><th>Capability</th><th>Status</th><th>Who</th><th>Evidence</th></tr></thead><tbody>${r.implementation.analysis.matrix.filter((m) => m.present).map((m) => `<tr><td>${esc(m.label)}</td><td>Present</td><td>${esc(m.whoCanCall)}</td><td class="addr">${esc(m.evidence)}</td></tr>`).join('') || '<tr><td colspan="4">No capabilities observed.</td></tr>'}</tbody></table></details>` : '';
  const stamp = `chain id:      ${r.stamp.chainId}\nblock height:  ${r.stamp.blockHeight}\nruleset:       ${r.stamp.rulesetVersion}\nindicators:    ${r.stamp.indicatorVersion}\ntools:         ${Object.entries(r.stamp.toolVersions).map(([k, v]) => `${k} ${v}`).join('; ')}\ninputs hash:   ${r.stamp.inputsHash}`;
  const save = d.user && d.invs.length
    ? `<form method="post" action="/report/${esc(r.address)}/save" class="formrow">${csrfField(d.csrf)}<div class="field"><label for="inv">Add to investigation</label><select id="inv" name="inv">${d.invs.map((i) => `<option value="${i.id}">${esc(i.title)}</option>`).join('')}</select></div><button class="btn" type="submit">Add</button></form>`
    : d.user ? '<p class="hint">Create an investigation first to save this report.</p>' : '<p class="hint"><a href="/signin">Sign in</a> to save this report to an investigation.</p>';
  const srcForm = d.canSource
    ? `<details class="card" style="margin-top:12px"><summary><b>Submit source for analysis</b></summary><form method="post" action="/report/${esc(r.address)}/source" class="field" style="margin-top:8px">${csrfField(d.csrf)}<label for="src">Solidity source (single file, up to ${d.maxSource} bytes)</label><textarea id="src" name="source" class="srcbox" spellcheck="false" required></textarea><div class="formrow" style="margin-top:8px"><div class="field"><label for="runs">Optimiser runs</label><input id="runs" name="runs" type="number" value="200" min="1" max="100000"></div><div class="field"><label for="opt">Optimiser</label><select id="opt" name="optimize"><option value="0">off</option><option value="1">on</option></select></div><button class="btn pri" type="submit">Recompile and analyse</button></div><p class="hint">Source is recompiled with the bundled compiler and compared with the deployed code. If it cannot be reproduced it is kept as "user-submitted, unverified".</p></form></details>`
    : '';
  return `<h1>Contract risk report ${synBadge(d.syn)}</h1>
<div class="row sp"><div class="row"><span class="addr">${esc(r.address)}</span> ${copyBtn(r.address, 'address')} ${verifyMark(r.verification.status)} ${r.token ? `<a href="/token/${esc(r.address)}">${esc(r.token.symbol ?? 'token')} token page</a>` : ''}</div><a class="btn pri" href="/report/${esc(r.address)}/json?block=${r.blockHeight}">Export report (JSON)</a></div>
<p class="hint">${esc(r.verification.detail)}${r.verification.origin === 'fixture-synthetic' ? ' (Fixture source for the synthetic chain.)' : ''}</p>${mode}
<div class="grid g-main" style="margin-top:12px"><div>
<div class="card o-derived"><h2>Privilege matrix</h2><div class="tw"><table class="matrix stack"><thead><tr><th>Capability</th><th>Status</th><th>Who can call</th><th>Evidence</th><th>Location</th></tr></thead><tbody>${matrix}</tbody></table></div></div>
<div class="card o-derived" style="margin-top:12px"><h2>${esc(VERDICT_TEXT[r.verdict])}</h2><p class="hint">Indicators observed, using method ${esc(r.stamp.indicatorVersion)}. Not an audit, not proof, not advice.</p>${indicatorList(r.indicators)}</div>
${proxy}${impl}
<div class="card o-derived" style="margin-top:12px"><h2>Findings (${findings.length} of ${a.findings.length})</h2>
<div class="filters sevfilter" role="group" aria-label="Filter by severity">${sevs.map((s) => `<a class="btn sm" href="${q(s, d.conf)}" ${d.sev === s ? 'aria-current="true"' : ''}>${s}</a>`).join('')}</div>
<div class="filters" role="group" aria-label="Filter by confidence">${['all', ...CONFIDENCES].map((s) => `<a class="btn sm" href="${q(d.sev, s)}" ${d.conf === s ? 'aria-current="true"' : ''}>${s === 'all' ? 'any confidence' : s}</a>`).join('')}</div>
${findings.length ? findings.map((f) => findingCard(f, d.reviewed.has(f.ruleId), d.csrf, r.address, d.user)).join('') : '<p>No findings match this filter.</p>'}</div></div>
<div><div class="card"><h2>Coverage</h2><p class="hint">Covered</p><ul>${a.coverage.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><p class="hint">Not covered</p><ul>${a.notCovered.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
<div class="card" style="margin-top:12px"><h2>False positives and limits</h2><p>Static pattern matching reports shapes, not exploits; each finding lists its own false-positive note. A report with few findings is not an assurance. ChainWatch reports are risk information, not audits and not investment advice.</p></div>
<div class="card" style="margin-top:12px"><h2>Reproducibility stamp</h2><div class="stamp">${esc(stamp)}</div><p class="hint">The same address, block and inputs give the same stamp.</p><p><a class="btn sm" href="/report/${esc(r.address)}/json?block=${r.blockHeight}">Download JSON</a></p></div>
<div class="card" style="margin-top:12px"><h2>Save</h2>${save}</div></div></div>${srcForm}`;
}

// ---------------- tx + flow ----------------
export type NodeInfo = Map<string, { contract: boolean; unverified: boolean }>;

export function flowGraphSvg(t: TraceResult, label: (a: string) => string, info: NodeInfo = new Map()): string {
  const byDepth = new Map<number, typeof t.nodes>();
  for (const n of t.nodes) byDepth.set(n.depth, [...(byDepth.get(n.depth) ?? []), n]);
  const pos = new Map<string, { x: number; y: number }>();
  const maxCol = Math.max(0, ...byDepth.keys());
  let maxRows = 1;
  for (const [d, ns] of byDepth) { maxRows = Math.max(maxRows, ns.length); ns.forEach((n, i) => pos.set(n.address, { x: 20 + (t.options.direction === 'forward' ? d : maxCol - d) * 230, y: 24 + i * 78 })); }
  const h = 40 + maxRows * 78;
  const w = 60 + (maxCol + 1) * 230;
  const edges = t.edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) return '';
    const x1 = a.x + 170, y1 = a.y + 22, x2 = b.x, y2 = b.y + 22;
    return `<path class="ge" marker-end="url(#arr)" d="M${x1} ${y1} C${x1 + 30} ${y1} ${x2 - 30} ${y2} ${x2} ${y2}"/><text class="gl" x="${(x1 + x2) / 2 - 18}" y="${(y1 + y2) / 2 - 4}">${esc(fmtUnits(BigInt(e.amount), 18, 3))}</text>`;
  }).join('');
  const nodes = t.nodes.map((n) => {
    const p = pos.get(n.address)!;
    const ni = info.get(n.address);
    const kind = ni?.contract ? (ni.unverified ? 'unverified contract' : 'contract') : 'wallet';
    return `<g class="gn ${n.role === 'origin' ? 'on' : ''}${ni?.contract ? ' cont' : ''}${ni?.unverified ? ' unv' : ''}" tabindex="0" role="img" aria-label="${esc(`${label(n.address)}, ${kind}, depth ${n.depth}, ${n.role}`)}" transform="translate(${p.x} ${p.y})"><rect width="170" height="44" rx="${ni?.contract ? 3 : 22}"/><text x="8" y="18">${esc(label(n.address))}</text><text class="t2" x="8" y="34">${esc(shortAddr(n.address))}</text></g>`;
  }).join('');
  return `<div class="graph"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="Fund flow graph. An accessible table with the same data follows."><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--line-strong)"/></marker></defs>${edges}${nodes}</svg></div>`;
}

export function flowSection(a: string, t: TraceResult | null, f: { dir: string; asset: string; depth: number }, view: string, info: NodeInfo = new Map()): string {
  const form = `<form method="get" action="/address/${esc(a)}" class="formrow"><input type="hidden" name="tab" value="flow"><div class="field"><label for="dir">Direction</label><select id="dir" name="dir"><option value="forward"${f.dir === 'forward' ? ' selected' : ''}>Forward (where it went)</option><option value="backward"${f.dir === 'backward' ? ' selected' : ''}>Backward (where it came from)</option></select></div><div class="field"><label for="asset">Asset (native or token address)</label><input id="asset" name="asset" value="${esc(f.asset)}" style="width:22em;font-family:var(--font-mono)"></div><div class="field"><label for="depth">Max depth (1-8)</label><input id="depth" name="depth" type="number" min="1" max="8" value="${f.depth}"></div><button class="btn" type="submit">Trace</button></form>`;
  if (!t) return form + '<p>Choose options and press Trace.</p>';
  const lab = (x: string): string => (x === t.start ? 'start address' : shortAddr(x));
  const table = `<div class="tw"><table class="stack"><caption class="sr">Fund flow edges</caption><thead><tr><th>From</th><th>To</th><th class="num">Amount (traced)</th><th>First block</th><th>Transactions</th></tr></thead><tbody>${t.edges.map((e) => `<tr><td data-l="From">${addr(e.from)}</td><td data-l="To">${addr(e.to)}</td><td data-l="Amount" class="num">${esc(fmtUnits(BigInt(e.amount), 18, 6))}</td><td data-l="Block" class="num">${e.firstBlock}</td><td data-l="Txs">${e.txs.map((h) => `<a class="addr" href="/tx/${esc(h)}">${esc(shortAddr(h))}</a>`).join(', ')}</td></tr>`).join('') || '<tr><td colspan="5">No outgoing transfers found.</td></tr>'}</tbody></table></div>`;
  const ends = `<h2>End points</h2><div class="tw"><table><thead><tr><th>Address</th><th class="num">Amount</th><th class="num">Share of traced</th><th>Why the trace stops</th></tr></thead><tbody>${t.endpoints.map((e) => `<tr><td>${addr(e.address)}</td><td class="num">${esc(fmtUnits(BigInt(e.amount), 18, 6))}</td><td class="num">${e.sharePct.toFixed(2)}%</td><td>${esc(e.reason)}</td></tr>`).join('') || '<tr><td colspan="4">None.</td></tr>'}</tbody></table></div>`;
  return `${form}<div class="tabs" role="navigation" aria-label="View"><a href="/address/${esc(a)}?tab=flow&dir=${esc(f.dir)}&asset=${esc(f.asset)}&depth=${f.depth}&view=graph"${view === 'graph' ? ' aria-current="page"' : ''}>Graph</a><a href="/address/${esc(a)}?tab=flow&dir=${esc(f.dir)}&asset=${esc(f.asset)}&depth=${f.depth}&view=table"${view === 'table' ? ' aria-current="page"' : ''}>Accessible table</a></div>
<p>Traced total from ${esc(shortAddr(t.start))}: <b>${esc(fmtUnits(BigInt(t.total), 18, 6))}</b> (${esc(t.options.asset)}); depth limit ${t.options.maxDepth}, node cap ${t.options.maxNodes}, edge cap ${t.options.maxEdges}${t.truncated.length ? `; <b>truncated: ${esc(t.truncated.join(', '))}</b>` : ''}.</p>
${view === 'graph' ? flowGraphSvg(t, lab, info) : ''}${view === 'graph' ? '<p class="hint">Round nodes are wallets, square nodes are contracts, dashed amber outline = contract without verified source. The table below has the same data.</p>' : ''}${table}${ends}<ul class="hint">${t.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
}

export function txPage(d: { tx: TxRow; transfers: TransferRow[]; fromIndex: boolean; decimalsOf: (t: string) => number; symbolOf: (t: string) => string; syn: boolean }): string {
  const t = d.tx;
  return `<h1>Transaction ${synBadge(d.syn)}</h1><div class="row"><span class="addr">${esc(t.hash)}</span> ${copyBtn(t.hash, 'hash')}</div>
<div class="card o-chain" style="margin-top:12px"><h2>Overview</h2><dl class="kv"><dt>Status</dt><dd>${t.status ? 'Success' : 'Failed'}</dd><dt>Block</dt><dd>${t.block}</dd><dt>Time</dt><dd>${when(t.ts)}</dd><dt>Method</dt><dd>${esc(t.contractCreated ? 'contract creation' : methodName(t.selector))}</dd><dt>From</dt><dd>${addr(t.from, { full: true })}</dd><dt>To</dt><dd>${t.to ? addr(t.to, { full: true }) : t.contractCreated ? `new contract ${addr(t.contractCreated, { full: true })}` : '-'}</dd><dt>Value</dt><dd>${eth(t.value)}</dd></dl>
${d.fromIndex ? '' : '<p class="hint">Read directly from the RPC provider; not in the local index, so transfers are not decoded.</p>'}</div>
<div class="card o-chain" style="margin-top:12px"><h2>Token transfers in this transaction</h2>${transferTable(d.transfers, d.decimalsOf, d.symbolOf)}</div>
<div class="card" style="margin-top:12px"><h2>Follow the funds</h2><p><a class="btn" href="/address/${esc(t.to ?? t.from)}?tab=flow&dir=forward&view=graph">Trace forward from receiver</a> <a class="btn" href="/address/${esc(t.from)}?tab=flow&dir=backward&view=graph">Trace backward from sender</a></p><p class="hint">Tracing uses indexed top-level transfers within stated depth and size limits.</p></div>`;
}

// ---------------- intel ----------------
export function intelList(rows: IntelRow[], f: Record<string, string>, syn: boolean): string {
  const sel = (name: string, opts: readonly string[], label: string): string => `<div class="field"><label for="f-${name}">${label}</label><select id="f-${name}" name="${name}"><option value="">any</option>${opts.map((o) => `<option value="${o}"${f[name] === o ? ' selected' : ''}>${esc(RTYPE_LABEL[o] ?? o)}</option>`).join('')}</select></div>`;
  return `<h1>Threat intelligence</h1><p class="sub">Source-linked records of publicly reported items. Each record states its source, evidence, confidence, date and status. ChainWatch does not originate accusations, and every record has a dispute path.${syn ? ' <b>All records in this demo are synthetic samples.</b>' : ''}</p>
<form method="get" class="filters"><div class="field"><label for="f-q">Search</label><input id="f-q" name="q" value="${esc(f.q ?? '')}"></div>${sel('rtype', RTYPES, 'Type')}${sel('status', STATUSES, 'Status')}${sel('confidence', CONFIDENCES, 'Confidence')}<button class="btn" type="submit">Filter</button></form>
<p role="status" aria-live="polite">${rows.length} record(s)</p>
${rows.length ? `<div class="tw"><table class="stack"><thead><tr><th>Subject</th><th>Type</th><th>Source</th><th>Confidence</th><th>Status</th><th>As of</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.status === 'retracted' ? 'retracted' : ''}"><td data-l="Subject"><a href="/intel/${r.id}">${esc(r.subjectKind === 'address' ? shortAddr(r.subject) : r.subject)}</a>${r.dataClass === 'sample-synthetic' ? SYN : ''}<br><span class="hint">${esc(r.title)}</span></td><td data-l="Type">${esc(RTYPE_LABEL[r.rtype] ?? r.rtype)}</td><td data-l="Source" class="o-report">${esc(r.sourceName)}</td><td data-l="Confidence">${esc(r.confidence)}</td><td data-l="Status">${statusPill(r.status)}</td><td data-l="As of">${esc(r.asOf)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No records match.</div>'}`;
}

export function intelDetail(r: IntelRow & { disputes: number }, csrf: string, flashOk: boolean): string {
  const notice = r.status === 'disputed' ? '<div class="note" role="note"><b>Disputed.</b> The subject or another party has challenged this report. It is shown for transparency and is not counted in verdicts.</div>' : r.status === 'retracted' ? '<div class="note" role="note"><b>Retracted.</b> The source withdrew this report. It remains visible for audit and is not counted.</div>' : r.status === 'expired' ? '<div class="note">Expired: not counted.</div>' : '';
  return `<h1>${esc(r.title)}</h1><div class="row">${statusPill(r.status)} <span class="chip">${esc(r.confidence)} confidence</span> ${r.dataClass === 'sample-synthetic' ? '<span class="chip">SYNTHETIC SAMPLE</span>' : ''}</div>${notice}
<div class="card o-report" style="margin-top:12px"><h2>Third-party report (not verified by ChainWatch)</h2><p>${esc(r.summary)}</p><dl class="kv"><dt>Type</dt><dd>${esc(RTYPE_LABEL[r.rtype] ?? r.rtype)}</dd><dt>Subject</dt><dd>${r.subjectKind === 'address' ? addr(r.subject, { full: true }) : `<span class="addr">${esc(r.subject)}</span>`}</dd><dt>Source</dt><dd>${esc(r.sourceName)}${r.sourceUrl ? ` - <a href="${esc(r.sourceUrl)}" rel="noopener noreferrer nofollow">${esc(r.sourceUrl)}</a>` : ''}</dd><dt>Evidence</dt><dd>${r.evidenceUrl ? `<a href="${esc(r.evidenceUrl)}" rel="noopener noreferrer nofollow">${esc(r.evidenceUrl)}</a>` : esc(r.evidenceNote)}</dd><dt>As of</dt><dd>${esc(r.asOf)}</dd><dt>Open disputes</dt><dd>${r.disputes}</dd></dl></div>
<div class="card" style="margin-top:12px"><h2>History</h2><ol>${(r.history ?? []).map((h) => `<li>${esc(h.ts.slice(0, 19))} &middot; ${esc(h.actor)} &middot; ${esc(h.change)} &mdash; ${esc(h.reason)}</li>`).join('')}</ol></div>
<div class="card" style="margin-top:12px"><h2>Dispute or correct this record</h2>${flashOk ? '<div class="flash" role="status">Thank you. Your dispute was recorded for moderator review.</div>' : ''}<form method="post" action="/intel/${r.id}/dispute">${csrfField(csrf)}<div class="field"><label for="de">Your email (for follow-up only)</label><input id="de" name="email" type="email" required maxlength="200"></div><div class="field"><label for="dm">What is wrong or missing?</label><textarea id="dm" name="message" required minlength="10" maxlength="1500"></textarea></div><button class="btn pri" type="submit">Submit dispute</button></form><p class="hint">Do not include private keys or seed phrases. Disputes are reviewed by a moderator; the record can be changed to disputed, retracted or corrected.</p></div>`;
}

// ---------------- investigations ----------------
export function invList(rows: (Inv & { items: number })[], csrf: string, err?: string): string {
  return `<h1>Investigations</h1><p class="sub">Private by default. Saved items keep a snapshot of what was observed, so exports reproduce.</p>
<form method="post" action="/investigations" class="formrow">${csrfField(csrf)}<div class="field"><label for="nt">New investigation title</label><input id="nt" name="title" required minlength="3" maxlength="120" ${err ? 'aria-invalid="true"' : ''}></div><button class="btn pri" type="submit">Create</button></form>${err ? `<div class="err" role="alert">${esc(err)}</div>` : ''}
${rows.length ? `<div class="tw"><table class="stack"><thead><tr><th>Title</th><th class="num">Items</th><th>Updated</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Title"><a href="/investigations/${r.id}">${esc(r.title)}</a></td><td data-l="Items" class="num">${r.items}</td><td data-l="Updated">${esc(r.updatedAt.slice(0, 19).replace('T', ' '))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No investigations yet. Create one, then add reports and notes from address and report pages.</div>'}`;
}

export function invDetail(d: { inv: Inv; items: Item[]; files: { id: number; name: string; mime: string; size: number; sha256: string }[]; csrf: string; canAttach: boolean; err?: string; stampHash: string; block: number }): string {
  const items = d.items.map((i) => `<li class="${i.origin === 'third-party' ? 'rep' : ''}"><div class="${i.origin === 'on-chain' ? 'o-chain' : i.origin === 'user note' ? '' : 'o-derived'}"><b>${esc(i.title)}</b><div class="hint">${esc(i.origin)} &middot; ${esc(i.kind)} &middot; block ${i.blockHeight} &middot; ${esc(i.addedAt.slice(0, 19).replace('T', ' '))}${i.kind !== 'note' ? ` &middot; <a href="${i.kind === 'contract-report' ? '/report/' : i.kind === 'tx' ? '/tx/' : '/address/'}${esc(i.ref)}">${esc(shortAddr(i.ref))}</a>` : ''}</div>${i.note ? `<p>${esc(i.note)}</p>` : ''}
<form method="post" action="/investigations/${d.inv.id}/items/${i.id}/remove" class="inline">${csrfField(d.csrf)}<button class="btn sm dng" type="submit">Remove</button></form></div></li>`).join('');
  return `<h1>${esc(d.inv.title)}</h1><div class="row"><a class="btn" href="/investigations/${d.inv.id}/export?format=html">Export HTML</a><a class="btn" href="/investigations/${d.inv.id}/export?format=json">Export JSON</a><a class="btn" href="/investigations/${d.inv.id}/export?format=print" target="_blank" rel="noopener">Print / save as PDF</a></div>
${d.err ? `<div class="flash bad" role="alert">${esc(d.err)}</div>` : ''}
<div class="grid g-main" style="margin-top:12px"><div class="card"><h2>Timeline</h2>${d.items.length ? `<ul class="tl">${items}</ul>` : '<div class="empty">Empty. Add a note below or save a report here.</div>'}
<form method="post" action="/investigations/${d.inv.id}/notes" class="field">${csrfField(d.csrf)}<label for="nn">Add a note</label><textarea id="nn" name="note" required minlength="3" maxlength="4000"></textarea><button class="btn pri" type="submit" style="margin-top:6px">Add note</button></form></div>
<div><div class="card"><h2>Reproducibility</h2><div class="stamp">network: ${esc('see report')}\nblock height: ${d.block}\ninputs hash: ${esc(d.stampHash)}</div><p class="hint">Computed from the stored items and attachment hashes. Exporting again without changes gives identical output.</p></div>
<div class="card" style="margin-top:12px"><h2>Attachments</h2>${d.files.length ? `<ul>${d.files.map((f) => `<li><a href="/investigations/${d.inv.id}/files/${f.id}">${esc(f.name)}</a> (${f.size} bytes) <span class="addr">${esc(f.sha256.slice(0, 12))}</span></li>`).join('')}</ul>` : '<p class="hint">None.</p>'}
${d.canAttach ? `<form method="post" action="/investigations/${d.inv.id}/files?_csrf=${esc(d.csrf)}" enctype="multipart/form-data"><div class="field"><label for="ff">Attach png, pdf, txt or json (max 5 MB)</label><input id="ff" type="file" name="file" accept=".png,.pdf,.txt,.json" required></div><button class="btn" type="submit">Upload</button></form>` : '<p class="hint">Attachments are available to researcher accounts and above.</p>'}</div>
<div class="card" style="margin-top:12px"><form method="post" action="/investigations/${d.inv.id}/delete">${csrfField(d.csrf)}<button class="btn dng" type="submit">Delete investigation</button></form></div></div></div>`;
}

// ---------------- developers ----------------
export function developersPage(d: { role: string; keys: ApiKey[]; usage: { key_id: number; day: string; requests: number; limited: number }[]; csrf: string; newKey: string | null; paid: boolean; ratePerMin: number; err?: string; canManage: boolean }): string {
  const rows = d.keys.map((k) => `<tr><td data-l="Name">${esc(k.name)}</td><td data-l="Prefix" class="addr">${esc(k.prefix)}&hellip;</td><td data-l="Rate">${k.ratePerMin}/min</td><td data-l="Expires">${esc(k.expiresAt?.slice(0, 10) ?? 'never')}</td><td data-l="Status">${k.revokedAt ? 'revoked' : 'active'}</td><td data-l="">${k.revokedAt ? '' : `<form method="post" action="/developers/keys/${k.id}/revoke" class="inline">${csrfField(d.csrf)}<button class="btn sm dng" type="submit">Revoke</button></form>`}</td></tr>`).join('');
  const max = Math.max(1, ...d.usage.map((u) => u.requests));
  return `<h1>Developers</h1><p class="sub">Read-only API: address info, contract analysis, transactions, indicators and security reports. Authenticated with a key, rate-limited per key. <a href="/v1/openapi.json">OpenAPI document</a>.</p>
${d.paid ? '' : '<div class="note">Free tier only. Paid plans are not offered until counsel has confirmed the regulatory position (see docs/REGULATORY-GATE.md).</div>'}
${d.newKey ? `<div class="flash" role="status"><b>Your new key (shown once):</b><br><code id="newkey">${esc(d.newKey)}</code> ${copyBtn(d.newKey, 'key')}</div>` : ''}
${d.err ? `<div class="flash bad" role="alert">${esc(d.err)}</div>` : ''}
<div class="card"><h2>API keys</h2>${d.canManage ? `<form method="post" action="/developers/keys" class="formrow">${csrfField(d.csrf)}<div class="field"><label for="kn">Key name</label><input id="kn" name="name" required minlength="3" maxlength="60"></div><div class="field"><label for="ke">Expires</label><select id="ke" name="days"><option value="30">30 days</option><option value="90" selected>90 days</option><option value="365">1 year</option><option value="">never</option></select></div><button class="btn pri" type="submit">Create key</button></form>` : '<p>Sign in with a developer account to create keys.</p>'}
${d.keys.length ? `<div class="tw"><table class="stack"><thead><tr><th>Name</th><th>Prefix</th><th>Rate</th><th>Expires</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}<p class="hint">Keys are shown once and stored only as a hash. Default limit ${d.ratePerMin} requests/minute per key.</p></div>
<div class="card" style="margin-top:12px"><h2>Usage (last days)</h2>${d.usage.length ? `<table><thead><tr><th>Day</th><th>Key</th><th class="num">Requests</th><th class="num">Rate limited</th><th>Chart</th></tr></thead><tbody>${d.usage.map((u) => `<tr><td>${esc(u.day)}</td><td>${u.key_id}</td><td class="num">${u.requests}</td><td class="num">${u.limited}</td><td style="width:30%"><div class="bar"><i style="width:${Math.round((u.requests / max) * 100)}%"></i></div></td></tr>`).join('')}</tbody></table>` : '<p class="hint">No usage yet.</p>'}</div>
<div class="card" id="docs" style="margin-top:12px"><h2>Docs</h2><p>Send the key as <code>Authorization: Bearer cw_live_...</code>.</p><div class="tw"><table><thead><tr><th>Endpoint</th><th>Returns</th></tr></thead><tbody>
<tr><td><code>GET /v1/address/{address}</code></td><td>Summary, balance, reports linked to the address</td></tr><tr><td><code>GET /v1/contract/{address}/analysis</code></td><td>Verification status, privilege matrix, findings, coverage</td></tr><tr><td><code>GET /v1/tx/{hash}</code></td><td>Transaction and decoded token transfers</td></tr><tr><td><code>GET /v1/address/{address}/indicators</code></td><td>Risk indicators and verdict with evidence</td></tr><tr><td><code>GET /v1/contract/{address}/report</code></td><td>Complete security report with reproducibility stamp</td></tr></tbody></table></div>
<p>Errors: 401 missing/invalid key, 403 scope, 404 not found, 422 invalid input, 429 rate limit (see <code>Retry-After</code>). <code>?block=N</code> pins a response to a block.</p><pre class="code">curl -H "Authorization: Bearer $CW_KEY" https://your-host/v1/address/0x...</pre></div>`;
}

// ---------------- learn ----------------
export function learnIndex(q: string): string {
  const list = TOPICS.filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()) || t.what.toLowerCase().includes(q.toLowerCase()));
  return `<h1>Learn</h1><p class="sub">Plain-language explanations of what each indicator means, when it is normal, and what we cannot tell you.</p>
<form method="get" class="filters"><div class="field"><label for="lq">Filter topics</label><input id="lq" name="q" value="${esc(q)}"></div><button class="btn" type="submit">Filter</button></form>
<ul class="tl-list">${list.map((t) => `<li><a href="/learn/${esc(t.id)}">${esc(t.title)}</a> &mdash; ${esc(t.what.slice(0, 90))}${t.what.length > 90 ? '…' : ''}</li>`).join('') || '<li>No topics match.</li>'}</ul>`;
}
export function learnTopic(id: string): string | null {
  const t = TOPIC_BY_ID.get(id);
  if (!t) return null;
  return `<h1>${esc(t.title)}</h1><p class="hint"><a href="/learn">All topics</a></p>
<div class="card"><h2>What it is</h2><p>${esc(t.what)}</p><h2>Why it matters</h2><p>${esc(t.why)}</p><h2>When it is normal</h2><p>${esc(t.normal)}</p><h2>What to check</h2><p>${esc(t.check)}</p><h2>What we cannot tell you</h2><p>${esc(t.cannot)}</p></div><p class="disc">Educational information, not financial or investment advice.</p>`;
}

export const _x = { verifyMark, lvTag };
