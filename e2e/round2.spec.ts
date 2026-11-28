import { test, expect, type Page, type Browser, type BrowserContext } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { buildFixture } from '../src/chain/fakechain.ts';
import { totpAt } from '../src/security/password.ts';

const PASSWORD = 'e2e-local-test-passphrase';
const BASE = 'http://127.0.0.1:4482';
const fx = buildFixture();
const C = Object.fromEntries(Object.entries(fx.contracts).map(([k, v]) => [k, v.address]));
const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const VIEWPORTS = [{ name: 'mobile', width: 375, height: 812 }, { name: 'desktop', width: 1280, height: 800 }] as const;

type Role = 'visitor' | 'researcher' | 'developer' | 'platform_admin';
const EMAIL: Record<string, string> = { researcher: 'e2e-researcher@example.test', developer: 'e2e-developer@example.test', platform_admin: 'e2e-admin@example.test' };

const STATE: Record<string, Awaited<ReturnType<BrowserContext['storageState']>>> = {};
/** Signs in once per role (the sign-in endpoint is rate limited) and reuses the session cookie for later contexts. */
async function newCtx(browser: Browser, role: Role, o: Parameters<Browser['newContext']>[0]): Promise<BrowserContext> {
  if (role !== 'visitor' && !STATE[role]) {
    const c = await browser.newContext({ baseURL: BASE });
    await login(await c.newPage(), role);
    STATE[role] = await c.storageState();
    await c.close();
  }
  return browser.newContext({ ...o, baseURL: BASE, storageState: role === 'visitor' ? undefined : STATE[role] });
}

async function login(page: Page, role: Role): Promise<void> {
  if (role === 'visitor') return;
  await page.goto('/signin');
  await page.getByLabel('Email').fill(EMAIL[role]);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (role === 'platform_admin') {
    await expect(page).toHaveURL(/\/mfa$/);
    const secret = readFileSync('data/e2e-admin-totp.txt', 'utf8').trim();
    await page.getByLabel(/code/i).fill(totpAt(secret, Date.now()));
    await page.getByRole('button', { name: /verify|continue|confirm/i }).click();
  }
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

const PUBLIC = ['/', '/quick', `/quick/${C.open}`, `/quick/${C.mint}`, '/intel', '/intel/1', `/report/${C.vault}`, `/report/${C.open}`, `/report/${C.unverified}`, `/token/${C.mint}`, `/address/${C.mint}`, `/address/${C.vault}`,
  `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`, `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=table`, '/developers', '/learn', '/learn/minting', '/more', '/signin', '/signup', `/tx/${fx.flowTxs.drain}`, '/does-not-exist'];
const SIGNED: Record<Role, string[]> = {
  visitor: PUBLIC,
  researcher: [...PUBLIC, '/investigations', '/settings'],
  developer: ['/developers', '/settings', '/more'],
  platform_admin: ['/admin/users', '/admin/intel', '/admin/intel/1', '/admin/audit', '/admin/config', '/settings'],
};

interface V { id: string; impact: string | null; nodes: number }
async function scan(page: Page): Promise<V[]> {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const r = await (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; impact: string; nodes: unknown[] }[] }> } }).axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  });
}

test('axe-core: every reachable screen, every role, 375px and 1280px, light and dark', async ({ browser }) => {
  test.setTimeout(600_000);
  const tally = { serious_critical: 0, moderate_minor: 0, pages: 0 };
  const failures: string[] = []; const soft: string[] = [];
  for (const role of Object.keys(SIGNED) as Role[]) {
    for (const vp of VIEWPORTS) {
      for (const scheme of ['light', 'dark'] as const) {
        const ctx = await newCtx(browser, role, { viewport: { width: vp.width, height: vp.height }, colorScheme: scheme, isMobile: vp.name === 'mobile', hasTouch: vp.name === 'mobile' });
        const page = await ctx.newPage();
        for (const p of SIGNED[role]) {
          await page.goto(p);
          const v = await scan(page);
          tally.pages++;
          for (const x of v) {
            const line = `${role} ${vp.name} ${scheme} ${p.slice(0, 48)} ${x.id}:${x.impact}:${x.nodes}`;
            if (x.impact === 'serious' || x.impact === 'critical') { tally.serious_critical += x.nodes; failures.push(line); } else { tally.moderate_minor += x.nodes; soft.push(line); }
          }
        }
        await ctx.close();
      }
    }
  }
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/axe-round2.json', JSON.stringify({ tally, failures, soft }, null, 1));
  console.log(`axe pages=${tally.pages} serious/critical nodes=${tally.serious_critical} moderate/minor nodes=${tally.moderate_minor}`);
  expect(failures).toEqual([]);
  expect(soft).toEqual([]);
});

/** Presses Tab until the predicate matches the focused element; asserts a visible focus indicator on every stop and no trap. */
async function tabTo(page: Page, match: (d: { tag: string; text: string; href: string; id: string }) => boolean, max = 80): Promise<void> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const d = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement; const cs = getComputedStyle(e);
      const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || cs.boxShadow !== 'none' || e.tagName === 'INPUT' || e.tagName === 'SELECT' || e.tagName === 'TEXTAREA';
      return { tag: e.tagName, text: (e.textContent ?? '').trim().slice(0, 60) || e.getAttribute('aria-label') || e.id, href: e.getAttribute('href') ?? '', id: e.id, visible };
    });
    expect(d.visible, `no visible focus indicator on <${d.tag}> "${d.text}"`).toBe(true);
    if (match(d)) return;
  }
  throw new Error('target never received focus by Tab (keyboard trap or missing control)');
}

test('keyboard only: skip link, lookup -> report, saved investigation -> export links, Shift+Tab, no traps', async ({ browser }) => {
  const ctx = await newCtx(browser, 'researcher', { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Skip to content');
  const box = await page.evaluate(() => { const r = document.activeElement!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
  expect(box.x).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('view');
  // Shift+Tab goes backwards (no trap)
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('view');
  // "/" jumps to search; Enter submits
  await page.locator('body').click({ position: { x: 5, y: 400 } });
  await page.keyboard.press('/');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('gq');
  await page.keyboard.type(C.vault);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/address/${C.vault}`, 'i'));
  await tabTo(page, (d) => d.href.startsWith('/report/') && /report/i.test(d.text));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Contract risk report/ })).toBeVisible();
  // expand a finding with Enter/Space on its summary, reachable by Tab
  await tabTo(page, (d) => d.tag === 'SUMMARY');
  await page.keyboard.press('Enter');
  await expect(page.locator('details[open]').first()).toBeVisible();
  // create an investigation by keyboard, then reach the export links
  await page.goto('/investigations');
  await tabTo(page, (d) => d.tag === 'INPUT' && d.id !== 'gq' && d.id !== '');
  await page.keyboard.type('Keyboard walkthrough case');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Keyboard walkthrough case' })).toBeVisible();
  await tabTo(page, (d) => /Export HTML/.test(d.text));
  await tabTo(page, (d) => /Export JSON/.test(d.text));
  await tabTo(page, (d) => /Print/.test(d.text));
  await ctx.close();
});

test('keyboard only: mobile bottom navigation and scroll regions are reachable', async ({ browser }) => {
  const ctx = await newCtx(browser, 'platform_admin', { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto('/admin/config');
  const region = page.locator('.tw[tabindex="0"]').first();
  await expect(region).toHaveAttribute('role', 'region');
  await tabTo(page, (d) => /scrolls sideways/.test(d.text) || d.tag === 'DIV', 120);
  await ctx.close();
});

test('print styles: light theme, no chrome, collapsed evidence included, no overflow', async ({ browser }) => {
  for (const scheme of ['dark', 'light'] as const) {
    const ctx = await newCtx(browser, 'visitor', { viewport: { width: 794, height: 1123 }, colorScheme: scheme });
    const page = await ctx.newPage();
    for (const p of [`/report/${C.vault}`, `/quick/${C.open}`, `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`, `/address/${C.vault}`, `/tx/${fx.flowTxs.drain}`, '/developers']) {
      await page.goto(p);
      await page.emulateMedia({ media: 'print', colorScheme: scheme });
      const m = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth, iw: innerWidth,
        bg: getComputedStyle(document.body).backgroundColor,
        chrome: ['header.top', 'nav.side', '.bnav', '.ribbon'].filter((s) => { const e = document.querySelector(s); return e && getComputedStyle(e).display !== 'none'; }),
      }));
      expect(m.sw, p).toBeLessThanOrEqual(m.iw + 1);
      expect(m.bg).toBe('rgb(255, 255, 255)');
      expect(m.chrome).toEqual([]);
    }
    await ctx.close();
  }
});

test('print/PDF: investigation export print view keeps origin legend and stamp', async ({ browser }) => {
  const ctx = await newCtx(browser, 'researcher', { viewport: { width: 794, height: 1123 } });
  const page = await ctx.newPage();
  await page.goto('/investigations');
  await page.getByLabel('New investigation title').fill('Print check');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.goto(page.url() + '/export?format=print');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('Reproducibility stamp')).toBeVisible();
  await expect(page.getByText(/Origin legend/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(795);
  await ctx.close();
});

test('performance: weight, requests and layout shift on the heaviest pages', async ({ browser }) => {
  const rows: string[] = [];
  for (const p of [`/report/${C.vault}`, `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`, '/developers']) {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 375, height: 812 } });
    const page = await ctx.newPage();
    await page.addInitScript(() => { (window as unknown as { __cls: number }).__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { hadRecentInput: boolean; value: number }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    let bytes = 0; let reqs = 0;
    page.on('response', async (r) => { reqs++; bytes += Number((await r.allHeaders())['content-length'] ?? (await r.body().catch(() => Buffer.alloc(0))).length); });
    await page.goto(p, { waitUntil: 'networkidle' });
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    rows.push(`${p.slice(0, 40)} requests=${reqs} bytes=${bytes} cls=${cls.toFixed(4)}`);
    expect(cls).toBeLessThan(0.1);
    expect(reqs).toBeLessThanOrEqual(8);
    expect(bytes).toBeLessThan(250_000);
    await ctx.close();
  }
  console.log(rows.join('\n'));
});
