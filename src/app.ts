import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { readFileSync } from 'node:fs';
import type { Ctx } from './ctx.ts';
import { RateLimiter } from './security/ratelimit.ts';
import { scanFields, SECRET_WARNING, detectSecret } from './security/keyguard.ts';
import { esc, hmac, randHex, isAddress, isTxHash, validChecksum, normAddr, sha256, canonical } from './util.ts';
import * as auth from './services/auth.ts';
import { can, MFA_REQUIRED, type Actor, type User } from './services/auth.ts';
import { layout, type PageCtx } from './web/layout.ts';
import * as V from './web/views.ts';
import * as V2 from './web/views2.ts';
import { addressSummary, addressTxs, addressTransfers, counterparties, holders as getHolders, getTx, networkActivity, readToken } from './services/chain.ts';
import { buildContractReport, submitSource, latestSource, type ContractReport } from './services/contract.ts';
import { traceFunds, TRACE_DEFAULTS } from './services/trace.ts';
import * as intel from './services/intel.ts';
import * as inv from './services/investigations.ts';
import { audit, verifyAuditChain } from './db/audit.ts';
import { apiRoutes } from './api/v1.ts';
import { otpauthUri } from './security/password.ts';
import { z } from 'zod';

export type Logger = (line: Record<string, unknown>) => void;
interface Vars { sess: auth.Session | null; role: Actor; user: User | null; csrf: string; ip: string; flash: PageCtx['flash'] }

const STATIC: Record<string, [string, string]> = {
  '/static/app.css': ['public/app.css', 'text/css; charset=utf-8'], '/static/tokens.css': ['public/tokens.css', 'text/css; charset=utf-8'],
  '/static/app.js': ['public/app.js', 'text/javascript; charset=utf-8'], '/static/logo.svg': ['public/logo.svg', 'image/svg+xml'],
};
const ROOT = new URL('../', import.meta.url);

export function createApp(ctx: Ctx, opts: { log?: Logger; limiter?: RateLimiter } = {}): Hono<{ Variables: Vars }> {
  const app = new Hono<{ Variables: Vars }>();
  const limiter = opts.limiter ?? new RateLimiter();
  const log: Logger = opts.log ?? ((l) => { if (ctx.cfg.env !== 'test') console.log(JSON.stringify(l)); });
  const cfg = ctx.cfg;
  const synthetic = !cfg.rpcUrl;

  app.use('*', secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], formAction: ["'self'"], frameAncestors: ["'none'"], baseUri: ["'self'"], objectSrc: ["'none'"] },
    referrerPolicy: 'no-referrer', xFrameOptions: 'DENY', xContentTypeOptions: 'nosniff',
    strictTransportSecurity: cfg.secureCookies ? 'max-age=31536000; includeSubDomains' : false,
    permissionsPolicy: { camera: [], microphone: [], geolocation: [], payment: [] },
  }));

  // logging: method, path (no query string, no body), status, duration only
  app.use('*', async (c, next) => {
    const t = Date.now();
    await next();
    log({ t: new Date().toISOString(), method: c.req.method, path: c.req.path.replace(/0x[0-9a-fA-F]{40,64}/g, '0x…'), status: c.res.status, ms: Date.now() - t });
  });

  const clientIp = (c: Context): string => {
    if (cfg.trustProxy) { const xf = c.req.header('x-forwarded-for'); if (xf) return xf.split(',')[0].trim().slice(0, 64); }
    const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
    return env?.incoming?.socket?.remoteAddress ?? '127.0.0.1';
  };

  // ---------- health (before limits) ----------
  app.get('/healthz', async (c) => {
    const dbOk = ((): boolean => { try { return ctx.db.get<{ ok: number }>('SELECT 1 AS ok')?.ok === 1; } catch { return false; } })();
    const body: Record<string, unknown> = { status: dbOk ? 'ok' : 'degraded', db: dbOk, chain: { mode: synthetic ? 'synthetic-fixture' : 'rpc', chainId: cfg.chainId }, version: '0.1.0' };
    if (c.req.query('deep') === '1') { try { body.head = await ctx.rpc.blockNumber(); } catch { body.status = 'degraded'; body.head = null; } }
    return c.json(body, dbOk ? 200 : 503);
  });

  app.get('/static/:f', (c) => {
    const e = STATIC[c.req.path];
    if (!e) return c.notFound();
    return c.body(readFileSync(new URL(e[0], ROOT)), 200, { 'content-type': e[1], 'cache-control': 'public, max-age=300' });
  });

  // ---------- API (own auth, own limits) ----------
  app.route('/v1', apiRoutes(ctx, limiter) as unknown as Hono<{ Variables: Vars }>);

  app.all('/v1/*', (c) => (c.req.method === 'GET' || c.req.method === 'HEAD'
    ? c.json({ error: { code: 'not_found', message: 'Unknown endpoint.' } }, 404)
    : c.json({ error: { code: 'method_not_allowed', message: 'The ChainWatch API is read-only: only GET is supported.' } }, 405, { Allow: 'GET' })));

  // ---------- session, csrf, rate limit for HTML ----------
  app.use('*', async (c, next) => {
    const ip = clientIp(c);
    c.set('ip', ip);
    const lim = limiter.hit(`ip:${ip}`, cfg.anonPerMinute, 60_000);
    if (!lim.allowed) return c.text('Too many requests. Slow down and retry shortly.', 429, { 'Retry-After': String(lim.resetSec) });
    const sess = auth.getSession(ctx, getCookie(c, 'cw_sid'));
    c.set('sess', sess);
    const needs = sess ? (MFA_REQUIRED.includes(sess.user.role) || sess.user.totpEnabled) : false;
    const full = sess && (!needs || sess.mfaOk);
    c.set('user', sess ? sess.user : null);
    c.set('role', full && sess ? sess.user.role : 'visitor');
    let ck = getCookie(c, 'cw_csrf');
    if (!ck || !/^[0-9a-f]{32}$/.test(ck)) { ck = randHex(16); setCookie(c, 'cw_csrf', ck, { httpOnly: true, sameSite: 'Lax', path: '/', secure: cfg.secureCookies }); }
    c.set('csrf', hmac(cfg.sessionSecret, ck));
    c.set('flash', null);
    await next();
  });

  // body size limits are applied before any body is parsed
  app.use('*', async (c, next) => {
    const p = c.req.path;
    const max = /^\/report\/[^/]+\/source$/.test(p) ? cfg.maxSourceBytes + 20_000 : /^\/investigations\/\d+\/files$/.test(p) ? cfg.maxUploadBytes + 100_000 : p === '/admin/intel/import' ? cfg.maxImportBytes + 50_000 : 64_000;
    return bodyLimit({ maxSize: max, onError: (cc) => cc.text('Payload too large.', 413) })(c, next);
  });

  // CSRF for every unsafe method on HTML routes
  app.use('*', async (c, next) => {
    if (c.req.method === 'POST') {
      const ct = c.req.header('content-type') ?? '';
      let tok = c.req.query('_csrf') ?? '';
      if (!tok && !ct.startsWith('multipart/')) {
        const body = await c.req.parseBody().catch(() => ({}));
        tok = String((body as Record<string, unknown>)._csrf ?? '');
      }
      if (!tok || tok !== c.get('csrf')) return c.text('Invalid or missing CSRF token. Reload the page and try again.', 403);
    }
    return next();
  });

  const page = (c: Context<{ Variables: Vars }>, route: string, title: string, body: string, status: 200 | 400 | 403 | 404 | 422 | 429 | 500 = 200): Response => {
    const p: PageCtx = { title, route, role: c.get('role'), email: c.get('user')?.email ?? null, csrf: c.get('csrf'), networkLabel: cfg.networkName, chainId: cfg.chainId, synthetic, paid: cfg.paidFeatures, flash: c.get('flash') };
    return c.html(layout(p, body), status);
  };

  const form = async (c: Context<{ Variables: Vars }>, txHashFields: string[] = []): Promise<{ fields: Record<string, string | File>; secret: boolean }> => {
    const raw = await c.req.parseBody();
    const secret = !!scanFields(Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string')), { txHashFields });
    return { fields: raw, secret };
  };
  const secretPage = (c: Context<{ Variables: Vars }>): Response => page(c, 'home', 'Not accepted', V.secretRejected(SECRET_WARNING), 400);
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');

  const need = (c: Context<{ Variables: Vars }>, p: auth.Permission): Response | null => {
    if (can(c.get('role'), p)) return null;
    const u = c.get('user');
    if (u && c.get('role') === 'visitor') return c.redirect(u.totpEnabled ? '/mfa' : '/mfa/enrol', 303);
    if (!u) return c.redirect('/signin', 303);
    return page(c, 'home', 'Forbidden', V.errorPage('Not permitted', 'Your role does not allow this action.'), 403);
  };
  const flash = (c: Context<{ Variables: Vars }>, kind: 'ok' | 'bad', text: string): void => { c.set('flash', { kind, text }); };

  const decimalsMap = async (rows: { token: string }[]): Promise<{ dec: (t: string) => number; sym: (t: string) => string }> => {
    const m = new Map<string, { d: number; s: string }>();
    for (const t of new Set(rows.map((r) => r.token))) { const i = await readToken(ctx, t, 'latest'); m.set(t, { d: i?.decimals ?? 18, s: i?.symbol ?? '' }); }
    return { dec: (t) => m.get(t)?.d ?? 18, sym: (t) => m.get(t)?.s ?? '' };
  };

  // ---------- pages ----------
  app.get('/', async (c) => {
    const fx = (ctx.rpc as unknown as { transportData?: () => { data?: { contracts: Record<string, { address: string; label: string; token?: unknown }> } } }).transportData?.()?.data;
    const sample = synthetic && fx ? ['plain', 'mint', 'open', 'unverified'].map((k) => ({ token: fx.contracts[k].address, label: fx.contracts[k].label })) : [];
    return page(c, 'home', 'Search', V.home({ activity: networkActivity(ctx), syn: synthetic, sample, csrf: c.get('csrf') }));
  });

  app.post('/search', async (c) => {
    const { fields, secret } = await form(c, ['q']);
    if (secret) return secretPage(c);
    const q = str(fields.q).trim();
    if (!q) return page(c, 'home', 'Search', V.errorPage('Enter something to look up', 'Paste an address (0x + 40 hex) or a transaction hash (0x + 64 hex).'), 422);
    if (isAddress(q)) {
      if (!validChecksum(q)) return page(c, 'home', 'Search', V.errorPage('Checksum does not match', 'This mixed-case address fails its checksum, so it may contain a typo. Copy it again.'), 422);
      return c.redirect(`/address/${normAddr(q)}`, 303);
    }
    if (isTxHash(q)) return c.redirect(`/tx/${q.toLowerCase()}`, 303);
    return page(c, 'home', 'Search', V.errorPage('Not a valid address or hash', 'An address is 0x followed by 40 hex characters; a transaction hash is 0x followed by 64.'), 422);
  });

  // quick check
  const quickSamples = (): { token: string; label: string }[] => {
    const fx = (ctx.rpc as unknown as { transportData?: () => { data?: { contracts: Record<string, { address: string; label: string }> } } }).transportData?.()?.data;
    return synthetic && fx ? ['plain', 'mint', 'open', 'unverified'].map((k) => ({ token: fx.contracts[k].address, label: fx.contracts[k].label })) : [];
  };
  app.get('/quick', (c) => page(c, 'quick', 'Quick check', V.quickForm(c.get('csrf'), undefined, quickSamples())));
  app.post('/quick', async (c) => {
    const { fields, secret } = await form(c);
    if (secret) return secretPage(c);
    const q = str(fields.q).trim();
    if (!q) return page(c, 'quick', 'Quick check', V.quickForm(c.get('csrf'), 'Paste a token contract address.'), 422);
    if (!isAddress(q)) return page(c, 'quick', 'Quick check', V.quickForm(c.get('csrf'), q.startsWith('0x') && q.length < 42 ? 'That address looks incomplete: it needs 0x and 40 characters.' : 'That is not a valid address.'), 422);
    if (!validChecksum(q)) return page(c, 'quick', 'Quick check', V.quickForm(c.get('csrf'), 'Address checksum does not match. Copy it again.'), 422);
    return c.redirect(`/quick/${normAddr(q)}`, 303);
  });
  app.get('/quick/:a', async (c) => {
    const a = c.req.param('a');
    if (!isAddress(a)) return page(c, 'quick', 'Quick check', V.quickForm(c.get('csrf'), 'That is not a valid address.'), 422);
    const lim = limiter.hit(`quick:${c.get('ip')}`, cfg.quickCheckPerHour, 3_600_000);
    if (!lim.allowed) return page(c, 'quick', 'Quick check', `<div class="qc"><h1>Check limit reached</h1><div class="note" role="alert">The free quick check allows ${cfg.quickCheckPerHour} checks per hour. Try again in about ${Math.ceil(lim.resetSec / 60)} minutes, or sign in to use the full reports.</div></div>`, 429);
    const rep = await buildContractReport(ctx, a);
    return page(c, 'quick', 'Quick check result', V.quickResult(rep, !rep.isContract));
  });

  const latestSourceOf = (a: string): boolean => {
    const r = latestSource(ctx, a);
    return !!r && (r.verification === 'verified_full' || r.verification === 'verified_partial');
  };

  // address
  app.get('/address/:a', async (c) => {
    const a = c.req.param('a');
    if (!isAddress(a)) return page(c, 'home', 'Address', V.errorPage('Not a valid address', 'Expected 0x followed by 40 hex characters.'), 422);
    const addr = normAddr(a);
    const tab = ['overview', 'activity', 'transfers', 'counterparties', 'flow', 'labels'].includes(c.req.query('tab') ?? '') ? c.req.query('tab')! : 'overview';
    const sum = await addressSummary(ctx, addr);
    const rep = sum.kind === 'contract' || intel.intelForSubject(ctx, addr).length ? await buildContractReport(ctx, addr, sum.blockHeight) : null;
    const txs = addressTxs(ctx, addr, sum.blockHeight, 50);
    const transfers = addressTransfers(ctx, addr, sum.blockHeight, 50);
    const dm = await decimalsMap(transfers.rows);
    const dir = c.req.query('dir') === 'backward' ? 'backward' : 'forward';
    const asset = c.req.query('asset') && (isAddress(c.req.query('asset')!) || c.req.query('asset') === 'native') ? c.req.query('asset')!.toLowerCase() : 'native';
    const depth = Math.max(1, Math.min(8, Number(c.req.query('depth')) || TRACE_DEFAULTS.maxDepth));
    const view = c.req.query('view') === 'table' ? 'table' : 'graph';
    const trace = tab === 'flow' && c.req.query('dir') ? traceFunds(ctx, addr, { direction: dir, asset, maxDepth: depth, upTo: sum.blockHeight }) : null;
    const traceInfo: V.NodeInfo = new Map();
    if (trace) for (const n of trace.nodes) { const code = await ctx.rpc.getCode(n.address, sum.blockHeight); const isC = code !== '0x'; traceInfo.set(n.address, { contract: isC, unverified: isC && !latestSourceOf(n.address) }); }
    const invs = c.get('user') ? inv.listInvestigations(ctx, c.get('user')!.id).map((i) => ({ id: i.id, title: i.title })) : [];
    return page(c, 'home', `Address ${addr.slice(0, 10)}`, V.addressPage({
      sum, tab, rep, txs, transfers, cps: counterparties(ctx, addr, sum.blockHeight), intel: intel.listIntel(ctx, { q: addr }, 50).filter((r) => r.subject === addr), syn: synthetic,
      decimalsOf: dm.dec, symbolOf: dm.sym, csrf: c.get('csrf'), canInvestigate: !!c.get('user'), invs, trace, traceForm: { dir, asset, depth }, view, traceInfo,
    }));
  });

  app.get('/token/:a', async (c) => {
    const a = c.req.param('a');
    if (!isAddress(a)) return page(c, 'home', 'Token', V.errorPage('Not a valid address', 'Expected 0x followed by 40 hex characters.'), 422);
    const rep = await buildContractReport(ctx, a);
    if (!rep.token) return c.redirect(`/address/${normAddr(a)}`, 303);
    return page(c, 'home', `Token ${rep.token.symbol ?? ''}`, V.tokenPage({ rep, holders: rep.holders ?? getHolders(ctx, a, rep.blockHeight), syn: synthetic }));
  });

  // report
  const reportData = async (c: Context<{ Variables: Vars }>, a: string): Promise<ContractReport> => buildContractReport(ctx, a);
  app.get('/report/:a', async (c) => {
    const a = c.req.param('a');
    if (!isAddress(a)) return page(c, 'home', 'Report', V.errorPage('Not a valid address', 'Expected 0x followed by 40 hex characters.'), 422);
    const rep = await reportData(c, a);
    const u = c.get('user');
    const invs = u ? inv.listInvestigations(ctx, u.id).map((i) => ({ id: i.id, title: i.title })) : [];
    const reviewed = new Set<string>(u ? ctx.db.all<{ rule_id: string }>('SELECT rule_id FROM reviewed_findings WHERE user_id=? AND address=?', u.id, normAddr(a)).map((r) => r.rule_id) : []);
    const sev = ['critical', 'high', 'medium', 'low', 'info'].includes(c.req.query('sev') ?? '') ? c.req.query('sev')! : 'all';
    const conf = ['high', 'medium', 'low'].includes(c.req.query('conf') ?? '') ? c.req.query('conf')! : 'all';
    if (flashQ(c)) flash(c, flashQ(c)!.kind, flashQ(c)!.text);
    return page(c, 'home', `Report ${normAddr(a).slice(0, 10)}`, V.reportPage({ rep, sev, conf, syn: synthetic, csrf: c.get('csrf'), user: !!u && c.get('role') !== 'visitor', canSource: can(c.get('role'), 'source.submit'), invs, reviewed, maxSource: cfg.maxSourceBytes }));
  });
  app.get('/report/:a/json', async (c) => {
    const a = c.req.param('a');
    if (!isAddress(a)) return c.json({ error: 'invalid address' }, 422);
    const b = c.req.query('block');
    const rep = await buildContractReport(ctx, a, b && /^\d{1,9}$/.test(b) ? Number(b) : undefined);
    return c.body(JSON.stringify(JSON.parse(canonical(rep)), null, 2) + '\n', 200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="chainwatch-report-${rep.address.slice(0, 10)}-b${rep.blockHeight}.json"` });
  });
  app.post('/report/:a/source', async (c) => {
    const d = need(c, 'source.submit'); if (d) return d;
    const a = c.req.param('a');
    if (!isAddress(a)) return c.text('invalid address', 422);
    const { fields } = await form(c);
    const source = str(fields.source);
    // Source code legitimately contains hex literals; only reject if it looks like a pasted secret on its own.
    if (detectSecret(source.length < 400 ? source : '') ) return secretPage(c);
    if (!source.trim()) return c.redirect(`/report/${a}?m=nosource`, 303);
    const runs = Math.max(1, Math.min(100000, Number(fields.runs) || 200));
    try {
      const row = await submitSource(ctx, a, source, { userId: c.get('user')!.id, origin: 'user-submitted', optimize: str(fields.optimize) === '1', runs });
      audit(ctx.db, `user:${c.get('user')!.id}`, 'source.submit', normAddr(a), { status: row.verification, bytes: source.length });
      return c.redirect(`/report/${a}?m=src-${row.verification}`, 303);
    } catch { return c.redirect(`/report/${a}?m=err`, 303); }
  });
  app.post('/report/:a/review', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const { fields } = await form(c);
    const rule = str(fields.rule).slice(0, 60);
    const u = c.get('user')!;
    const a = normAddr(c.req.param('a'));
    if (ctx.db.get('SELECT 1 FROM reviewed_findings WHERE user_id=? AND address=? AND rule_id=?', u.id, a, rule)) ctx.db.run('DELETE FROM reviewed_findings WHERE user_id=? AND address=? AND rule_id=?', u.id, a, rule);
    else ctx.db.run('INSERT INTO reviewed_findings(user_id,address,rule_id) VALUES(?,?,?)', u.id, a, rule);
    return c.redirect(`/report/${a}`, 303);
  });
  app.post('/report/:a/save', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const { fields } = await form(c);
    const u = c.get('user')!;
    const i = inv.getInvestigation(ctx, Number(fields.inv), u.id);
    if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Investigation not found', 'You can only add to your own investigations.'), 404);
    const rep = await buildContractReport(ctx, c.req.param('a'));
    const snap = { address: rep.address, verdict: rep.verdict, counts: rep.counts, verification: rep.verification.status, indicators: rep.indicators.map((x) => ({ id: x.id, level: x.level, title: x.title, origin: x.origin, counted: x.counted, evidence: x.evidence })), findings: (rep.analysis?.findings ?? []).map((f) => ({ ruleId: f.ruleId, severity: f.severity, confidence: f.confidence, line: f.line, fn: f.fn })), stamp: rep.stamp };
    inv.addItem(ctx, i, { kind: 'contract-report', ref: rep.address, title: `Contract report ${rep.token?.symbol ?? rep.address.slice(0, 10)}: ${rep.verdict} risk indicators observed`, snapshot: snap, blockHeight: rep.blockHeight });
    return c.redirect(`/investigations/${i.id}`, 303);
  });

  // tx
  app.get('/tx/:h', async (c) => {
    const h = c.req.param('h');
    if (!isTxHash(h)) return page(c, 'home', 'Transaction', V.errorPage('Not a valid transaction hash', 'Expected 0x followed by 64 hex characters.'), 422);
    const t = await getTx(ctx, h);
    if (!t) return page(c, 'home', 'Transaction', V.errorPage('Transaction not found', 'The provider does not know this hash on the configured network, or it is not in the local index.'), 404);
    const dm = await decimalsMap(t.transfers);
    return page(c, 'home', `Tx ${h.slice(0, 10)}`, V.txPage({ ...t, decimalsOf: dm.dec, symbolOf: dm.sym, syn: synthetic }));
  });

  // intel
  app.get('/intel', (c) => {
    const f = { q: c.req.query('q') ?? '', rtype: c.req.query('rtype') ?? '', status: c.req.query('status') ?? '', confidence: c.req.query('confidence') ?? '' };
    return page(c, 'intel', 'Threat intelligence', V.intelList(intel.listIntel(ctx, f), f, synthetic));
  });
  app.get('/intel/:id', (c) => {
    const r = intel.getIntel(ctx, Number(c.req.param('id')));
    if (!r) return page(c, 'intel', 'Not found', V.errorPage('Record not found', 'No such record.'), 404);
    return page(c, 'intel', r.title, V.intelDetail(r, c.get('csrf'), c.req.query('d') === '1'));
  });
  app.post('/intel/:id/dispute', async (c) => {
    const { fields, secret } = await form(c);
    if (secret) return secretPage(c);
    try { intel.addDispute(ctx, Number(c.req.param('id')), str(fields.email), str(fields.message)); } catch { return page(c, 'intel', 'Dispute', V.errorPage('Check your input', 'Enter a valid email and a description of at least 10 characters.'), 422); }
    return c.redirect(`/intel/${c.req.param('id')}?d=1`, 303);
  });

  // learn, more
  app.get('/learn', (c) => page(c, 'learn', 'Learn', V.learnIndex(c.req.query('q') ?? '')));
  app.get('/learn/:id', (c) => { const b = V.learnTopic(c.req.param('id')); return b ? page(c, 'learn', 'Learn', b) : page(c, 'learn', 'Not found', V.errorPage('Topic not found', 'No such topic.'), 404); });
  app.get('/more', (c) => page(c, 'more', 'More', V2.more(c.get('role'))));

  // ---------- auth ----------
  app.get('/signin', (c) => page(c, 'signin', 'Sign in', V2.signIn(c.get('csrf'))));
  app.post('/signin', async (c) => {
    const lim = limiter.hit(`login:${c.get('ip')}`, 10, 60_000);
    if (!lim.allowed) return page(c, 'signin', 'Sign in', V2.signIn(c.get('csrf'), 'Too many attempts. Wait a minute.'), 429);
    const { fields } = await form(c);
    const email = str(fields.email);
    const r = await auth.login(ctx, email, str(fields.password));
    if (!r.user) return page(c, 'signin', 'Sign in', V2.signIn(c.get('csrf'), r.error, email), 400);
    const needs = MFA_REQUIRED.includes(r.user.role) || r.user.totpEnabled;
    const s = auth.createSession(ctx, r.user.id, !needs);
    setCookie(c, 'cw_sid', s.token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: cfg.secureCookies, maxAge: auth.SESSION_TTL_MS / 1000 });
    audit(ctx.db, `user:${r.user.id}`, 'auth.login', String(r.user.id), { mfa: needs });
    return c.redirect(needs ? (r.user.totpEnabled ? '/mfa' : '/mfa/enrol') : '/', 303);
  });
  app.get('/signup', (c) => page(c, 'signin', 'Create account', V2.signUp(c.get('csrf'))));
  app.post('/signup', async (c) => {
    const lim = limiter.hit(`signup:${c.get('ip')}`, 10, 3_600_000);
    if (!lim.allowed) return page(c, 'signin', 'Create account', V2.signUp(c.get('csrf'), 'Too many sign-ups from this address. Try later.'), 429);
    const { fields } = await form(c);
    const email = str(fields.email);
    if (str(fields.password) !== str(fields.password2)) return page(c, 'signin', 'Create account', V2.signUp(c.get('csrf'), 'Passwords do not match.', email), 422);
    const r = await auth.register(ctx, email, str(fields.password));
    if (!r.user) return page(c, 'signin', 'Create account', V2.signUp(c.get('csrf'), r.error, email), 422);
    const s = auth.createSession(ctx, r.user.id, true);
    setCookie(c, 'cw_sid', s.token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: cfg.secureCookies, maxAge: auth.SESSION_TTL_MS / 1000 });
    return c.redirect('/investigations', 303);
  });
  app.post('/signout', (c) => {
    const t = getCookie(c, 'cw_sid');
    if (t) auth.destroySession(ctx, t);
    deleteCookie(c, 'cw_sid', { path: '/' });
    return c.redirect('/', 303);
  });
  app.get('/mfa', (c) => (c.get('sess') ? page(c, 'signin', 'Two-step verification', V2.mfaVerify(c.get('csrf'))) : c.redirect('/signin', 303)));
  app.post('/mfa', async (c) => {
    const s = c.get('sess'); if (!s) return c.redirect('/signin', 303);
    const lim = limiter.hit(`mfa:${s.user.id}`, 6, 60_000);
    if (!lim.allowed) return page(c, 'signin', 'Two-step verification', V2.mfaVerify(c.get('csrf'), 'Too many attempts. Wait a minute.'), 429);
    const { fields } = await form(c);
    if (!auth.checkTotp(ctx, s.user.id, str(fields.code))) { audit(ctx.db, `user:${s.user.id}`, 'auth.mfa_failed', String(s.user.id), {}); return page(c, 'signin', 'Two-step verification', V2.mfaVerify(c.get('csrf'), 'That code is not correct.'), 400); }
    auth.markMfa(ctx, s.hash);
    return c.redirect('/', 303);
  });
  app.get('/mfa/enrol', (c) => {
    const s = c.get('sess'); if (!s) return c.redirect('/signin', 303);
    if (s.user.totpEnabled && !s.mfaOk) return c.redirect('/mfa', 303);
    const secret = auth.totpSecretFor(ctx, s.user.id) && !s.user.totpEnabled ? auth.totpSecretFor(ctx, s.user.id)! : auth.beginTotp(ctx, s.user.id);
    return page(c, 'signin', 'Set up two-step verification', V2.mfaEnrol(c.get('csrf'), secret, otpauthUri(secret, s.user.email), undefined, MFA_REQUIRED.includes(s.user.role)));
  });
  app.post('/mfa/enrol', async (c) => {
    const s = c.get('sess'); if (!s) return c.redirect('/signin', 303);
    const { fields } = await form(c);
    if (!auth.confirmTotp(ctx, s.user.id, str(fields.code))) { const secret = auth.totpSecretFor(ctx, s.user.id) ?? auth.beginTotp(ctx, s.user.id); return page(c, 'signin', 'Set up two-step verification', V2.mfaEnrol(c.get('csrf'), secret, otpauthUri(secret, s.user.email), 'That code is not correct.', MFA_REQUIRED.includes(s.user.role)), 400); }
    auth.markMfa(ctx, s.hash);
    return c.redirect('/settings', 303);
  });

  // ---------- settings ----------
  app.get('/settings', (c) => { const u = c.get('user'); if (!u) return c.redirect('/signin', 303); return page(c, 'settings', 'Settings', V2.settings(u, c.get('csrf'), undefined, c.req.query('ok') ? 'Saved.' : undefined)); });
  app.post('/settings/password', async (c) => {
    const u = c.get('user'); if (!u) return c.redirect('/signin', 303);
    const { fields } = await form(c);
    const e = await auth.changePassword(ctx, u.id, str(fields.current), str(fields.password));
    if (e) return page(c, 'settings', 'Settings', V2.settings(u, c.get('csrf'), e), 422);
    deleteCookie(c, 'cw_sid', { path: '/' });
    return c.redirect('/signin', 303);
  });
  app.get('/settings/export', (c) => {
    const u = c.get('user'); if (!u) return c.redirect('/signin', 303);
    const data = inv.listInvestigations(ctx, u.id).map((i) => ({ title: i.title, createdAt: i.createdAt, items: inv.listItems(ctx, i.id) }));
    return c.body(JSON.stringify({ email: u.email, role: u.role, investigations: data }, null, 2), 200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="chainwatch-my-data.json"' });
  });
  app.post('/settings/delete', async (c) => {
    const u = c.get('user'); if (!u) return c.redirect('/signin', 303);
    const { fields } = await form(c);
    if (str(fields.confirm) !== 'DELETE') return page(c, 'settings', 'Settings', V2.settings(u, c.get('csrf'), 'Type DELETE to confirm.'), 422);
    auth.deleteAccount(ctx, u.id);
    deleteCookie(c, 'cw_sid', { path: '/' });
    return c.redirect('/', 303);
  });

  // ---------- investigations ----------
  const own = (c: Context<{ Variables: Vars }>): inv.Inv | null => { const u = c.get('user'); return u ? inv.getInvestigation(ctx, Number(c.req.param('id')), u.id) : null; };
  app.get('/investigations', (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    return page(c, 'investigations', 'Investigations', V.invList(inv.listInvestigations(ctx, c.get('user')!.id), c.get('csrf')));
  });
  app.post('/investigations', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const { fields, secret } = await form(c);
    if (secret) return secretPage(c);
    const u = c.get('user')!;
    try { const i = inv.createInvestigation(ctx, u.id, c.get('role'), str(fields.title)); return c.redirect(`/investigations/${i.id}`, 303); }
    catch (e) { return page(c, 'investigations', 'Investigations', V.invList(inv.listInvestigations(ctx, u.id), c.get('csrf'), (e as Error).message), 422); }
  });
  const invPage = (c: Context<{ Variables: Vars }>, i: inv.Inv, err?: string, status: 200 | 422 = 200): Response => {
    const rep = inv.buildReport(ctx, i);
    return page(c, 'investigations', i.title, V.invDetail({ inv: i, items: inv.listItems(ctx, i.id), files: inv.listFiles(ctx, i.id), csrf: c.get('csrf'), canAttach: can(c.get('role'), 'investigation.attach'), err, stampHash: rep.stamp.inputsHash, block: rep.stamp.blockHeight }), status);
  };
  app.get('/investigations/:id', (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Not found', 'No such investigation.'), 404);
    return invPage(c, i);
  });
  app.post('/investigations/:id/notes', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Not found', 'No such investigation.'), 404);
    const { fields, secret } = await form(c, ['note']);
    if (secret) return secretPage(c);
    try { inv.addItem(ctx, i, { kind: 'note', ref: '-', title: 'Note', note: str(fields.note), snapshot: null, blockHeight: await ctx.rpc.blockNumber().catch(() => 0) }); }
    catch (e) { return invPage(c, i, (e as Error).message, 422); }
    return c.redirect(`/investigations/${i.id}`, 303);
  });
  app.post('/investigations/:id/items/:item/remove', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Not found', 'No such investigation.'), 404);
    inv.removeItem(ctx, i, Number(c.req.param('item')));
    return c.redirect(`/investigations/${i.id}`, 303);
  });
  app.post('/investigations/:id/files', async (c) => {
    const d = need(c, 'investigation.attach'); if (d) return d;
    const i = own(c); if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Not found', 'No such investigation.'), 404);
    const body = await c.req.parseBody();
    const f = body.file;
    if (!(f instanceof File)) return invPage(c, i, 'Choose a file to upload.', 422);
    const r = inv.addFile(ctx, i, f.name, new Uint8Array(await f.arrayBuffer()));
    if ('error' in r) return invPage(c, i, r.error, 422);
    return c.redirect(`/investigations/${i.id}`, 303);
  });
  app.get('/investigations/:id/files/:fid', (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return c.notFound();
    const f = inv.getFile(ctx, i, Number(c.req.param('fid')));
    if (!f) return c.notFound();
    return c.body(f.data as Uint8Array<ArrayBuffer>, 200, { 'content-type': f.mime, 'content-disposition': `attachment; filename="${f.name.replace(/"/g, '')}"`, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" });
  });
  app.post('/investigations/:id/delete', async (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return page(c, 'investigations', 'Not found', V.errorPage('Not found', 'No such investigation.'), 404);
    inv.deleteInvestigation(ctx, i);
    return c.redirect('/investigations', 303);
  });
  app.get('/investigations/:id/export', (c) => {
    const d = need(c, 'investigation.own'); if (d) return d;
    const i = own(c); if (!i) return c.notFound();
    const rep = inv.buildReport(ctx, i);
    const fmt = c.req.query('format');
    const name = `chainwatch-investigation-${i.id}`;
    audit(ctx.db, `user:${i.ownerId}`, 'investigation.export', String(i.id), { format: fmt ?? 'html' });
    if (fmt === 'json') return c.body(inv.reportJson(rep), 200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${name}.json"` });
    if (fmt === 'print') return c.html(inv.reportHtml(rep, { print: true }).replace('</body>', '<p class="no-print"><button type="button" data-print>Print / Save as PDF</button></p><script src="/static/app.js" defer></script></body>'));
    return c.body(inv.reportHtml(rep), 200, { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="${name}.html"` });
  });

  // ---------- developers ----------
  const devPage = (c: Context<{ Variables: Vars }>, newKey: string | null, err?: string, status: 200 | 422 = 200): Response => {
    const u = c.get('user');
    const keys = u ? auth.listApiKeys(ctx, u.id) : [];
    return page(c, 'developers', 'Developers', V.developersPage({ role: c.get('role'), keys, usage: auth.usageFor(ctx, keys.map((k) => k.id)), csrf: c.get('csrf'), newKey, paid: cfg.paidFeatures, ratePerMin: cfg.apiDefaultPerMinute, err, canManage: can(c.get('role'), 'apikey.manage') }), status);
  };
  app.get('/developers', (c) => devPage(c, null));
  app.post('/developers/keys', async (c) => {
    const d = need(c, 'apikey.manage'); if (d) return d;
    const { fields, secret } = await form(c);
    if (secret) return secretPage(c);
    try {
      const days = Number(fields.days);
      const r = auth.createApiKey(ctx, c.get('user')!.id, str(fields.name), days > 0 ? days : null);
      c.header('Cache-Control', 'no-store');
      return devPage(c, r.key);
    } catch (e) { return devPage(c, null, e instanceof z.ZodError ? 'Key name must be 3 to 60 characters.' : (e as Error).message, 422); }
  });
  app.post('/developers/keys/:id/revoke', (c) => {
    const d = need(c, 'apikey.manage'); if (d) return d;
    auth.revokeApiKey(ctx, c.get('user')!.id, Number(c.req.param('id')));
    return c.redirect('/developers', 303);
  });

  // ---------- admin ----------
  const adminTabs = (c: Context<{ Variables: Vars }>, cur: string): string => V2.adminTabs(cur, can(c.get('role'), 'admin.intel'), can(c.get('role'), 'org.users'), can(c.get('role'), 'admin.audit'));
  app.get('/admin', (c) => c.redirect('/admin/users', 303));
  app.get('/admin/users', (c) => {
    const d = need(c, 'org.users'); if (d) return d;
    const me = c.get('user')!;
    const rows = me.role === 'platform_admin' ? ctx.db.all('SELECT * FROM users ORDER BY id') : ctx.db.all('SELECT * FROM users WHERE org_id=? ORDER BY id', me.orgId ?? -1);
    const users = rows.map((r) => auth.getUser(ctx, r.id)!);
    return page(c, 'admin', 'Admin: users', V2.adminUsers(users, me, c.get('csrf'), adminTabs(c, 'users'), c.req.query('ok') ? 'Saved.' : undefined));
  });
  app.post('/admin/users/:id', async (c) => {
    const d = need(c, 'org.users'); if (d) return d;
    const me = c.get('user')!;
    const target = auth.getUser(ctx, Number(c.req.param('id')));
    if (!target || target.id === me.id) return page(c, 'admin', 'Not found', V.errorPage('Not found', 'No such user.'), 404);
    if (me.role !== 'platform_admin' && (target.orgId === null || target.orgId !== me.orgId)) return page(c, 'admin', 'Forbidden', V.errorPage('Not permitted', 'You can manage only users of your organisation.'), 403);
    const { fields } = await form(c);
    const role = str(fields.role);
    const allowed: string[] = me.role === 'platform_admin' ? [...auth.ROLES] : ['user', 'researcher', 'developer'];
    if (!allowed.includes(role) || (me.role !== 'platform_admin' && ['org_admin', 'platform_admin'].includes(target.role))) return page(c, 'admin', 'Forbidden', V.errorPage('Not permitted', 'That role change is not allowed for your role.'), 403);
    ctx.db.run('UPDATE users SET role=?, disabled=? WHERE id=?', role, str(fields.disabled) === '1' ? 1 : 0, target.id);
    if (str(fields.disabled) === '1') ctx.db.run('DELETE FROM sessions WHERE user_id=?', target.id);
    audit(ctx.db, `user:${me.id}`, 'admin.user_update', String(target.id), { role, disabled: str(fields.disabled) === '1' });
    return c.redirect('/admin/users?ok=1', 303);
  });
  app.get('/admin/intel', (c) => {
    const d = need(c, 'admin.intel'); if (d) return d;
    return page(c, 'admin', 'Admin: intel', V2.adminIntel(intel.listIntel(ctx, { review: 'approved' }, 100), intel.listIntel(ctx, { review: 'pending' }, 100), c.get('csrf'), adminTabs(c, 'intel'), c.req.query('imp') ?? undefined));
  });
  app.get('/admin/intel/:id', (c) => {
    const d = need(c, 'admin.intel'); if (d) return d;
    const r = intel.getIntel(ctx, Number(c.req.param('id')), true);
    if (!r) return page(c, 'admin', 'Not found', V.errorPage('Not found', 'No such record.'), 404);
    return page(c, 'admin', r.title, V.intelDetail(r, c.get('csrf'), false));
  });
  app.post('/admin/intel/import', async (c) => {
    const d = need(c, 'admin.intel'); if (d) return d;
    const body = await c.req.parseBody();
    const f = body.file;
    if (!(f instanceof File)) return c.redirect('/admin/intel?imp=' + encodeURIComponent('Choose a file.'), 303);
    if (f.size > cfg.maxImportBytes) return c.text('File too large.', 413);
    const text = await f.text();
    const format = f.name.toLowerCase().endsWith('.json') ? 'json' : f.name.toLowerCase().endsWith('.csv') ? 'csv' : null;
    if (!format) return c.redirect('/admin/intel?imp=' + encodeURIComponent('Only .csv or .json files are accepted.'), 303);
    try {
      const r = intel.importIntel(ctx, text, format, { id: c.get('user')!.id, label: `user:${c.get('user')!.id}` });
      return c.redirect('/admin/intel?imp=' + encodeURIComponent(`Imported ${r.imported} record(s) as pending; ${r.rejected.length} rejected${r.rejected[0] ? ` (first: row ${r.rejected[0].row}: ${r.rejected[0].error})` : ''}.`), 303);
    } catch (e) { return c.redirect('/admin/intel?imp=' + encodeURIComponent('Import failed: ' + (e as Error).message.slice(0, 150)), 303); }
  });
  app.post('/admin/intel/:id', async (c) => {
    const d = need(c, 'admin.intel'); if (d) return d;
    const { fields } = await form(c);
    const status = str(fields.status), review = str(fields.review);
    try {
      intel.setIntelStatus(ctx, Number(c.req.param('id')), { status: ['active', 'disputed', 'retracted', 'expired'].includes(status) ? (status as 'active') : undefined, reviewState: ['approved', 'rejected', 'pending'].includes(review) ? (review as 'approved') : undefined }, str(fields.reason), `user:${c.get('user')!.id}`);
    } catch (e) { return c.redirect('/admin/intel?imp=' + encodeURIComponent((e as Error).message), 303); }
    return c.redirect('/admin/intel?imp=' + encodeURIComponent('Updated.'), 303);
  });
  app.get('/admin/audit', (c) => {
    const d = need(c, 'admin.audit'); if (d) return d;
    const rows = ctx.db.all('SELECT seq,ts,actor,action,target,hash FROM audit_log ORDER BY seq DESC LIMIT 200');
    return page(c, 'admin', 'Admin: audit', V2.adminAudit(rows as never, verifyAuditChain(ctx.db), adminTabs(c, 'audit')));
  });
  app.get('/admin/config', (c) => {
    const d = need(c, 'admin.audit'); if (d) return d;
    return page(c, 'admin', 'Admin: config', V2.adminConfig({ network: cfg.networkName, chainId: cfg.chainId, rpcMode: synthetic ? 'synthetic fixture (no live RPC)' : 'live RPC (URL hidden)', CW_PAID_FEATURES: cfg.paidFeatures, rpcRps: cfg.rpcRps, quickCheckPerHour: cfg.quickCheckPerHour, apiDefaultPerMinute: cfg.apiDefaultPerMinute, maxSourceBytes: cfg.maxSourceBytes, maxUploadBytes: cfg.maxUploadBytes, secureCookies: cfg.secureCookies, slither: cfg.slitherPath ? 'configured (optional adapter)' : 'off' }, adminTabs(c, 'config')));
  });

  app.notFound((c) => (c.req.path.startsWith('/v1/') ? c.json({ error: { code: 'not_found', message: 'Unknown endpoint.' } }, 404) : page(c as never, 'home', 'Not found', V.errorPage('Page not found', 'That page does not exist.'), 404)));
  app.onError((e, c) => {
    log({ t: new Date().toISOString(), level: 'error', path: c.req.path.replace(/0x[0-9a-fA-F]{40,64}/g, '0x…'), error: String((e as Error).message ?? e).slice(0, 160).replace(/0x[0-9a-fA-F]{40,}/g, '0x…') });
    return c.html(`<!doctype html><title>Error</title><h1>Something went wrong</h1><p>The request could not be completed (the chain data provider may be unavailable). Try again shortly.</p><p><a href="/">Back</a></p>`, 500);
  });
  return app;
}

function flashQ(c: Context): { kind: 'ok' | 'bad'; text: string } | null {
  const m = c.req.query('m');
  if (!m) return null;
  const map: Record<string, [string, string]> = {
    'src-verified_full': ['ok', 'Source reproduced the deployed bytecode exactly (full match).'], 'src-verified_partial': ['ok', 'Source reproduced the deployed bytecode except for the metadata hash (partial match).'],
    'src-mismatch': ['bad', 'Submitted source did not reproduce the deployed bytecode. It is stored as user-submitted, unverified.'], 'src-compile_failed': ['bad', 'Submitted source did not compile with the bundled compiler. Stored as user-submitted, unverified.'],
    'src-unsupported_compiler': ['bad', 'Compiler version not reproducible. Stored as user-submitted, unverified.'], nosource: ['bad', 'Paste Solidity source first.'], err: ['bad', 'Source could not be processed.'],
  };
  const e = map[m];
  return e ? { kind: e[0] as 'ok' | 'bad', text: e[1] } : null;
}

export const _h = { sha256, esc };
