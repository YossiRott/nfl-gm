import { expect, test } from '@playwright/test';
import { clear, newCareer, path, serve, watch } from './util';

/** The flight test: install online once, then everything in airplane mode. */
test('full game works offline', async ({ page }) => {
  const site = await serve();
  const done = watch(page);
  await page.goto(site.url);
  await expect(page.getByTestId('offline-ready')).toBeVisible({ timeout: 60000 });
  await newCareer(page, { team: 'BUF', url: site.url });
  await page.waitForTimeout(1500);
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(site.url) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  // the server is really gone from here on, as on a plane (WebKit cannot reload with Playwright's own offline switch)
  await site.stop();
  expect(await page.evaluate(() => fetch('./definitely-not-cached.txt').then(() => true, () => false))).toBe(false);
  await page.reload();
  await page.locator('[data-save]').first().click();
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
  await clear(page);
  await path(page, 'game');
  await page.locator('[data-mode=coach]').click();
  await expect(page.getByTestId('score0')).toBeVisible({ timeout: 20000 });
  for (let i = 0; i < 400; i++) {
    if (await page.evaluate(() => location.hash.includes('result'))) break;
    const b = page.locator('[data-play]:visible, [data-testid=defend]:visible, [data-speech]:visible, [data-next]:visible').first();
    if (await b.isVisible().catch(() => false)) await b.click({ timeout: 2000 }).catch(() => undefined);
    else await page.waitForTimeout(40);
  }
  await expect(page).toHaveURL(/result/, { timeout: 20000 });
  const h0 = await page.evaluate(() => { const h = (window as never as { __app: () => { week: number; season: number } }).__app(); return { w: h.week, s: h.season }; });
  await path(page, '');
  await page.evaluate(() => (window as never as { __act: (n: string) => Promise<unknown> }).__act('advance'));
  await clear(page);
  await expect.poll(() => page.evaluate(() => (window as never as { __app: () => { week: number } }).__app().week)).toBeGreaterThanOrEqual(h0.w);
  const before = await page.evaluate(() => { const h = (window as never as { __app: () => { week: number; teams: { w: number; l: number; t: number }[]; user: number } }).__app(); return [h.week, h.teams.map((t) => `${t.w}-${t.l}-${t.t}`).join()]; });
  await page.waitForTimeout(2500);
  await page.reload();
  await page.locator('[data-save]').first().click();
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
  const after = await page.evaluate(() => { const h = (window as never as { __app: () => { week: number; teams: { w: number; l: number; t: number }[]; user: number } }).__app(); return [h.week, h.teams.map((t) => `${t.w}-${t.l}-${t.t}`).join()]; });
  expect(after).toEqual(before);
  expect(outside.filter((u) => !u.includes('nfl.com'))).toEqual([]);
  done();
});
