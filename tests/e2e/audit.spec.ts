import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { clear, newCareer, path, watch } from './util';

const SCREENS = ['', 'inbox', 'stories', 'guide', 'team', 'roster', 'injuries', 'practice-squad', 'captains', 'chemistry', 'inactives', 'depth', 'trends', 'game', 'scouting', 'practice', 'plan', 'live', 'league', 'standings', 'standings/playoffs', 'schedule', 'leaders', 'team-stats', 'power', 'teams', 'club/8', 'news', 'transactions', 'history', 'records', 'awards', 'hof', 'legacy', 'office', 'cap', 'contracts', 'free-agents', 'trades/8', 'trade-offers', 'draft/class', 'draft/board', 'staff', 'owner', 'business', 'coach', 'achievements', 'season-review', 'delegation', 'saves', 'settings', 'player/60'];
for (const [theme, width] of [['Dark', 390], ['Light', 320]] as const) test(`accessibility and layout, ${theme}, ${width} px`, async ({ page }) => {
  test.setTimeout(400000);
  const done = watch(page);
  await page.setViewportSize({ width, height: 664 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: theme }).click();
  if (width === 320) await page.getByRole('radio', { name: 'Larger' }).click();
  await newCareer(page, { team: 'LV' });
  await clear(page);
  const act = (n: string, ...a: unknown[]): Promise<unknown> => page.evaluate(([x, y]) => (window as never as { __act: (n: string, ...a: unknown[]) => Promise<unknown> }).__act(x as string, ...(y as unknown[])), [n, a] as const);
  await act('tut', 'off');
  await act('advance');
  await clear(page);
  await act('live', 'coach');
  const bad: string[] = [];
  for (const s of SCREENS) {
    await path(page, s);
    await page.waitForTimeout(450);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    for (const v of r.violations) bad.push(`${s || 'home'}: ${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => `${n.target.join(' ')} ${String(n.any[0]?.message ?? '').slice(0, 130)}`).join(' | ')}`);
    bad.push(...(await page.evaluate((name) => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`${name}: page scrolls sideways`);
      const main = document.getElementById('scroll');
      if (main && main.scrollWidth > main.clientWidth + 1) out.push(`${name}: content wider than the screen (${main.scrollWidth} > ${main.clientWidth})`);
      if (name === 'live') for (const e of document.querySelectorAll<HTMLElement>('#scroll *')) { const b = e.getBoundingClientRect(); if (b.right > innerWidth + 2 && !e.closest('.hscroll') && out.length < 4) out.push(`wide: ${e.className.toString().slice(0, 90)} ${Math.round(b.right)}`); }
      for (const e of document.querySelectorAll<HTMLElement>('button, a, input, select')) {
        const b = e.getBoundingClientRect();
        if (b.width && b.height < 43.5 && e.getAttribute('type') !== 'file' && !e.closest('[data-small-ok]')) out.push(`${name}: target ${Math.round(b.width)}x${Math.round(b.height)} "${(e.innerText || e.ariaLabel || e.tagName).slice(0, 24).replace(/\n/g, ' ')}"`);
      }
      return [...new Set(out)].slice(0, 5);
    }, s || 'home')));
  }
  expect(bad, bad.join('\n')).toEqual([]);
  done();
});
