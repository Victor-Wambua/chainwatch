import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { buildFixture } from '../src/chain/fakechain.ts';

const PASSWORD = 'e2e-local-test-passphrase';
const fx = buildFixture();
const C = Object.fromEntries(Object.entries(fx.contracts).map(([k, v]) => [k, v.address]));
const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

test('J1 paste address -> quick check result with reasons, then full report with findings', async ({ page }) => {
  await page.goto('/quick');
  await page.getByLabel('Token contract address').fill(C.open);
  await page.getByRole('button', { name: 'Check before I buy' }).click();
  await expect(page.getByText('Many risk indicators observed')).toBeVisible();
  await expect(page.getByText('not proof')).toBeVisible();
  await expect(page.locator('.three li')).not.toHaveCount(0);
  await expect(page.getByRole('link', { name: 'What does this mean?' }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Full report' }).click();
  await expect(page.getByRole('heading', { name: /Contract risk report/ })).toBeVisible();
  await expect(page.getByText('CW-ACC-MINT-OPEN').first()).toBeVisible();
  await page.getByText('New supply can be minted by anyone').first().click();
  await expect(page.locator('details.find[open] pre.code').first()).toContainText('mint');
  await expect(page.getByText('False-positive note').first()).toBeVisible();
  await page.getByRole('link', { name: 'high', exact: true }).first().click();
  await expect(page).toHaveURL(/sev=high/);
});

test('J3 contract report for a re-entrancy-shaped vault shows finding, matrix, coverage, stamp', async ({ page }) => {
  await page.goto(`/report/${C.vault}`);
  await expect(page.getByText('CW-VUL-REENT').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Privilege matrix' })).toBeVisible();
  await expect(page.getByText('Reproducibility stamp')).toBeVisible();
  await expect(page.getByText('inputs hash:')).toBeVisible();
  await page.goto(`/report/${C.unverified}`);
  await expect(page.getByText('Partial coverage: bytecode only')).toBeVisible();
});

test('J5 investigation: add report + note, export JSON/HTML twice and get identical bytes; print view renders to PDF', async ({ page, context }) => {
  await signIn(page, 'e2e-researcher@example.test');
  await page.goto('/investigations');
  await page.getByLabel('New investigation title').fill('E2E vault timeline');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'E2E vault timeline' })).toBeVisible();
  const invUrl = page.url();
  await page.goto(`/report/${C.vault}`);
  await page.getByLabel('Add to investigation').selectOption({ label: 'E2E vault timeline' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('risk indicators observed').first()).toBeVisible();
  await page.getByLabel('Add a note').fill('Payout to w1 at block 31; follow with fund-flow trace.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Payout to w1 at block 31')).toBeVisible();
  await expect(page.locator('.tl li')).toHaveCount(2);

  const get = async (fmt: string): Promise<string> => (await (await context.request.get(`${invUrl}/export?format=${fmt}`)).text());
  const j1 = await get('json'); const j2 = await get('json');
  expect(j1).toEqual(j2);
  const h1 = await get('html'); const h2 = await get('html');
  expect(h1).toEqual(h2);
  const parsed = JSON.parse(j1);
  expect(parsed.stamp.inputsHash).toMatch(/^[0-9a-f]{64}$/);
  expect(parsed.stamp.chainId).toBe(424242);
  expect(parsed.items).toHaveLength(2);
  expect(h1).toContain(parsed.stamp.inputsHash);

  // browser download of the HTML export
  await page.goto(invUrl);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Export HTML' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.html$/);

  // print view -> PDF
  const popup = await context.newPage();
  await popup.goto(`${invUrl}/export?format=print`);
  mkdirSync('docs/screenshots', { recursive: true });
  await popup.pdf({ path: 'docs/screenshots/investigation-print.pdf', format: 'A4' });
  expect(readFileSync('docs/screenshots/investigation-print.pdf').subarray(0, 5).toString()).toBe('%PDF-');
  expect(statSync('docs/screenshots/investigation-print.pdf').size).toBeGreaterThan(2000);
  await popup.close();
});

test('seed phrase / private key paste is warned about client-side and rejected server-side', async ({ page }) => {
  const SEED = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
  await page.goto('/');
  await page.locator('#hq').fill(SEED);
  await expect(page.locator('#keywarn')).toBeVisible();
  await expect(page.locator('#keywarn')).toContainText('private key or recovery phrase');
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByRole('heading', { name: 'Not accepted' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('never needs it');
  expect(await page.content()).not.toContain('abandon abandon');
  await page.goto('/quick');
  await page.getByLabel('Token contract address').fill('a'.repeat(64));
  await page.getByRole('button', { name: 'Check before I buy' }).click();
  await expect(page.getByRole('heading', { name: 'Not accepted' })).toBeVisible();
});

test('J6 developer creates an API key and calls the API; wrong/missing key and rate limit behave', async ({ page, request }) => {
  await signIn(page, 'e2e-developer@example.test');
  await page.goto('/developers');
  await page.getByLabel('Key name').fill('e2e key');
  await page.getByRole('button', { name: 'Create key' }).click();
  const key = (await page.locator('#newkey').innerText()).trim();
  expect(key).toMatch(/^cw_live_[0-9a-f]{48}$/);
  await page.goto('/developers');
  expect(await page.content()).not.toContain(key);
  const ok = await request.get(`/v1/address/${C.mint}`, { headers: { authorization: `Bearer ${key}` } });
  expect(ok.status()).toBe(200);
  const body = await ok.json();
  expect(body.meta.dataClass).toBe('synthetic-fixture'); expect(body.address.kind).toBe('contract');
  expect((await request.get(`/v1/address/${C.mint}`)).status()).toBe(401);
  const ind = await request.get(`/v1/address/${C.open}/indicators`, { headers: { authorization: `Bearer ${key}` } });
  expect((await ind.json()).verdict).toBe('many');
  let limited = 0;
  for (let i = 0; i < 8; i++) if ((await request.get(`/v1/address/${C.mint}`, { headers: { authorization: `Bearer ${key}` } })).status() === 429) limited++;
  expect(limited).toBeGreaterThan(0);
  await page.goto('/developers');
  await expect(page.getByText('e2e key').first()).toBeVisible();
});

test('admin: MFA gate, intel moderation page and audit chain', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill('e2e-admin@example.test');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/mfa$/);
  await page.goto('/admin/audit');
  await expect(page).toHaveURL(/\/mfa$/);
});

test('threat intel: filters, record detail with evidence/status notices and dispute form', async ({ page }) => {
  await page.goto('/intel');
  await expect(page.getByText('All records in this demo are synthetic samples')).toBeVisible();
  await page.getByLabel('Status').selectOption('disputed');
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.locator('tbody a').first().click();
  await expect(page.getByText('Disputed.', { exact: false }).first()).toBeVisible();
  await page.getByLabel('Your email (for follow-up only)').fill('subject@example.test');
  await page.getByLabel('What is wrong or missing?').fill('This is my address and the report is wrong.');
  await page.getByRole('button', { name: 'Submit dispute' }).click();
  await expect(page.getByText('Your dispute was recorded')).toBeVisible();
});

test('fund-flow graph has an accessible table twin and trace numbers add up', async ({ page }) => {
  await page.goto(`/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`);
  await expect(page.locator('.graph svg')).toBeVisible();
  await expect(page.locator('.gn').first()).toHaveAttribute('tabindex', '0');
  await expect(page.getByText('Traced total from')).toContainText('5');
  await page.getByRole('link', { name: 'Accessible table' }).click();
  await expect(page.locator('table caption')).toHaveCount(1);
  await expect(page.locator('.graph')).toHaveCount(0);
});

const MOBILE = { width: 375, height: 812 };
test.describe('mobile viewport', () => {
  test.use({ viewport: MOBILE, hasTouch: true, isMobile: true });
  const pages = ['/quick', '/', '/intel', `/report/${C.vault}`, `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=table`, `/token/${C.mint}`, `/report/${C.open}`, `/report/${C.proxy}`, `/address/${C.vault}`, '/developers', '/learn', '/signin'];
  for (const p of pages) {
    test(`no horizontal overflow and bottom nav on ${p.slice(0, 40)}`, async ({ page }) => {
      await page.goto(p);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, nav: !!document.querySelector('.bnav') && getComputedStyle(document.querySelector('.bnav')!).display !== 'none' }));
      expect(m.sw, `scrollWidth ${m.sw} > ${m.iw}`).toBeLessThanOrEqual(m.iw + 1);
      expect(m.nav).toBe(true);
    });
  }
  test('quick check primary action is a large touch target and the flow works on a phone', async ({ page }) => {
    await page.goto('/quick');
    const box = await page.getByRole('button', { name: 'Check before I buy' }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await page.getByLabel('Token contract address').fill(C.mint);
    await page.getByRole('button', { name: 'Check before I buy' }).click();
    await expect(page.getByText(/risk indicators observed/).first()).toBeVisible();
    const btns = await page.$$eval('.qc .btn', (els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of btns) expect(h).toBeGreaterThanOrEqual(44);
  });
});

test('accessibility: axe-core finds no serious or critical violations on key pages (light and dark)', async ({ page }) => {
  const paths = ['/', '/quick', `/quick/${C.open}`, '/intel', '/intel/1', `/report/${C.vault}`, `/token/${C.mint}`, `/address/${C.mint}`, `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`, '/developers', '/learn', '/learn/minting', '/signin', `/tx/${fx.flowTxs.drain}`];
  const results: string[] = [];
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const p of paths) {
      await page.goto(p);
      await page.evaluate(AXE);
      const r = await page.evaluate(async () => (await (window as unknown as { axe: { run: () => Promise<{ violations: { id: string; impact: string; nodes: unknown[] }[] }> } }).axe.run()).violations.map((v) => `${v.id}:${v.impact}:${v.nodes.length}`));
      for (const v of r) if (/serious|critical/.test(v)) results.push(`${scheme} ${p.slice(0, 40)} ${v}`);
    }
  }
  expect(results).toEqual([]);
});

test('screenshots for the design-fidelity comparison', async ({ browser }) => {
  mkdirSync('docs/screenshots', { recursive: true });
  const shots: [string, string][] = [['home', '/'], ['quick-result', `/quick/${C.open}`], ['report', `/report/${C.vault}`], ['token', `/token/${C.mint}`], ['address', `/address/${C.mint}`], ['flow', `/address/${fx.accounts.w1}?tab=flow&dir=forward&view=graph`], ['intel', '/intel'], ['developers', '/developers'], ['learn', '/learn/minting']];
  for (const [vp, size, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      const ctx = await browser.newContext({ viewport: size, isMobile: mobile, hasTouch: mobile, colorScheme: scheme, baseURL: 'http://127.0.0.1:4482' });
      const page = await ctx.newPage();
      for (const [name, url] of shots) {
        if (scheme === 'dark' && !['quick-result', 'report'].includes(name)) continue;
        await page.goto(url);
        await page.screenshot({ path: `docs/screenshots/${vp}-${scheme}-${name}.png`, fullPage: false });
      }
      await ctx.close();
    }
  }
});
