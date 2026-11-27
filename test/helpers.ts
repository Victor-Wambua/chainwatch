import { loadConfig, type Config } from '../src/config.ts';
import { createContext } from '../src/context.ts';
import { createApp } from '../src/app.ts';
import { seedFixture } from '../src/services/seed.ts';
import { RateLimiter } from '../src/security/ratelimit.ts';
import { FakeChain } from '../src/chain/fakechain.ts';
import * as auth from '../src/services/auth.ts';
import { totpAt } from '../src/security/password.ts';
import type { Ctx } from '../src/ctx.ts';

export interface Harness {
  ctx: Ctx; app: ReturnType<typeof createApp>; fx: FakeChain['data']; logs: Record<string, unknown>[]; limiter: RateLimiter;
  get(path: string, o?: Req): Response | Promise<Response>;
  post(path: string, fields: Record<string, string>, o?: Req): Promise<Response>;
  asUser(role: auth.Role, email?: string): Promise<Client>;
}
interface Req { cookie?: string; headers?: Record<string, string> }
export interface Client { user: auth.User; cookie: string; get(p: string, h?: Record<string, string>): Response | Promise<Response>; post(p: string, f: Record<string, string>, extra?: { csrfOverride?: string; query?: string }): Response | Promise<Response>; postMultipart(p: string, form: FormData): Response | Promise<Response>; csrf(): Promise<string> }

const cookieJar = (res: Response): string[] => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]);

export async function harness(env: Record<string, string> = {}): Promise<Harness> {
  const cfg: Config = loadConfig({ NODE_ENV: 'test', CW_SESSION_SECRET: 'test-secret-test-secret-test-secret', CW_TRUST_PROXY: '1', ...env });
  const ctx = createContext(cfg, { dbPath: ':memory:' });
  await seedFixture(ctx);
  const logs: Record<string, unknown>[] = [];
  const limiter = new RateLimiter();
  const app = createApp(ctx, { log: (l) => logs.push(l), limiter });
  const fx = (ctx.rpc as unknown as { transportData: () => FakeChain }).transportData().data;
  let n = 0;
  const base = 'http://localhost';
  const csrfFor = async (cookie: string, ip: string): Promise<{ token: string; cookie: string }> => {
    const r = await app.request(base + '/signin', { headers: { cookie, 'x-forwarded-for': ip } });
    const html = await r.text();
    const token = /name="_csrf" value="([0-9a-f]+)"/.exec(html)?.[1] ?? '';
    const jar = cookieJar(r).find((c) => c.startsWith('cw_csrf='));
    return { token, cookie: jar ? `${cookie}; ${jar}`.replace(/^; /, '') : cookie };
  };
  const h: Harness = {
    ctx, app, fx, logs, limiter,
    get: (path, o = {}) => app.request(base + path, { headers: { 'x-forwarded-for': `10.0.0.${++n % 250}`, ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers } }),
    async post(path, fields, o = {}) {
      const ip = o.headers?.['x-forwarded-for'] ?? `10.1.0.${++n % 250}`;
      const c = await csrfFor(o.cookie ?? '', ip);
      const body = new URLSearchParams({ _csrf: c.token, ...fields });
      return app.request(base + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: c.cookie, 'x-forwarded-for': ip }, body });
    },
    async asUser(role, email = `${role}-${++n}@example.test`) {
      const r = await auth.register(ctx, email, 'correct horse battery staple', role, role === 'org_admin' ? 1 : null);
      if (!r.user) throw new Error(r.error);
      const needsMfa = auth.MFA_REQUIRED.includes(role);
      if (needsMfa) { const s = auth.beginTotp(ctx, r.user.id); auth.confirmTotp(ctx, r.user.id, totpAt(s, Date.now())); }
      const sess = auth.createSession(ctx, r.user.id, true);
      const ip = `10.2.0.${++n % 250}`;
      const cookie0 = `cw_sid=${sess.token}`;
      const c0 = await csrfFor(cookie0, ip);
      const client: Client = {
        user: auth.getUser(ctx, r.user.id)!, cookie: c0.cookie,
        get: (p, hh = {}) => app.request(base + p, { headers: { cookie: c0.cookie, 'x-forwarded-for': ip, ...hh } }),
        csrf: async () => c0.token,
        post: (p, f, extra = {}) => app.request(base + p + (extra.query ?? ''), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: c0.cookie, 'x-forwarded-for': ip }, body: new URLSearchParams({ _csrf: extra.csrfOverride ?? c0.token, ...f }) }),
        postMultipart: (p, form) => app.request(base + p + `?_csrf=${c0.token}`, { method: 'POST', headers: { cookie: c0.cookie, 'x-forwarded-for': ip }, body: form }),
      };
      return client;
    },
  };
  if (!ctx.db.get('SELECT 1 FROM orgs')) ctx.db.run('INSERT INTO orgs(name,created_at) VALUES(?,?)', 'Test Org', new Date().toISOString());
  return h;
}
export const addrs = (h: Harness) => ({ ...Object.fromEntries(Object.entries(h.fx.contracts).map(([k, c]) => [k, c.address])), ...h.fx.accounts }) as Record<string, string>;
