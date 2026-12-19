import { test } from '@playwright/test';
import { clear, newCareer, path, watch } from './util';
test('quick look', async ({ page }) => {
  test.skip(!process.env.LOOK);
  test.setTimeout(600000);
  const done = watch(page);
  await page.goto('./');
  await page.waitForTimeout(800);
  const s = async (n: string): Promise<void> => void (await page.screenshot({ path: `E:/nfl-gm/.look/${n}.png` }));
  await s('00-start');
  await newCareer(page);
  await page.evaluate(() => (window as unknown as { __act: (n: string, ...a: unknown[]) => Promise<unknown> }).__act('tut', 'off'));
  await clear(page);
  const api = (n: string, ...a: unknown[]): Promise<unknown> => page.evaluate(([x, y]) => (window as unknown as { __act: (n: string, ...a: unknown[]) => Promise<unknown> }).__act(x as string, ...(y as unknown[])), [n, a] as const);
  const pre = async (): Promise<void> => { if (process.env.PRE) for (const c of process.env.PRE.split(';')) {
    const [n, ...a] = c.split(' ');
    await api(n, ...a.map((x) => JSON.parse(x) as unknown));
  } };
  if (!process.env.UNTIL) await pre();
  // UNTIL=PHASE:week moves the career forward first
  if (process.env.UNTIL) for (let i = 0; i < 120; i++) {
    const h = await page.evaluate(() => (window as unknown as { __app: () => { phase: string; week: number; season: number } }).__app());
    const [ph, wk, yr] = process.env.UNTIL.split(':');
    if (h.phase === ph && h.week >= Number(wk || 0) && h.season >= Number(yr || 0)) break;
    await api('advance');
    await clear(page);
  }
  if (process.env.UNTIL) await pre();
  for (const r of (process.env.LOOK ?? '').split(',')) {
    await path(page, r === 'home' ? '' : r);
    await page.waitForTimeout(700);
    // "route@text" taps the element with that text first
    if (process.env.TAP?.startsWith(`${r}@`)) { await page.getByText(process.env.TAP.split('@')[1]).first().click(); await page.waitForTimeout(600); }
    await s(r.replace(/\//g, '_'));
  }
  done();
});
