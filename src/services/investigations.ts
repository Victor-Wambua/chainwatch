import type { Ctx } from '../ctx.ts';
import { sha256, canonical, esc, shortAddr } from '../util.ts';
import { audit } from '../db/audit.ts';
import { scanFields } from '../security/keyguard.ts';
import { RULESET_VERSION } from '../analyzer/rules.ts';
import { INDICATOR_VERSION } from './indicators.ts';

export const KINDS = ['contract-report', 'address', 'tx', 'trace', 'note'] as const;
export type Kind = typeof KINDS[number];
export const ORIGIN_OF: Record<Kind, string> = { 'contract-report': 'ChainWatch analysis', address: 'on-chain', tx: 'on-chain', trace: 'ChainWatch analysis', note: 'user note' };

export interface Inv { id: number; ownerId: number; title: string; createdAt: string; updatedAt: string }
export interface Item { id: number; kind: Kind; ref: string; origin: string; title: string; note: string; snapshot: unknown; blockHeight: number; addedAt: string }

export const MAX_INVESTIGATIONS: Record<string, number> = { user: 5, researcher: 500, developer: 50, org_admin: 500, platform_admin: 500 };
export const ATTACH_MAX_BYTES = 5_000_000;
const ATTACH_TYPES: Record<string, string> = { png: 'image/png', pdf: 'application/pdf', txt: 'text/plain', json: 'application/json' };

export function createInvestigation(c: Ctx, ownerId: number, role: string, title: string): Inv {
  const t = title.trim();
  if (t.length < 3 || t.length > 120) throw new Error('title must be 3 to 120 characters');
  const n = c.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM investigations WHERE owner_id=?', ownerId)!.n;
  if (n >= (MAX_INVESTIGATIONS[role] ?? 5)) throw new Error('investigation limit reached for your role');
  const now = new Date().toISOString();
  const r = c.db.run('INSERT INTO investigations(owner_id,title,created_at,updated_at) VALUES(?,?,?,?)', ownerId, t, now, now);
  audit(c.db, `user:${ownerId}`, 'investigation.create', String(r.lastId), {});
  return getInvestigation(c, r.lastId, ownerId)!;
}

export function getInvestigation(c: Ctx, id: number, ownerId: number): Inv | null {
  const r = c.db.get('SELECT * FROM investigations WHERE id=? AND owner_id=?', id, ownerId);
  return r ? { id: r.id, ownerId: r.owner_id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at } : null;
}
export function listInvestigations(c: Ctx, ownerId: number): (Inv & { items: number })[] {
  return c.db.all('SELECT i.*, (SELECT COUNT(*) FROM inv_items x WHERE x.inv_id=i.id) AS items FROM investigations i WHERE owner_id=? ORDER BY updated_at DESC, id DESC', ownerId)
    .map((r) => ({ id: r.id, ownerId: r.owner_id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at, items: r.items }));
}

export function addItem(c: Ctx, inv: Inv, i: { kind: Kind; ref: string; title: string; note?: string; snapshot: unknown; blockHeight: number }): number {
  if (!KINDS.includes(i.kind)) throw new Error('unknown item kind');
  const note = (i.note ?? '').trim();
  if (i.kind === 'note' && note.length < 3) throw new Error('note must be at least 3 characters');
  if (note.length > 4000) throw new Error('note too long');
  const bad = scanFields({ title: i.title, note, ref: i.ref });
  if (bad) throw new Error('secret-like content rejected');
  const now = new Date().toISOString();
  const r = c.db.run('INSERT INTO inv_items(inv_id,kind,ref,origin,title,note,snapshot,block_height,added_at) VALUES(?,?,?,?,?,?,?,?,?)', inv.id, i.kind, i.ref, ORIGIN_OF[i.kind], i.title.slice(0, 200), note, canonical(i.snapshot ?? null), i.blockHeight, now);
  c.db.run('UPDATE investigations SET updated_at=? WHERE id=?', now, inv.id);
  audit(c.db, `user:${inv.ownerId}`, 'investigation.add_item', String(inv.id), { kind: i.kind });
  return r.lastId;
}
export function removeItem(c: Ctx, inv: Inv, itemId: number): boolean {
  const r = c.db.run('DELETE FROM inv_items WHERE id=? AND inv_id=?', itemId, inv.id);
  if (r.changes) audit(c.db, `user:${inv.ownerId}`, 'investigation.remove_item', String(inv.id), {});
  return r.changes > 0;
}
export function listItems(c: Ctx, invId: number): Item[] {
  return c.db.all('SELECT * FROM inv_items WHERE inv_id=? ORDER BY id', invId).map((r) => ({ id: r.id, kind: r.kind, ref: r.ref, origin: r.origin, title: r.title, note: r.note, snapshot: JSON.parse(r.snapshot), blockHeight: r.block_height, addedAt: r.added_at }));
}
export function deleteInvestigation(c: Ctx, inv: Inv): void {
  c.db.tx(() => {
    c.db.run('DELETE FROM inv_items WHERE inv_id=?', inv.id);
    c.db.run('DELETE FROM inv_files WHERE inv_id=?', inv.id);
    c.db.run('DELETE FROM investigations WHERE id=?', inv.id);
  });
  audit(c.db, `user:${inv.ownerId}`, 'investigation.delete', String(inv.id), {});
}

/** Validate an attachment by magic bytes / content, not by file name or declared type. */
export function validateAttachment(name: string, data: Uint8Array): { mime: string; ext: string } | { error: string } {
  if (data.length === 0) return { error: 'file is empty' };
  if (data.length > ATTACH_MAX_BYTES) return { error: 'file larger than 5 MB' };
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  if (!ATTACH_TYPES[ext]) return { error: 'only png, pdf, txt and json files are accepted' };
  const buf = Buffer.from(data);
  if (ext === 'png' && !(buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG')) return { error: 'file content is not a PNG' };
  if (ext === 'pdf' && buf.toString('latin1', 0, 5) !== '%PDF-') return { error: 'file content is not a PDF' };
  if (ext === 'txt' || ext === 'json') {
    if (buf.includes(0)) return { error: 'file is not text' };
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return { error: 'file is not valid UTF-8 text' }; }
    if (ext === 'json') { try { JSON.parse(text); } catch { return { error: 'file is not valid JSON' }; } }
    if (scanFields({ text }, { txHashFields: ['text'] })) return { error: 'file looks like it contains a private key or recovery phrase and was rejected' };
  }
  return { mime: ATTACH_TYPES[ext], ext };
}
export function addFile(c: Ctx, inv: Inv, name: string, data: Uint8Array): { id: number } | { error: string } {
  const safe = name.replace(/[^\w.\- ]/g, '_').slice(0, 100);
  const v = validateAttachment(safe, data);
  if ('error' in v) return v;
  const r = c.db.run('INSERT INTO inv_files(inv_id,name,mime,size,sha256,data,added_at) VALUES(?,?,?,?,?,?,?)', inv.id, safe, v.mime, data.length, sha256(data), data, new Date().toISOString());
  audit(c.db, `user:${inv.ownerId}`, 'investigation.attach', String(inv.id), { size: data.length, mime: v.mime });
  return { id: r.lastId };
}
export function listFiles(c: Ctx, invId: number): { id: number; name: string; mime: string; size: number; sha256: string }[] {
  return c.db.all('SELECT id,name,mime,size,sha256 FROM inv_files WHERE inv_id=? ORDER BY id', invId) as never;
}
export function getFile(c: Ctx, inv: Inv, fileId: number): { name: string; mime: string; data: Uint8Array } | null {
  const r = c.db.get('SELECT name,mime,data FROM inv_files WHERE id=? AND inv_id=?', fileId, inv.id);
  return r ? { name: r.name, mime: r.mime, data: r.data } : null;
}

export interface InvestigationReport {
  title: string;
  stamp: { chainId: number; blockHeight: number; toolVersions: Record<string, string>; rulesetVersion: string; indicatorVersion: string; inputsHash: string; networkLabel: string };
  items: { n: number; kind: Kind; origin: string; title: string; ref: string; note: string; recordedAt: string; blockHeight: number; summary: unknown }[];
  files: { name: string; sha256: string; size: number }[];
  notice: string;
}

/** Deterministic: derived only from stored inputs (items, files) - no clock, no randomness, no live chain reads. */
export function buildReport(c: Ctx, inv: Inv): InvestigationReport {
  const items = listItems(c, inv.id);
  const files = listFiles(c, inv.id).map((f) => ({ name: f.name, sha256: f.sha256, size: f.size }));
  const tools: Record<string, string> = {};
  for (const it of items) {
    const st = (it.snapshot as { stamp?: { toolVersions?: Record<string, string> } } | null)?.stamp?.toolVersions;
    if (st) Object.assign(tools, st);
  }
  const body = items.map((it, i) => ({ n: i + 1, kind: it.kind, origin: it.origin, title: it.title, ref: it.ref, note: it.note, recordedAt: it.addedAt, blockHeight: it.blockHeight, summary: it.snapshot }));
  const blockHeight = items.reduce((m, it) => Math.max(m, it.blockHeight), 0);
  const inputsHash = sha256(canonical({ title: inv.title, chainId: c.cfg.chainId, items: body, files }));
  return {
    title: inv.title,
    stamp: { chainId: c.cfg.chainId, blockHeight, toolVersions: tools, rulesetVersion: RULESET_VERSION, indicatorVersion: INDICATOR_VERSION, inputsHash, networkLabel: c.cfg.networkName },
    items: body, files,
    notice: 'Risk-information report. It lists indicators observed by static analysis and public chain data. It is not an audit, not a finding that any person or contract acted unlawfully, and not financial or investment advice.',
  };
}

export function reportJson(r: InvestigationReport): string {
  return JSON.stringify(JSON.parse(canonical(r)), null, 2) + '\n';
}

const PRINT_CSS = `body{font:14px/1.5 system-ui,sans-serif;color:#181c22;max-width:820px;margin:24px auto;padding:0 16px}h1{font-size:22px}h2{font-size:16px;margin-top:24px}code,pre{font-family:ui-monospace,Menlo,monospace;font-size:12px;word-break:break-all}pre{background:#f5f3ec;padding:8px;white-space:pre-wrap}.stamp{border:1px solid #7c7f85;padding:8px 12px;background:#f5f3ec}.item{border-left:3px solid #0b5d57;padding:4px 12px;margin:12px 0;break-inside:avoid}.on-chain{border-left-style:solid}.ChainWatch{border-left-style:double;border-left-width:6px}.notice{font-size:12px;color:#4a5058}@media print{body{margin:0}a{color:inherit;text-decoration:none}}`;

export function reportHtml(r: InvestigationReport, opts: { print?: boolean } = {}): string {
  const items = r.items.map((i) => `<div class="item ${esc(i.origin.split(' ')[0])}"><strong>${i.n}. ${esc(i.title)}</strong><br><small>${esc(i.origin)} &middot; ${esc(i.kind)} &middot; ref <code>${esc(i.ref)}</code> &middot; block ${i.blockHeight} &middot; recorded ${esc(i.recordedAt)}</small>${i.note ? `<p>${esc(i.note)}</p>` : ''}${i.summary ? `<pre>${esc(JSON.stringify(i.summary, null, 1)).slice(0, 6000)}</pre>` : ''}</div>`).join('');
  const files = r.files.length ? `<h2>Attachments (hash only)</h2><ul>${r.files.map((f) => `<li>${esc(f.name)} &middot; ${f.size} bytes &middot; sha-256 <code>${esc(f.sha256)}</code></li>`).join('')}</ul>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.title)} - ChainWatch investigation report</title><style>${PRINT_CSS}</style></head><body>
<h1>${esc(r.title)}</h1>
<p class="notice">${esc(r.notice)}</p>
<div class="stamp"><strong>Reproducibility stamp</strong><br>Network: ${esc(r.stamp.networkLabel)} (chain id ${r.stamp.chainId})<br>Block height: ${r.stamp.blockHeight}<br>Ruleset: ${esc(r.stamp.rulesetVersion)} &middot; Indicators: ${esc(r.stamp.indicatorVersion)}<br>Tools: ${esc(Object.entries(r.stamp.toolVersions).map(([k, v]) => `${k} ${v}`).join('; ') || '-')}<br>Inputs hash (sha-256): <code>${esc(r.stamp.inputsHash)}</code></div>
<h2>Timeline</h2>${items || '<p>No items yet.</p>'}${files}
<p class="notice">Origin legend: on-chain = read from the network; ChainWatch analysis = our static analysis/derivation (method and versions in stamp); user note = written by the investigator; third-party = reported by an external source, not verified by ChainWatch. ${opts.print ? 'Use your browser Print dialog to save as PDF.' : ''}</p>
</body></html>`;
}
export const _s = shortAddr;
