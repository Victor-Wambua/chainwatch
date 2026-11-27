import { esc } from '../util.ts';
import { csrfField } from './layout.ts';
import type { User } from '../services/auth.ts';
import { ROLES, MATRIX, PERMISSIONS } from '../services/auth.ts';
import type { IntelRow } from '../services/intel.ts';
import { RTYPE_LABEL, statusPill } from './layout.ts';

const err = (e?: string): string => (e ? `<div class="err" role="alert">${esc(e)}</div>` : '');

export function signIn(csrf: string, e?: string, email = ''): string {
  return `<div class="wide"><h1>Sign in</h1><p class="sub">ChainWatch never asks for wallet keys or seed phrases. Your account only stores an email and a password hash.</p>
<form method="post" action="/signin" novalidate style="max-width:420px">${csrfField(csrf)}
<div class="field"><label for="se">Email</label><input id="se" name="email" type="email" autocomplete="username" required maxlength="200" value="${esc(email)}"></div>
<div class="field"><label for="sp">Password</label><input id="sp" name="password" type="password" autocomplete="current-password" required maxlength="200"></div>${err(e)}
<button class="btn pri" type="submit">Sign in</button> <a href="/signup">Create an account</a></form></div>`;
}
export function signUp(csrf: string, e?: string, email = ''): string {
  return `<div class="wide"><h1>Create an account</h1><p class="sub">Registered users can save investigations. Researcher, developer and admin roles are granted by an administrator.</p>
<form method="post" action="/signup" novalidate style="max-width:420px">${csrfField(csrf)}
<div class="field"><label for="ue">Email</label><input id="ue" name="email" type="email" autocomplete="username" required maxlength="200" value="${esc(email)}"></div>
<div class="field"><label for="up">Password (12+ characters)</label><input id="up" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></div>
<div class="field"><label for="up2">Repeat password</label><input id="up2" name="password2" type="password" autocomplete="new-password" required maxlength="200"></div>${err(e)}
<button class="btn pri" type="submit">Create account</button> <a href="/signin">I already have an account</a></form></div>`;
}
export function mfaVerify(csrf: string, e?: string): string {
  return `<div class="wide"><h1>Two-step verification</h1><form method="post" action="/mfa" style="max-width:360px">${csrfField(csrf)}<div class="field"><label for="mc">6-digit code from your authenticator app</label><input id="mc" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div>${err(e)}<button class="btn pri" type="submit">Verify</button></form></div>`;
}
export function mfaEnrol(csrf: string, secret: string, uri: string, e?: string, required = false): string {
  return `<div class="wide"><h1>Set up two-step verification</h1>${required ? '<div class="note">Your role requires two-step verification before you can use privileged pages.</div>' : ''}
<p>Add this secret to an authenticator app (time-based, 6 digits, 30 seconds), then enter the code to confirm.</p><dl class="kv"><dt>Secret</dt><dd class="addr" id="totp-secret">${esc(secret)}</dd><dt>otpauth URI</dt><dd class="addr">${esc(uri)}</dd></dl>
<form method="post" action="/mfa/enrol" style="max-width:360px">${csrfField(csrf)}<div class="field"><label for="mc">Code</label><input id="mc" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></div>${err(e)}<button class="btn pri" type="submit">Confirm</button></form></div>`;
}

export function settings(u: User, csrf: string, e?: string, ok?: string): string {
  return `<h1>Settings</h1>${ok ? `<div class="flash" role="status">${esc(ok)}</div>` : ''}${e ? `<div class="flash bad" role="alert">${esc(e)}</div>` : ''}
<div class="grid g2"><div class="card"><h2>Profile</h2><dl class="kv"><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Role</dt><dd>${esc(u.role)}</dd><dt>Two-step verification</dt><dd>${u.totpEnabled ? 'on' : 'off'} ${u.totpEnabled ? '' : '<a href="/mfa/enrol">Set up</a>'}</dd></dl></div>
<div class="card"><h2>Change password</h2><form method="post" action="/settings/password">${csrfField(csrf)}<div class="field"><label for="cp">Current password</label><input id="cp" name="current" type="password" autocomplete="current-password" required></div><div class="field"><label for="np">New password (12+)</label><input id="np" name="password" type="password" autocomplete="new-password" required minlength="12"></div><button class="btn" type="submit">Change password</button></form><p class="hint">Changing the password signs out all sessions.</p></div>
<div class="card"><h2>Your data</h2><p><a class="btn" href="/settings/export">Download my investigations (JSON)</a></p></div>
<div class="card"><h2>Delete account</h2><form method="post" action="/settings/delete">${csrfField(csrf)}<div class="field"><label for="dc">Type DELETE to confirm</label><input id="dc" name="confirm" autocomplete="off"></div><button class="btn dng" type="submit">Delete account and data</button></form><p class="hint">Removes your account, investigations, files and API keys. Audit entries keep only an opaque id.</p></div></div>`;
}

export function adminTabs(current: string, canIntel: boolean, canUsers: boolean, canAudit: boolean): string {
  const t = [['users', 'Users', canUsers], ['intel', 'Intel moderation', canIntel], ['audit', 'Audit log', canAudit], ['config', 'Config', canAudit]] as const;
  return `<nav class="tabs" aria-label="Admin">${t.filter((x) => x[2]).map(([k, l]) => `<a href="/admin/${k}"${k === current ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}

export function adminUsers(users: User[], me: User, csrf: string, tabs: string, flash?: string): string {
  const roles = me.role === 'platform_admin' ? ROLES : (['user', 'researcher', 'developer'] as const);
  return `<h1>Users</h1>${tabs}${flash ? `<div class="flash" role="status">${esc(flash)}</div>` : ''}<div class="tw"><table class="stack"><thead><tr><th>Email</th><th>Role</th><th>MFA</th><th>Status</th><th>Actions</th></tr></thead><tbody>${users.map((u) => `<tr><td data-l="Email">${esc(u.email)}</td><td data-l="Role">${esc(u.role)}</td><td data-l="MFA">${u.totpEnabled ? 'on' : 'off'}</td><td data-l="Status">${u.disabled ? 'disabled' : 'active'}</td><td data-l="Actions">${u.id === me.id ? '(you)' : `<form method="post" action="/admin/users/${u.id}" class="formrow">${csrfField(csrf)}<select name="role" aria-label="Role for ${esc(u.email)}">${roles.map((r) => `<option${r === u.role ? ' selected' : ''}>${r}</option>`).join('')}</select><select name="disabled" aria-label="Status"><option value="0"${u.disabled ? '' : ' selected'}>active</option><option value="1"${u.disabled ? ' selected' : ''}>disabled</option></select><button class="btn sm" type="submit">Save</button></form>`}</td></tr>`).join('')}</tbody></table></div>`;
}

export function adminIntel(rows: IntelRow[], pending: IntelRow[], csrf: string, tabs: string, importResult?: string): string {
  const row = (r: IntelRow): string => `<tr><td data-l="Record"><a href="/admin/intel/${r.id}">#${r.id}</a> ${esc(r.title)}<br><span class="hint">${esc(r.subject)} &middot; ${esc(RTYPE_LABEL[r.rtype] ?? r.rtype)} &middot; ${esc(r.sourceName)} &middot; ${esc(r.dataClass)}</span></td><td data-l="Status">${statusPill(r.status)} <span class="hint">${esc(r.reviewState)}</span></td><td data-l="Change"><form method="post" action="/admin/intel/${r.id}" class="formrow">${csrfField(csrf)}<select name="status" aria-label="Status"><option value="">(status)</option>${['active', 'disputed', 'retracted', 'expired'].map((s) => `<option>${s}</option>`).join('')}</select><select name="review" aria-label="Review"><option value="">(review)</option><option>approved</option><option>rejected</option><option>pending</option></select><input name="reason" placeholder="reason (required)" required minlength="5" aria-label="Reason"><button class="btn sm" type="submit">Apply</button></form></td></tr>`;
  return `<h1>Intel moderation</h1>${tabs}${importResult ? `<div class="flash" role="status">${esc(importResult)}</div>` : ''}
<div class="card"><h2>Import (CSV or JSON)</h2><form method="post" action="/admin/intel/import" enctype="multipart/form-data"><div class="field"><label for="imf">File (.csv or .json, up to 1 MB). Imported records start as pending.</label><input id="imf" type="file" name="file" accept=".csv,.json" required></div><button class="btn" type="submit">Import</button></form><p class="hint">Columns: rtype, subject, title, summary, source_name, source_url, evidence_url, evidence_note, confidence, status, data_class, as_of. Every record needs a source/evidence link or note.</p></div>
<h2 style="margin-top:12px">Pending review (${pending.length})</h2><div class="tw"><table class="stack"><thead><tr><th>Record</th><th>State</th><th>Change</th></tr></thead><tbody>${pending.map(row).join('') || '<tr><td colspan="3">None.</td></tr>'}</tbody></table></div>
<h2>Approved / other (${rows.length})</h2><div class="tw"><table class="stack"><thead><tr><th>Record</th><th>State</th><th>Change</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`;
}

export function adminAudit(rows: { seq: number; ts: string; actor: string; action: string; target: string; hash: string }[], chain: { ok: boolean; entries: number; brokenAt?: number }, tabs: string): string {
  return `<h1>Audit log</h1>${tabs}<div class="${chain.ok ? 'flash' : 'flash bad'}" role="status">Hash chain ${chain.ok ? 'verified' : `BROKEN at entry ${chain.brokenAt}`}: ${chain.entries} entries.</div>
<div class="tw"><table class="stack"><thead><tr><th>#</th><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Hash</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-l="#">${r.seq}</td><td data-l="Time">${esc(r.ts.slice(0, 19))}</td><td data-l="Actor">${esc(r.actor)}</td><td data-l="Action">${esc(r.action)}</td><td data-l="Target">${esc(r.target)}</td><td data-l="Hash" class="addr">${esc(r.hash.slice(0, 12))}</td></tr>`).join('')}</tbody></table></div>`;
}

export function adminConfig(cfg: Record<string, string | number | boolean>, tabs: string): string {
  return `<h1>Effective configuration</h1>${tabs}<table class="kvtable"><tbody>${Object.entries(cfg).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="addr">${esc(String(v))}</td></tr>`).join('')}</tbody></table><p class="hint">Secrets are never shown.</p>
<h2>Authorisation matrix</h2><div class="tw"><table><thead><tr><th>Permission</th>${Object.keys(MATRIX).map((r) => `<th>${esc(r)}</th>`).join('')}</tr></thead><tbody>${PERMISSIONS.map((p) => `<tr><td>${esc(p)}</td>${(Object.keys(MATRIX) as (keyof typeof MATRIX)[]).map((r) => `<td>${MATRIX[r].includes(p) ? 'yes' : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function more(role: string): string {
  return `<h1>More</h1><ul class="tl-list"><li><a href="/developers">Developers</a></li><li><a href="/learn">Learn</a></li>${role === 'visitor' ? '<li><a href="/signin">Sign in</a></li>' : '<li><a href="/settings">Settings</a></li>'}<li><a href="/investigations">Investigations</a></li></ul>`;
}
