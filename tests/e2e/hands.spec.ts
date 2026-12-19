import { expect, test, type Page } from '@playwright/test';
import { newCareer, path, watch } from './util';

type H = { season: number; phase: string; week: number; day: number; blockers: { link: string; text: string }[]; fired?: boolean; gameDue?: boolean; live?: boolean; fantasy?: unknown };
const head = (p: Page): Promise<H> => p.evaluate(() => (window as never as { __app: () => H }).__app());
const tap = async (p: Page, name: string | RegExp): Promise<boolean> => {
  const b = p.getByRole('button', { name }).first();
  if (!(await b.isVisible())) return false;
  await b.click();
  return true;
};
const yes = async (p: Page): Promise<void> => void (await p.getByRole('dialog').getByRole('button').last().click());

/** Plays with the buttons on the screen only. A state that the interface cannot leave fails the test. */
async function play(page: Page, goal: (h: H) => boolean, max: number): Promise<void> {
  let same = 0;
  let last = '';
  for (let i = 0; i < max; i++) {
    const h = await head(page);
    if (goal(h)) return;
    const b = h.blockers[0];
    const key = JSON.stringify([h.season, h.phase, h.week, h.day, h.blockers]);
    same = key === last ? same + 1 : 0;
    last = key;
    if (same > 12) throw new Error(`stuck: ${key} on ${page.url()}`);
    if (h.phase === 'DRAFT' && !b) {
      await path(page, 'draft/room');
      await page.waitForTimeout(250);
      if (await tap(page, 'Staff finishes the draft')) { await yes(page); await page.waitForTimeout(600); } else { await path(page, ''); await tap(page, h.phase ? /Next|Go to|Finish|Start|OTA|Draft/ : 'x'); await page.waitForTimeout(400); }
      continue;
    }
    if (!b) {
      await path(page, '');
      await page.waitForTimeout(120);
      if (await tap(page, 'Go to the game')) {
        await page.locator('[data-mode=quick]').click();
        await page.waitForTimeout(250);
      } else {
        await page.getByRole('button', { name: 'Sim', exact: true }).click();
        await page.getByRole('dialog').getByRole('button').filter({ hasText: /Next|Advance|Sim to: Next decision/ }).first().click();
        await expect(page.getByText('Simulating')).toBeHidden({ timeout: 60000 });
        await page.waitForTimeout(150);
      }
      continue;
    }
    await path(page, '');
    await page.waitForTimeout(100);
    // the red button on Home has to lead to the screen that solves it
    await page.locator('main button').first().click();
    await page.waitForTimeout(250);
    if (b.link === 'events') await page.locator('[data-opt="0"]').first().click();
    else if (b.link === 'cuts') { await tap(page, 'Staff decides'); await yes(page); }
    else if (b.link === 'cap') { await tap(page, 'Let the staff fix it'); await yes(page); }
    else if (b.link === 'depth') { if (!(await tap(page, 'Sign a replacement'))) await tap(page, /staff|Auto-fill/); }
    else if (b.link === 'free-agents') await tap(page, 'Let the staff fill the roster');
    else if (b.link === 'practice-squad') await tap(page, 'Release');
    else if (b.link === 'draft') await tap(page, 'Staff picks');
    else if (b.link === 'fantasy') { await tap(page, 'Staff drafts the rest'); await yes(page); await page.waitForTimeout(4000); }
    else if (b.link === 'career-end') { await tap(page, 'Take the job'); await yes(page); }
    else throw new Error(`no idea how to solve ${JSON.stringify(b)}`);
    await page.waitForTimeout(200);
  }
  throw new Error(`goal not reached: ${JSON.stringify({ ...(await head(page)), teams: 0 }).slice(0, 400)}`);
}
test('two full seasons with on-screen buttons only, doing everything yourself', async ({ page }) => {
  test.setTimeout(900000);
  const done = watch(page);
  await newCareer(page, { team: 'CLE', deleg: 'I do it all' });
  if (await page.getByRole('button', { name: 'Turn off tips' }).isVisible()) await page.getByRole('button', { name: 'Turn off tips' }).click();
  await play(page, (h) => h.season === 2028 && h.phase === 'REG' && h.week > 2, 900);
  done();
});
test('fantasy draft start, a season, then export and import', async ({ page }) => {
  test.setTimeout(600000);
  const done = watch(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'New career' }).click();
  await page.getByRole('radio', { name: /Rebuild from scratch/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.locator('[data-team=NYJ]').click();
  await page.getByRole('button', { name: 'Coach this team' }).click();
  await page.getByRole('button', { name: 'Start career' }).click();
  await expect(page.getByText('Round 1 of 53')).toBeVisible({ timeout: 30000 });
  await play(page, (h) => h.phase === 'REG' && h.week > 3, 300);
  await path(page, 'saves');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export save' }).click()]);
  const at = await file.path();
  const a = await head(page);
  await page.getByTestId('import').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(at) });
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
  const b = await head(page);
  expect([b.season, b.week, b.phase]).toEqual([a.season, a.week, a.phase]);
  done();
});
