import { type Page, expect, test } from '@playwright/test';
import { clear, newCareer, path, watch } from './util';

type Head = { week: number; season: number; phase: string; user: number; offers: number; teams: { w: number; l: number; t: number }[] };
const head = (p: Page): Promise<Head> => p.evaluate(() => (window as never as { __app: () => Head }).__app());
const act = (p: Page, n: string, ...a: unknown[]): Promise<{ ok: boolean; data?: unknown }> => p.evaluate(([x, y]) => (window as never as { __act: (n: string, ...a: unknown[]) => Promise<{ ok: boolean }> }).__act(x as string, ...(y as unknown[])), [n, a] as const);
/** Moves forward, one calendar step at a time, until the condition holds. */
async function until(p: Page, ok: (h: Head) => boolean, max = 90): Promise<void> {
  for (let i = 0; i < max; i++) {
    if (ok(await head(p))) return;
    await clear(p);
    if (ok(await head(p))) return;
    const r = await act(p, 'advance');
    if (process.env.LOG) console.log(JSON.stringify({ ...(await head(p)), teams: 0 }).slice(0, 420), JSON.stringify(r).slice(0, 200));
  }
  expect(ok(await head(p)), JSON.stringify({ ...(await head(p)), teams: 0 })).toBe(true);
}
test('a full career year, played through the interface', async ({ page }) => {
  test.setTimeout(600000);
  const done = watch(page);
  await newCareer(page, { team: 'DAL', conf: 'NFC' });
  await act(page, 'tut', 'off');
  await clear(page);

  await test.step('depth chart: tap to swap', async () => {
    await path(page, 'depth');
    const rows = page.locator('[data-depth]');
    await expect(rows.nth(1)).toBeVisible();
    const name = async (i: number): Promise<string> => (await rows.nth(i).innerText()).split('\n').find((x) => / /.test(x)) ?? '';
    const [a, b] = [await name(0), await name(1)];
    await rows.nth(0).getByText(a).first().click();
    await rows.nth(1).getByText(b).first().click();
    await expect.poll(() => name(0)).toBe(b);
    await page.getByRole('button', { name: /staff|Auto-fill/ }).first().click();
    await expect.poll(() => name(0)).toBe(a);
  });
  await test.step('practice and game plan', async () => {
    await path(page, 'practice');
    await page.getByRole('combobox').first().selectOption({ index: 2 });
    await expect(page.getByRole('combobox').first()).not.toHaveValue('');
    await page.getByRole('radio', { name: 'Light' }).first().click();
    await path(page, 'plan');
    await page.getByRole('slider').first().fill('60');
    await page.getByRole('button', { name: 'Keep mine' }).click();
  });
  await test.step('coach mode', async () => {
    await path(page, 'game');
    await page.locator('[data-mode=coach]').click();
    await expect(page.getByTestId('score0')).toBeVisible();
    let plays = 0;
    while (plays < 25) {
      const b = page.locator('[data-play]:visible, [data-testid=defend]:visible, [data-next]:visible').first();
      await b.click({ timeout: 10000 });
      plays++;
      await page.waitForTimeout(30);
    }
    await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
    await page.getByRole('button', { name: 'For the rest of the game' }).click();
    for (let i = 0; i < 12 && !(await page.getByRole('button', { name: 'Game report' }).isVisible()); i++) {
      await page.waitForTimeout(400);
      const n = page.locator('[data-next]:visible').first();
      if (await n.isVisible()) await n.click().catch(() => undefined);
      if (await page.getByRole('button', { name: 'Coordinator', exact: true }).isVisible()) {
        await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
        await page.getByRole('button', { name: 'For the rest of the game' }).click();
      }
    }
    await page.getByRole('button', { name: 'Game report' }).click({ timeout: 4000 }).catch(() => undefined); // the loop above may have tapped it already
    await expect(page).toHaveURL(/result/);
  });
  await test.step('season, playoffs and awards', async () => {
    await until(page, (h) => h.phase === 'PO');
    await path(page, 'standings/playoffs');
    await expect(page.locator('main')).toContainText(/Wild card|Wild Card/i);
    await until(page, (h) => h.phase === 'END');
    await path(page, 'season-review');
    await expect(page.getByText('Champions')).toBeVisible();
    await path(page, 'awards');
    await expect(page.locator('main')).toContainText('Offensive Player of the Year');
  });
  await test.step('sign a free agent', async () => {
    await until(page, (h) => h.phase === 'FA');
    await path(page, 'free-agents');
    await page.getByLabel('Sort by').selectOption('need');
    await page.getByRole('button', { name: 'Offer', exact: true }).first().click();
    await page.getByRole('button', { name: 'Accept his terms' }).click();
    await expect(page.getByText(/signs!|standing offer|Back to his profile/).first()).toBeVisible();
  });
  await test.step('draft: trade down, then pick', async () => {
    await until(page, (h) => h.phase === 'DRAFT');
    await path(page, 'draft/room');
    let down = false;
    for (let i = 0; i < 8 && !down; i++) {
      await clear0(page);
      if (!(await page.getByText('You are on the clock').isVisible())) break;
      const acc = page.getByRole('button', { name: 'Accept', exact: true }).first();
      if (await acc.isVisible()) {
        await acc.click();
        await page.getByRole('dialog').getByRole('button', { name: 'Accept' }).click();
        await expect(page.getByText('Trade completed')).toBeVisible();
        down = true;
      } else await page.getByRole('button', { name: 'Staff picks' }).click();
      await page.waitForTimeout(300);
    }
    test.info().annotations.push({ type: 'trade-down', description: String(down) });
    await clear0(page);
    if (await page.getByText('You are on the clock').isVisible()) {
      await page.locator('[data-pro]').nth(1).click();
      await page.getByRole('button', { name: 'Draft him' }).click();
      await expect(page.getByText(/grade [A-F]/).first()).toBeVisible();
    }
    expect(down).toBe(true);
  });
  await test.step('next season starts, save and reload', async () => {
    await until(page, (h) => h.season === 2027 && h.phase === 'REG');
    const a = await head(page);
    await page.waitForTimeout(2500);
    await page.reload();
    await page.locator('[data-save]').first().click();
    await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
    const b = await head(page);
    expect([b.season, b.week, b.phase, b.user]).toEqual([a.season, a.week, a.phase, a.user]);
  });
  done();
});
/** Moves the draft to the next pick of the player. */
async function clear0(page: Page): Promise<void> {
  const b = page.getByRole('button', { name: 'Go to my next pick' });
  await expect(page.getByText(/on the clock|Draft complete/).first()).toBeVisible({ timeout: 30000 });
  if (await b.isVisible()) await b.click();
  await expect(page.getByText(/You are on the clock|Draft complete/).first()).toBeVisible({ timeout: 30000 });
}
