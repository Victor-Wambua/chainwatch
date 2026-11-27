import { esc, shortAddr, fmtUnits } from '../util.ts';
import type { Severity } from '../analyzer/types.ts';
import type { Actor } from '../services/auth.ts';
import { can } from '../services/auth.ts';

export interface PageCtx {
  title: string;
  route: string;
  role: Actor;
  email: string | null;
  csrf: string;
  networkLabel: string;
  chainId: number;
  synthetic: boolean;
  paid: boolean;
  flash?: { kind: 'ok' | 'bad'; text: string } | null;
}

const ICON: Record<string, string> = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
  intel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 2h9v11H3z"/></svg>',
  code: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13"/></svg>',
  admin: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/></svg>',
};

interface NavItem { href: string; label: string; icon: string; key: string; show: boolean }
function nav(p: PageCtx): NavItem[] {
  const r = p.role;
  return [
    { href: '/', label: 'Search', icon: 'search', key: 'home', show: true },
    { href: '/quick', label: 'Quick check', icon: 'shield', key: 'quick', show: true },
    { href: '/intel', label: 'Threat intel', icon: 'intel', key: 'intel', show: true },
    { href: '/investigations', label: 'Investigations', icon: 'folder', key: 'investigations', show: can(r, 'investigation.own') },
    { href: '/developers', label: 'Developers', icon: 'code', key: 'developers', show: true },
    { href: '/learn', label: 'Learn', icon: 'book', key: 'learn', show: true },
    { href: '/admin/users', label: 'Admin', icon: 'admin', key: 'admin', show: can(r, 'org.users') || can(r, 'admin.intel') },
  ];
}

export function layout(p: PageCtx, body: string, extraHead = ''): string {
  const items = nav(p).filter((n) => n.show);
  const side = items.map((n) => `<a href="${n.href}"${p.route === n.key ? ' aria-current="page"' : ''}>${ICON[n.icon]}<span>${n.label}</span></a>`).join('');
  const mobile = [
    { href: '/quick', label: 'Check', icon: 'shield', key: 'quick' },
    { href: '/', label: 'Search', icon: 'search', key: 'home' },
    { href: p.role === 'visitor' ? '/signin' : '/investigations', label: 'Saved', icon: 'folder', key: 'investigations' },
    { href: '/intel', label: 'Intel', icon: 'intel', key: 'intel' },
    { href: '/more', label: 'More', icon: 'book', key: 'more' },
  ].map((n) => `<a href="${n.href}"${p.route === n.key ? ' aria-current="page"' : ''}>${ICON[n.icon]}<span>${n.label}</span></a>`).join('');
  const account = p.email
    ? `<span class="chip hide-m" title="Signed in">${esc(p.email)} &middot; ${esc(p.role)}</span><form method="post" action="/signout" class="inline"><input type="hidden" name="_csrf" value="${esc(p.csrf)}"><button class="chip" type="submit">Sign out</button></form>`
    : '<a class="chip" href="/signin">Sign in</a>';
  const ribbon = p.synthetic
    ? '<div class="ribbon" role="region" aria-label="Data notice">Synthetic demonstration data &middot; invented chain, addresses and records &middot; nothing here describes a real contract or wallet</div>'
    : '<div class="ribbon" role="region" aria-label="Data notice">Live data via configured RPC &middot; analysis is risk information, not advice</div>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)} - ChainWatch</title>
<link rel="icon" href="/static/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="/static/tokens.css">
<link rel="stylesheet" href="/static/app.css">
${extraHead}
</head>
<body data-route="${esc(p.route)}" data-syn="${p.synthetic ? 'synthetic' : 'live'}">
<a class="skip" href="#view">Skip to content</a>
${ribbon}
<div class="shell">
 <header class="top">
  <a class="brand" href="/" aria-label="ChainWatch home"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="var(--brand)"/><path d="M7 21l6-9 5 6 7-10" stroke="var(--on-brand)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="8" r="2.5" fill="var(--on-brand)"/></svg><span>ChainWatch</span></a>
  <form class="gsearch" method="post" action="/search" role="search" autocomplete="off">
   <input type="hidden" name="_csrf" value="${esc(p.csrf)}">
   <label class="sr" for="gq">Search address, transaction hash or contract</label>
   <input id="gq" name="q" type="text" placeholder="Address or transaction hash (0x...)" spellcheck="false" autocapitalize="off" maxlength="300" data-keyguard>
   <kbd aria-hidden="true">/</kbd>
  </form>
  <span class="chip hide-m" title="Network is a configuration value">${esc(p.networkLabel)} &middot; chain ${p.chainId}</span>
  <span class="chip pill-ro" title="No wallet connection, keys, custody, trading or transfers">Read-only</span>
  <button class="chip hide-m" id="themeBtn" type="button" aria-pressed="false">Theme</button>
  ${account}
 </header>
 <nav class="side" aria-label="Main">${side}</nav>
 <div class="nokeys" role="region" aria-label="Read-only notice"><b>Read-only.</b> ChainWatch never asks for private keys or seed phrases and never moves funds. Anyone asking you for them is not ChainWatch.</div>
 <main id="view" tabindex="-1">
${p.flash ? `<div class="flash ${p.flash.kind === 'bad' ? 'bad' : ''}" role="${p.flash.kind === 'bad' ? 'alert' : 'status'}">${esc(p.flash.text)}</div>` : ''}
${body}
 </main>
</div>
<nav class="bnav" aria-label="Main (mobile)">${mobile}</nav>
<script src="/static/app.js" defer></script>
</body>
</html>`;
}

// ---------- shared components ----------
export const csrfField = (t: string): string => `<input type="hidden" name="_csrf" value="${esc(t)}">`;

export function addr(a: string, opts: { full?: boolean; link?: boolean } = {}): string {
  const txt = opts.full ? a : shortAddr(a);
  const inner = `<span class="addr" title="${esc(a)}">${esc(txt)}</span>`;
  return opts.link === false ? inner : `<a href="/address/${esc(a)}">${inner}</a>`;
}
export const copyBtn = (v: string, label = 'Copy'): string => `<button class="btn sm" type="button" data-copy="${esc(v)}" aria-label="Copy ${esc(label)} to clipboard">Copy</button>`;

export const SYN = '<span class="syn" title="Synthetic demonstration data">SYN</span>';

const VM: Record<string, [string, string, string]> = {
  verified_full: ['vm-ok', '&#10003;', 'Verified source (full match)'],
  verified_partial: ['vm-part', '&#9680;', 'Partial match (metadata differs)'],
  mismatch: ['vm-un', '&#9888;', 'Unverified: submitted source does not match'],
  compile_failed: ['vm-un', '&#9888;', 'Unverified: submitted source did not compile'],
  unsupported_compiler: ['vm-un', '&#9888;', 'Unverified: compiler not reproducible'],
  not_attempted: ['vm-un', '&#9888;', 'Unverified'],
  none: ['vm-un', '&#9888;', 'Unverified (bytecode only)'],
};
export const verifyMark = (s: string): string => {
  const [cls, glyph, text] = VM[s] ?? VM.none;
  return `<span class="vm ${cls}"><span aria-hidden="true">${glyph}</span> ${text}</span>`;
};

const LV_GLYPH: Record<Severity, string> = { critical: '&#9650;&#9650;', high: '&#9650;', medium: '&#9670;', low: '&#9679;', info: '&#9675;' };
export const lvTag = (l: Severity): string => `<span class="lv lv-${l}"><span aria-hidden="true">${LV_GLYPH[l]}</span> ${l}</span>`;

const ORIGIN: Record<string, [string, string]> = {
  'on-chain': ['o-chain', 'On-chain fact'],
  analysis: ['o-derived', 'ChainWatch analysis'],
  'third-party': ['o-report', 'Third-party report (not verified by us)'],
};
export const originClass = (o: string): string => (ORIGIN[o] ?? ORIGIN.analysis)[0];
export const originTag = (o: string): string => `<span class="${originClass(o)}">${(ORIGIN[o] ?? ORIGIN.analysis)[1]}</span>`;
export const legend = (): string => `<div class="legend" aria-label="Legend: data origin"><span class="o-chain">On-chain fact</span><span class="o-derived">ChainWatch analysis (method and versions stated)</span><span class="o-report">Third-party report (not verified by us)</span></div>`;

export const eth = (wei: string | bigint): string => fmtUnits(BigInt(wei), 18, 6) + ' ETH';
export const when = (ts: number): string => (ts ? new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '-');

export const STATUS_LABEL: Record<string, string> = { active: 'Active', disputed: 'Disputed', retracted: 'Retracted', expired: 'Expired' };
export const statusPill = (s: string): string => `<span class="st st-${esc(s)}">${esc(STATUS_LABEL[s] ?? s)}</span>`;
export const RTYPE_LABEL: Record<string, string> = {
  'reported-scam-contract': 'Contract reported by a source as abusive',
  'phishing-domain': 'Look-alike / phishing domain report',
  'reported-malicious-address': 'Address reported by a source',
  'known-exploit': 'Reported exploit',
  'vulnerability-pattern': 'Vulnerability pattern',
};
