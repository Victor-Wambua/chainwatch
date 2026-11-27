import type { Ctx } from '../ctx.ts';
import { hashPassword, verifyPassword, passwordProblem, newTotpSecret, verifyTotp } from '../security/password.ts';
import { randHex, sha256, safeEqual, encryptField, decryptField } from '../util.ts';
import { audit } from '../db/audit.ts';
import { z } from 'zod';

export const ROLES = ['user', 'researcher', 'developer', 'org_admin', 'platform_admin'] as const;
export type Role = typeof ROLES[number];
export type Actor = Role | 'visitor';

export const PERMISSIONS = [
  'explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute', 'investigation.own', 'investigation.attach', 'intel.submit',
  'apikey.manage', 'org.users', 'admin.users', 'admin.intel', 'admin.audit', 'source.submit',
] as const;
export type Permission = typeof PERMISSIONS[number];

/** Authorisation matrix (also rendered in docs/SECURITY.md and asserted by tests). */
export const MATRIX: Record<Actor, Permission[]> = {
  visitor: ['explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute'],
  user: ['explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute', 'investigation.own', 'source.submit'],
  researcher: ['explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute', 'investigation.own', 'investigation.attach', 'intel.submit', 'source.submit'],
  developer: ['explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute', 'investigation.own', 'source.submit', 'apikey.manage'],
  org_admin: ['explore', 'quickcheck', 'learn', 'intel.read', 'intel.dispute', 'investigation.own', 'investigation.attach', 'intel.submit', 'source.submit', 'apikey.manage', 'org.users'],
  platform_admin: [...PERMISSIONS],
};
export const can = (role: Actor, p: Permission): boolean => MATRIX[role].includes(p);
export const MFA_REQUIRED: Role[] = ['org_admin', 'platform_admin'];

export interface User { id: number; email: string; role: Role; orgId: number | null; totpEnabled: boolean; disabled: boolean }
const mapUser = (r: any): User => ({ id: r.id, email: r.email, role: r.role, orgId: r.org_id, totpEnabled: !!r.totp_enabled, disabled: !!r.disabled });  

const Email = z.string().trim().toLowerCase().email().max(200);

export async function register(c: Ctx, emailRaw: string, password: string, role: Role = 'user', orgId: number | null = null): Promise<{ user?: User; error?: string }> {
  const e = Email.safeParse(emailRaw);
  if (!e.success) return { error: 'Enter a valid email address.' };
  const prob = passwordProblem(password);
  if (prob) return { error: prob };
  if (c.db.get('SELECT 1 FROM users WHERE email=?', e.data)) return { error: 'An account with that email already exists.' };
  const h = await hashPassword(password);
  const r = c.db.run('INSERT INTO users(email,pass_hash,role,org_id,created_at) VALUES(?,?,?,?,?)', e.data, h, role, orgId, new Date().toISOString());
  audit(c.db, `user:${r.lastId}`, 'user.register', String(r.lastId), { role });
  return { user: getUser(c, r.lastId)! };
}

export function getUser(c: Ctx, id: number): User | null {
  const r = c.db.get('SELECT * FROM users WHERE id=?', id);
  return r ? mapUser(r) : null;
}

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;

export async function login(c: Ctx, emailRaw: string, password: string, now = Date.now()): Promise<{ user?: User; error?: string; locked?: boolean }> {
  const email = emailRaw.trim().toLowerCase();
  const r = c.db.get('SELECT * FROM users WHERE email=?', email);
  const generic = 'Email or password is incorrect.';
  if (!r) { await verifyPassword(password, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA'); return { error: generic }; }
  if (r.locked_until > now) return { error: 'Too many failed attempts. Try again later.', locked: true };
  const ok = await verifyPassword(password, r.pass_hash);
  if (!ok || r.disabled) {
    const fails = r.failed_logins + 1;
    c.db.run('UPDATE users SET failed_logins=?, locked_until=? WHERE id=?', fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? now + LOCK_MS : 0, r.id);
    audit(c.db, `user:${r.id}`, 'auth.login_failed', String(r.id), { fails });
    return { error: generic };
  }
  c.db.run('UPDATE users SET failed_logins=0, locked_until=0 WHERE id=?', r.id);
  return { user: mapUser(r) };
}

export const SESSION_TTL_MS = 8 * 3600_000;

export function createSession(c: Ctx, userId: number, mfaOk: boolean, now = Date.now()): { token: string; csrf: string } {
  const token = randHex(32);
  const csrf = randHex(16);
  c.db.run('INSERT INTO sessions(id_hash,user_id,mfa_ok,csrf,expires_at,created_at) VALUES(?,?,?,?,?,?)', sha256(token), userId, mfaOk ? 1 : 0, csrf, now + SESSION_TTL_MS, now);
  return { token, csrf };
}
export interface Session { user: User; mfaOk: boolean; csrf: string; hash: string }
export function getSession(c: Ctx, token: string | undefined, now = Date.now()): Session | null {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const h = sha256(token);
  const r = c.db.get('SELECT * FROM sessions WHERE id_hash=?', h);
  if (!r || r.expires_at < now) return null;
  const u = getUser(c, r.user_id);
  if (!u || u.disabled) return null;
  return { user: u, mfaOk: !!r.mfa_ok, csrf: r.csrf, hash: h };
}
export const destroySession = (c: Ctx, token: string): void => { c.db.run('DELETE FROM sessions WHERE id_hash=?', sha256(token)); };
export const markMfa = (c: Ctx, hash: string): void => { c.db.run('UPDATE sessions SET mfa_ok=1 WHERE id_hash=?', hash); };

export function beginTotp(c: Ctx, userId: number): string {
  const s = newTotpSecret();
  c.db.run('UPDATE users SET totp_secret=?, totp_enabled=0 WHERE id=?', encryptField(c.cfg.dataKey, s), userId);
  return s;
}
export function confirmTotp(c: Ctx, userId: number, code: string): boolean {
  const r = c.db.get('SELECT totp_secret FROM users WHERE id=?', userId);
  if (!r?.totp_secret || !verifyTotp(decryptField(c.cfg.dataKey, r.totp_secret), code)) return false;
  c.db.run('UPDATE users SET totp_enabled=1 WHERE id=?', userId);
  audit(c.db, `user:${userId}`, 'auth.mfa_enabled', String(userId), {});
  return true;
}
export function checkTotp(c: Ctx, userId: number, code: string): boolean {
  const r = c.db.get('SELECT totp_secret, totp_enabled FROM users WHERE id=?', userId);
  return !!r?.totp_enabled && !!r.totp_secret && verifyTotp(decryptField(c.cfg.dataKey, r.totp_secret), code);
}
export function totpSecretFor(c: Ctx, userId: number): string | null {
  const v = c.db.get<{ totp_secret: string | null }>('SELECT totp_secret FROM users WHERE id=?', userId)?.totp_secret;
  return v ? decryptField(c.cfg.dataKey, v) : null;
}
export async function changePassword(c: Ctx, userId: number, current: string, next: string): Promise<string | null> {
  const r = c.db.get('SELECT pass_hash FROM users WHERE id=?', userId);
  if (!r || !(await verifyPassword(current, r.pass_hash))) return 'Current password is incorrect.';
  const p = passwordProblem(next);
  if (p) return p;
  c.db.run('UPDATE users SET pass_hash=? WHERE id=?', await hashPassword(next), userId);
  c.db.run('DELETE FROM sessions WHERE user_id=?', userId);
  audit(c.db, `user:${userId}`, 'auth.password_changed', String(userId), {});
  return null;
}
export function deleteAccount(c: Ctx, userId: number): void {
  c.db.tx(() => {
    for (const t of ['inv_items', 'inv_files']) c.db.run(`DELETE FROM ${t} WHERE inv_id IN (SELECT id FROM investigations WHERE owner_id=?)`, userId);
    c.db.run('DELETE FROM investigations WHERE owner_id=?', userId);
    c.db.run('DELETE FROM api_usage WHERE key_id IN (SELECT id FROM api_keys WHERE user_id=?)', userId);
    c.db.run('DELETE FROM api_keys WHERE user_id=?', userId);
    c.db.run('DELETE FROM sessions WHERE user_id=?', userId);
    c.db.run('DELETE FROM reviewed_findings WHERE user_id=?', userId);
    c.db.run('DELETE FROM users WHERE id=?', userId);
  });
  audit(c.db, `user:${userId}`, 'user.delete', String(userId), {});
}

// ---------------- API keys ----------------
export interface ApiKey { id: number; userId: number; name: string; prefix: string; scopes: string[]; ratePerMin: number; expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; createdAt: string }
const mapKey = (r: any): ApiKey => ({ id: r.id, userId: r.user_id, name: r.name, prefix: r.prefix, scopes: JSON.parse(r.scopes), ratePerMin: r.rate_per_min, expiresAt: r.expires_at, revokedAt: r.revoked_at, lastUsedAt: r.last_used_at, createdAt: r.created_at });  

export const API_SCOPES = ['read:address', 'read:contract', 'read:tx', 'read:indicators', 'read:reports'] as const;

export function createApiKey(c: Ctx, userId: number, name: string, expiresInDays: number | null): { key: string; record: ApiKey } {
  const nm = z.string().trim().min(3).max(60).parse(name);
  const n = c.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM api_keys WHERE user_id=? AND revoked_at IS NULL', userId)!.n;
  if (n >= 10) throw new Error('key limit reached (10 active keys)');
  const secret = randHex(24);
  const key = `cw_live_${secret}`; // read-only scope only; the prefix does not imply production
  const prefix = key.slice(0, 12);
  const exp = expiresInDays ? new Date(Date.now() + expiresInDays * 86400_000).toISOString() : null;
  const r = c.db.run('INSERT INTO api_keys(user_id,name,prefix,key_hash,scopes,rate_per_min,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)', userId, nm, prefix, sha256(key), JSON.stringify(API_SCOPES), c.cfg.apiDefaultPerMinute, exp, new Date().toISOString());
  audit(c.db, `user:${userId}`, 'apikey.create', String(r.lastId), { prefix });
  return { key, record: mapKey(c.db.get('SELECT * FROM api_keys WHERE id=?', r.lastId)) };
}
export const listApiKeys = (c: Ctx, userId: number): ApiKey[] => c.db.all('SELECT * FROM api_keys WHERE user_id=? ORDER BY id DESC', userId).map(mapKey);
export function revokeApiKey(c: Ctx, userId: number, id: number): boolean {
  const r = c.db.run('UPDATE api_keys SET revoked_at=? WHERE id=? AND user_id=? AND revoked_at IS NULL', new Date().toISOString(), id, userId);
  if (r.changes) audit(c.db, `user:${userId}`, 'apikey.revoke', String(id), {});
  return r.changes > 0;
}
export function authApiKey(c: Ctx, presented: string | undefined, now = Date.now()): ApiKey | null {
  if (!presented || !/^cw_live_[0-9a-f]{48}$/.test(presented)) return null;
  const r = c.db.get('SELECT * FROM api_keys WHERE key_hash=?', sha256(presented));
  if (!r) return null;
  const k = mapKey(r);
  if (k.revokedAt || (k.expiresAt && Date.parse(k.expiresAt) < now)) return null;
  if (!safeEqual(sha256(presented), r.key_hash)) return null;
  const u = getUser(c, k.userId);
  if (!u || u.disabled) return null;
  return k;
}
export function recordUsage(c: Ctx, keyId: number, limited: boolean): void {
  const day = new Date().toISOString().slice(0, 10);
  c.db.run('INSERT INTO api_usage(key_id,day,requests,limited) VALUES(?,?,?,?) ON CONFLICT(key_id,day) DO UPDATE SET requests=requests+1, limited=limited+?', keyId, day, 1, limited ? 1 : 0, limited ? 1 : 0);
  c.db.run('UPDATE api_keys SET last_used_at=? WHERE id=?', new Date().toISOString(), keyId);
}
export const usageFor = (c: Ctx, keyIds: number[]): { key_id: number; day: string; requests: number; limited: number }[] =>
  keyIds.length === 0 ? [] : (c.db.all(`SELECT * FROM api_usage WHERE key_id IN (${keyIds.map(() => '?').join(',')}) ORDER BY day DESC LIMIT 60`, ...keyIds) as never);
