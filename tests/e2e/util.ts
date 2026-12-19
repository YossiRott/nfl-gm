import { expect, type Page } from '@playwright/test';

/** Collects console errors and crashes; call the returned function at the end of a test. */
export function watch(page: Page): () => void {
  const bad: string[] = [];
  page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // the optional player photos are allowed to fail
    if (m.type() === 'error' && !/static\.www\.nfl\.com|Failed to load resource/.test(m.text() + m.location().url)) bad.push(m.text());
  });
  return () => expect(bad).toEqual([]);
}
export const path = async (page: Page, p: string): Promise<void> => {
  await page.evaluate((x) => void (location.hash = `/${x}`), p);
};
export async function newCareer(page: Page, o: { team?: string; conf?: 'AFC' | 'NFC'; deleg?: string; name?: string } = {}): Promise<void> {
  await page.goto('./');
  await page.getByRole('button', { name: 'New career' }).click();
  await page.getByLabel('Your name').fill(o.name ?? 'Test Coach');
  await page.getByRole('button', { name: 'Next' }).click();
  if (o.conf === 'NFC') await page.getByRole('radio', { name: 'NFC' }).click();
  await page.locator(`[data-team=${o.team ?? 'KC'}]`).click();
  await page.getByRole('button', { name: 'Coach this team' }).click();
  if (o.deleg) await page.getByRole('radio', { name: o.deleg }).click();
  await page.getByRole('button', { name: 'Start career' }).click();
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
}
/** Clears every blocker the way a hurried player would: first answer, staff decides. */
export async function clear(page: Page): Promise<void> {
  for (let i = 0; i < 25; i++) {
    const h = await page.evaluate(() => (window as unknown as { __app: () => { blockers: { link: string }[]; phase: string } | null }).__app());
    const b = h?.blockers[0]?.link;
    if (!b) return;
    const api = (name: string, ...a: unknown[]): Promise<unknown> => page.evaluate(([n, x]) => (window as unknown as { __act: (n: string, ...a: unknown[]) => Promise<unknown> }).__act(n as string, ...(x as unknown[])), [name, a] as const);
    if (b === 'events') {
      await path(page, 'events');
      await page.locator('[data-opt="0"]').first().click();
      await page.waitForTimeout(150);
    } else if (b === 'roster') await api('autoCuts');
    else if (b === 'depth' || b === 'free-agents') {
      await api('fillRoster');
      await api('autoDepth');
    } else if (b === 'cap') await api('autoCuts');
    else if (b === 'draft') await api('draftPick', 0);
    else if (b === 'live') await api('liveFinish');
    else if (b === 'career-end') await api('unretire');
    else return;
  }
}
