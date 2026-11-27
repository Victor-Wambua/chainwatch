/** Threat-intelligence records: cited, evidence-linked, statused, moderated. Never auto-generated. */
import type { Ctx } from '../ctx.ts';
import { normAddr, isAddress } from '../util.ts';
import { audit } from '../db/audit.ts';
import type { IntelRef } from './indicators.ts';
import { z } from 'zod';

export const RTYPES = ['reported-scam-contract', 'phishing-domain', 'reported-malicious-address', 'known-exploit', 'vulnerability-pattern'] as const;
export const STATUSES = ['active', 'disputed', 'retracted', 'expired'] as const;
export const CONFIDENCES = ['high', 'medium', 'low'] as const;
export const DATA_CLASSES = ['sample-synthetic', 'cited-curated', 'user-submitted'] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'as_of must be YYYY-MM-DD');
const url = z.string().url().refine((u) => /^https?:\/\//i.test(u), 'must be http(s)').max(500);

export const IntelInput = z.object({
  rtype: z.enum(RTYPES),
  subject: z.string().min(3).max(300),
  title: z.string().min(3).max(200),
  summary: z.string().min(10).max(1500),
  source_name: z.string().min(2).max(200),
  source_url: url.optional().or(z.literal('')).transform((v) => v || null),
  evidence_url: url.optional().or(z.literal('')).transform((v) => v || null),
  evidence_note: z.string().max(1500).default(''),
  confidence: z.enum(CONFIDENCES),
  status: z.enum(STATUSES).default('active'),
  data_class: z.enum(DATA_CLASSES),
  as_of: isoDate,
}).superRefine((v, ctx) => {
  // Evidence rule: a record needs a source link or an evidence link or a written evidence note.
  if (!v.source_url && !v.evidence_url && v.evidence_note.trim().length < 10) ctx.addIssue({ code: 'custom', message: 'record needs a source/evidence link or an evidence note', path: ['evidence_url'] });
  if (v.rtype !== 'phishing-domain' && v.rtype !== 'vulnerability-pattern' && !isAddress(v.subject)) ctx.addIssue({ code: 'custom', message: 'subject must be a 0x address for this type', path: ['subject'] });
  if (v.rtype === 'phishing-domain' && !/^[a-z0-9.-]{3,253}$/i.test(v.subject)) ctx.addIssue({ code: 'custom', message: 'subject must be a bare domain name', path: ['subject'] });
});
export type IntelInputT = z.infer<typeof IntelInput>;

// Words that would turn a third-party claim into an accusation by ChainWatch are not accepted in titles we author-check.
const FORBIDDEN_LABEL = /\b(criminal|scammer|fraudster|thief|guilty|convicted)\b/i;

export interface IntelRow extends IntelRef { subject: string; subjectKind: string; reviewState: string; createdAt: string; updatedAt: string; history?: { ts: string; actor: string; change: string; reason: string }[] }

const map = (r: any): IntelRow => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  id: r.id, rtype: r.rtype, subject: r.subject, subjectKind: r.subject_kind, title: r.title, summary: r.summary, sourceName: r.source_name, sourceUrl: r.source_url, evidenceUrl: r.evidence_url,
  evidenceNote: r.evidence_note, confidence: r.confidence, status: r.status, reviewState: r.review_state, dataClass: r.data_class, asOf: r.as_of, createdAt: r.created_at, updatedAt: r.updated_at,
});

export function createIntel(c: Ctx, raw: unknown, actor: { id: number | null; label: string }, reviewState: 'pending' | 'approved' = 'pending'): { id: number } {
  const v = IntelInput.parse(raw);
  if (FORBIDDEN_LABEL.test(v.title) || FORBIDDEN_LABEL.test(v.summary)) throw new z.ZodError([{ code: 'custom', message: 'text must report what the source states, not label a subject criminal', path: ['summary'], input: v.summary }]);
  const kind = isAddress(v.subject) ? 'address' : v.rtype === 'phishing-domain' ? 'domain' : 'pattern';
  const subject = kind === 'address' ? normAddr(v.subject) : v.subject.toLowerCase();
  const now = new Date().toISOString();
  const r = c.db.run(
    'INSERT INTO intel_records(rtype,subject,subject_kind,title,summary,source_name,source_url,evidence_url,evidence_note,confidence,status,review_state,data_class,as_of,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    v.rtype, subject, kind, v.title, v.summary, v.source_name, v.source_url, v.evidence_url, v.evidence_note, v.confidence, v.status, reviewState, v.data_class, v.as_of, actor.id, now, now,
  );
  c.db.run('INSERT INTO intel_history(record_id,ts,actor,change,reason) VALUES(?,?,?,?,?)', r.lastId, now, actor.label, `created (${reviewState})`, 'initial entry');
  audit(c.db, actor.label, 'intel.create', String(r.lastId), { subject_kind: kind, data_class: v.data_class, review: reviewState });
  return { id: r.lastId };
}

export function setIntelStatus(c: Ctx, id: number, change: { status?: typeof STATUSES[number]; reviewState?: 'approved' | 'rejected' | 'pending' }, reason: string, actor: string): void {
  if (reason.trim().length < 5) throw new Error('a reason of at least 5 characters is required');
  const cur = c.db.get('SELECT * FROM intel_records WHERE id=?', id);
  if (!cur) throw new Error('record not found');
  const now = new Date().toISOString();
  if (change.status) c.db.run('UPDATE intel_records SET status=?, updated_at=? WHERE id=?', change.status, now, id);
  if (change.reviewState) c.db.run('UPDATE intel_records SET review_state=?, updated_at=? WHERE id=?', change.reviewState, now, id);
  const text = [change.status ? `status ${cur.status} -> ${change.status}` : '', change.reviewState ? `review ${cur.review_state} -> ${change.reviewState}` : ''].filter(Boolean).join('; ');
  c.db.run('INSERT INTO intel_history(record_id,ts,actor,change,reason) VALUES(?,?,?,?,?)', id, now, actor, text, reason.slice(0, 500));
  audit(c.db, actor, 'intel.update', String(id), { change: text });
}

export function intelForSubject(c: Ctx, subject: string): IntelRef[] {
  return c.db.all('SELECT * FROM intel_records WHERE subject=? AND review_state=\'approved\' ORDER BY id', subject.toLowerCase()).map(map);
}

export function listIntel(c: Ctx, f: { q?: string; rtype?: string; status?: string; confidence?: string; review?: string } = {}, limit = 200): IntelRow[] {
  const where: string[] = []; const p: (string | number)[] = [];
  where.push('review_state = ?'); p.push(f.review ?? 'approved');
  if (f.rtype) { where.push('rtype=?'); p.push(f.rtype); }
  if (f.status) { where.push('status=?'); p.push(f.status); }
  if (f.confidence) { where.push('confidence=?'); p.push(f.confidence); }
  if (f.q) { where.push('(subject LIKE ? OR title LIKE ? OR source_name LIKE ?)'); const q = `%${f.q.replace(/[%_]/g, '')}%`; p.push(q.toLowerCase(), q, q); }
  return c.db.all(`SELECT * FROM intel_records WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, ...p, limit).map(map);
}

export function getIntel(c: Ctx, id: number, includeUnreviewed = false): (IntelRow & { disputes: number }) | null {
  const r = c.db.get('SELECT * FROM intel_records WHERE id=?', id);
  if (!r || (!includeUnreviewed && r.review_state !== 'approved')) return null;
  const row = map(r);
  row.history = c.db.all('SELECT ts,actor,change,reason FROM intel_history WHERE record_id=? ORDER BY id', id);
  return { ...row, disputes: c.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM intel_disputes WHERE record_id=? AND state='open'", id)!.n };
}

export function addDispute(c: Ctx, id: number, email: string, message: string): void {
  const e = z.string().email().max(200).parse(email);
  const m = z.string().min(10).max(1500).parse(message);
  if (!getIntel(c, id)) throw new Error('record not found');
  c.db.run('INSERT INTO intel_disputes(record_id,email,message,created_at) VALUES(?,?,?,?)', id, e, m, new Date().toISOString());
  audit(c.db, 'public', 'intel.dispute', String(id), {});
}

/** Import: CSV or JSON array. Imported records are always 'pending' until a moderator approves. Returns per-row results. */
export function importIntel(c: Ctx, text: string, format: 'csv' | 'json', actor: { id: number | null; label: string }): { imported: number; rejected: { row: number; error: string }[] } {
  let rows: unknown[];
  if (format === 'json') {
    const j = JSON.parse(text);
    if (!Array.isArray(j)) throw new Error('JSON must be an array of records');
    rows = j;
  } else rows = parseCsv(text);
  if (rows.length > 2000) throw new Error('too many rows (max 2000)');
  let imported = 0;
  const rejected: { row: number; error: string }[] = [];
  rows.forEach((r, i) => {
    try { createIntel(c, r, actor, 'pending'); imported++; } catch (e) {
      rejected.push({ row: i + 1, error: e instanceof z.ZodError ? e.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : String((e as Error).message) });
    }
  });
  audit(c.db, actor.label, 'intel.import', format, { imported, rejected: rejected.length });
  return { imported, rejected };
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cur: string[] = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { cur.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some((x) => x !== '')) rows.push(cur); cur = []; }
    else f += ch;
  }
  cur.push(f); if (cur.some((x) => x !== '')) rows.push(cur);
  const head = rows.shift() ?? [];
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

export const SAMPLE_INTEL: unknown[] = [];
