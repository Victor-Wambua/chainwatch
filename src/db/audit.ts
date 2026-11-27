import type { Db } from './index.ts';
import { sha256, canonical } from '../util.ts';

const GENESIS = '0'.repeat(64);

/** Append-only, hash-chained audit log. Details must never contain secrets (keys, seeds, passwords, tokens). */
export function audit(db: Db, actor: string, action: string, target: string, detail: Record<string, unknown> = {}): void {
  db.tx(() => {
    const last = db.get<{ hash: string }>('SELECT hash FROM audit_log ORDER BY seq DESC LIMIT 1');
    const prev = last?.hash ?? GENESIS;
    const ts = new Date().toISOString();
    const d = canonical(detail);
    const hash = sha256(`${prev}|${ts}|${actor}|${action}|${target}|${d}`);
    db.run('INSERT INTO audit_log(ts,actor,action,target,detail,prev_hash,hash) VALUES(?,?,?,?,?,?,?)', ts, actor, action, target, d, prev, hash);
  });
}

export function verifyAuditChain(db: Db): { ok: boolean; entries: number; brokenAt?: number } {
  const rows = db.all<{ seq: number; ts: string; actor: string; action: string; target: string; detail: string; prev_hash: string; hash: string }>('SELECT * FROM audit_log ORDER BY seq ASC');
  let prev = GENESIS;
  for (const r of rows) {
    const want = sha256(`${prev}|${r.ts}|${r.actor}|${r.action}|${r.target}|${r.detail}`);
    if (r.prev_hash !== prev || r.hash !== want) return { ok: false, entries: rows.length, brokenAt: r.seq };
    prev = r.hash;
  }
  return { ok: true, entries: rows.length };
}
