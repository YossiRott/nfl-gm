import { test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { clear, newCareer, path, watch } from './util';

const act = (p: Page, n: string, ...a: unknown[]): Promise<{ ok: boolean; data?: unknown }> => p.evaluate(([x, y]) => (window as never as { __act: (n: string, ...a: unknown[]) => Promise<{ ok: boolean }> }).__act(x as string, ...(y as unknown[])), [n, a] as const);
const head = (p: Page): Promise<{ phase: string; week: number; season: number }> => p.evaluate(() => (window as never as { __app: () => { phase: string; week: number; season: number } }).__app());

/** npm run screenshots: every screen, light and dark, on the iPhone profile. */
for (const theme of ['dark', 'light'] as const) test(`screenshots ${theme}`, async ({ page }) => {
  test.skip(!process.env.SHOTS);
  test.setTimeout(900000);
  const done = watch(page);
  const dir = `screenshots/${theme}`;
  mkdirSync(dir, { recursive: true });
  let n = 0;
  const shot = async (name: string): Promise<void> => {
    await page.waitForTimeout(650);
    await page.screenshot({ path: `${dir}/${String(++n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 78, scale: 'css' });
  };
  const at = async (p: string, name = p.replace(/\//g, '-')): Promise<void> => { await path(page, p); await shot(name); };
  const until = async (ph: string, wk = -9): Promise<void> => {
    for (let i = 0; i < 150; i++) {
      await clear(page);
      const h = await head(page);
      if (h.phase === ph && h.week >= wk) return;
      await act(page, 'advance');
    }
  };
  await page.goto('./');
  if (theme === 'light') {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Light' }).click();
    await page.goto('./');
  }
  await shot('start');
  await page.getByRole('button', { name: 'New career' }).click();
  await shot('new-career-coach');
  await page.getByRole('button', { name: 'Next' }).click();
  await shot('new-career-team');
  await page.locator('[data-team=BAL]').click();
  await shot('new-career-preview');
  await page.getByRole('button', { name: 'Coach this team' }).click();
  await shot('new-career-settings');
  await newCareer(page, { team: theme === 'dark' ? 'KC' : 'DAL', conf: theme === 'dark' ? 'AFC' : 'NFC' });
  await shot('home-first-visit');
  await act(page, 'tut', 'off');
  if (await page.evaluate(() => !!(window as never as { __app: () => { cards?: number } }).__app().cards)) await at('events');
  await clear(page);
  await at('', 'home');
  for (const r of ['team', 'game', 'league', 'office', 'scouting', 'practice', 'plan', 'depth', 'roster', 'inactives', 'captains', 'chemistry', 'practice-squad', 'compare', 'guide', 'delegation', 'settings', 'saves']) await at(r);
  await act(page, 'live', 'coach');
  await act(page, 'liveAuto', 'n', 9);
  await at('live', 'live-game');
  for (let i = 0; i < 60; i++) {
    if (await page.locator('[data-play]').first().isVisible()) break;
    await act(page, 'liveStep', {});
    await page.waitForTimeout(60);
  }
  await shot('live-play-cards');
  await act(page, 'liveAuto', 'half');
  for (let i = 0; i < 25 && !(await page.locator('[data-speech]').first().isVisible()); i++) { await act(page, 'liveStep', {}); await page.waitForTimeout(80); }
  await shot('live-half-time');
  const r = await act(page, 'liveFinish');
  await at(`result/2026/${String(r.data)}`, 'game-report');
  await act(page, 'pressOpen', 'post');
  await at('press');
  await until('REG', 8);
  for (const x of ['inbox', 'injuries', 'news', 'stories', 'transactions', 'standings', 'standings/playoffs', 'schedule', 'leaders', 'team-stats', 'power', 'teams', 'club/4', 'trends', 'records', 'cap', 'contracts', 'trades/5', 'trade-offers', 'draft/class', 'staff', 'owner', 'business', 'coach', 'achievements', 'free-agents']) await at(x);
  await path(page, 'contracts');
  await page.waitForTimeout(500);
  const pid = await page.evaluate(() => Number(document.querySelector('[data-pid]')?.getAttribute('data-pid') ?? 0));
  const star = pid || 100;
  await at(`player/${star}`, 'player');
  if ((await act(page, 'nego', star)).ok) await at(`nego/${star}`, 'negotiation');
  await at(`finder/${star}`, 'trade-finder');
  await until('END');
  for (const x of ['season-review', 'awards', 'history', 'hof', 'legacy']) await at(x);
  await until('FA');
  await at('free-agents', 'free-agency');
  await until('DRAFT');
  for (const x of ['draft/room', 'draft/mock', 'draft/board']) await at(x);
  await until('CAMP');
  await act(page, 'advance');
  await act(page, 'advance');
  await at('camp');
  await until('PRE');
  await at('cuts');
  await act(page, 'retire');
  await at('career-end');
  done();
});
