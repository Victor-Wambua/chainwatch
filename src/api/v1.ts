import { Hono } from 'hono';
import type { Ctx } from '../ctx.ts';
import { authApiKey, recordUsage, type ApiKey } from '../services/auth.ts';
import { RateLimiter } from '../security/ratelimit.ts';
import { isAddress, isTxHash, normAddr } from '../util.ts';
import { addressSummary, getTx, addressTxs } from '../services/chain.ts';
import { buildContractReport } from '../services/contract.ts';
import { intelForSubject } from '../services/intel.ts';
import { openApiDocument } from './openapi.ts';

const DISCLAIMER = 'Risk information from static analysis and public chain data. Indicators observed are not accusations, not an audit and not financial or investment advice.';

type Vars = { Variables: { key: ApiKey } };

export function apiRoutes(ctx: Ctx, limiter: RateLimiter): Hono<Vars> {
  const api = new Hono<Vars>();
  const meta = async (block?: number): Promise<Record<string, unknown>> => ({
    chainId: ctx.cfg.chainId, network: ctx.cfg.networkName, blockHeight: block ?? (await ctx.rpc.blockNumber()),
    dataClass: ctx.cfg.rpcUrl ? 'live-rpc' : 'synthetic-fixture', disclaimer: DISCLAIMER,
  });
  const err = (c: { json: (b: unknown, s: number) => Response }, status: number, code: string, message: string): Response => c.json({ error: { code, message } }, status);

  api.get('/openapi.json', (c) => c.json(openApiDocument(ctx.cfg)));

  api.use('*', async (c, next) => {
    if (c.req.path.endsWith('/openapi.json')) return next();
    const h = c.req.header('authorization') ?? '';
    const m = /^Bearer\s+(\S+)$/.exec(h);
    const key = authApiKey(ctx, m?.[1]);
    if (!key) return c.json({ error: { code: 'unauthorized', message: 'A valid API key is required: Authorization: Bearer <key>.' } }, 401, { 'WWW-Authenticate': 'Bearer' });
    const lim = limiter.hit(`key:${key.id}`, key.ratePerMin, 60_000);
    c.header('X-RateLimit-Limit', String(lim.limit));
    c.header('X-RateLimit-Remaining', String(lim.remaining));
    c.header('X-RateLimit-Reset', String(lim.resetSec));
    recordUsage(ctx, key.id, !lim.allowed);
    if (!lim.allowed) return c.json({ error: { code: 'rate_limited', message: `Rate limit of ${lim.limit}/minute exceeded.` } }, 429, { 'Retry-After': String(lim.resetSec) });
    c.set('key', key);
    return next();
  });

  const scope = (c: { get: (k: 'key') => ApiKey; json: (b: unknown, s: number) => Response }, s: string): Response | null =>
    c.get('key').scopes.includes(s) ? null : c.json({ error: { code: 'forbidden', message: `Key lacks scope ${s}.` } }, 403);
  const blockParam = (q: string | undefined): number | undefined | 'bad' => {
    if (q === undefined) return undefined;
    return /^\d{1,9}$/.test(q) ? Number(q) : 'bad';
  };

  api.get('/address/:address', async (c) => {
    const s = scope(c, 'read:address'); if (s) return s;
    const a = c.req.param('address');
    if (!isAddress(a)) return err(c, 422, 'invalid_address', 'Address must be 0x followed by 40 hex characters.');
    const b = blockParam(c.req.query('block'));
    if (b === 'bad') return err(c, 422, 'invalid_block', 'block must be a non-negative integer.');
    const sum = await addressSummary(ctx, normAddr(a), b);
    const labels = intelForSubject(ctx, normAddr(a)).map((r) => ({ id: r.id, type: r.rtype, title: r.title, source: r.sourceName, sourceUrl: r.sourceUrl, evidenceUrl: r.evidenceUrl, confidence: r.confidence, status: r.status, asOf: r.asOf, dataClass: r.dataClass, origin: 'third-party report (not verified by ChainWatch)' }));
    const recent = addressTxs(ctx, a, sum.blockHeight, 10).rows;
    return c.json({ meta: await meta(sum.blockHeight), address: sum, recentTransactions: recent, reports: labels });
  });

  api.get('/contract/:address/analysis', async (c) => {
    const s = scope(c, 'read:contract'); if (s) return s;
    const a = c.req.param('address');
    if (!isAddress(a)) return err(c, 422, 'invalid_address', 'Address must be 0x followed by 40 hex characters.');
    const b = blockParam(c.req.query('block'));
    if (b === 'bad') return err(c, 422, 'invalid_block', 'block must be a non-negative integer.');
    const r = await buildContractReport(ctx, a, b);
    if (!r.isContract) return err(c, 404, 'not_a_contract', 'No contract code at this address.');
    return c.json({ meta: await meta(r.blockHeight), address: r.address, verification: r.verification, mode: r.analysis?.mode, matrix: r.analysis?.matrix, findings: r.analysis?.findings, coverage: r.analysis?.coverage, notCovered: r.analysis?.notCovered, proxy: r.proxy, stamp: r.stamp });
  });

  api.get('/tx/:hash', async (c) => {
    const s = scope(c, 'read:tx'); if (s) return s;
    const h = c.req.param('hash');
    if (!isTxHash(h)) return err(c, 422, 'invalid_hash', 'Transaction hash must be 0x followed by 64 hex characters.');
    const t = await getTx(ctx, h);
    if (!t) return err(c, 404, 'not_found', 'Transaction not found.');
    return c.json({ meta: await meta(), transaction: t.tx, transfers: t.transfers, decoded: t.fromIndex });
  });

  api.get('/address/:address/indicators', async (c) => {
    const s = scope(c, 'read:indicators'); if (s) return s;
    const a = c.req.param('address');
    if (!isAddress(a)) return err(c, 422, 'invalid_address', 'Address must be 0x followed by 40 hex characters.');
    const b = blockParam(c.req.query('block'));
    if (b === 'bad') return err(c, 422, 'invalid_block', 'block must be a non-negative integer.');
    const r = await buildContractReport(ctx, a, b);
    return c.json({ meta: await meta(r.blockHeight), address: r.address, isContract: r.isContract, verdict: r.verdict, verdictText: `${r.verdict} risk indicators observed`, counts: r.counts, indicators: r.indicators, stamp: r.stamp });
  });

  api.get('/contract/:address/report', async (c) => {
    const s = scope(c, 'read:reports'); if (s) return s;
    const a = c.req.param('address');
    if (!isAddress(a)) return err(c, 422, 'invalid_address', 'Address must be 0x followed by 40 hex characters.');
    const b = blockParam(c.req.query('block'));
    if (b === 'bad') return err(c, 422, 'invalid_block', 'block must be a non-negative integer.');
    const r = await buildContractReport(ctx, a, b);
    if (!r.isContract) return err(c, 404, 'not_a_contract', 'No contract code at this address.');
    const { analysis, bytecodeAnalysis, ...rest } = r;
    return c.json({ meta: await meta(r.blockHeight), report: { ...rest, analysis, bytecodeAnalysis: bytecodeAnalysis && { ...bytecodeAnalysis, findings: undefined } } });
  });

  api.notFound((c) => c.json({ error: { code: 'not_found', message: 'Unknown endpoint.' } }, 404));
  api.onError((e, c) => {
    const msg = e instanceof Error ? e.message : 'error';
    return c.json({ error: { code: 'upstream_error', message: msg.slice(0, 200) } }, 502);
  });
  return api;
}
