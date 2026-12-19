import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { AddressInfo, Socket } from 'node:net';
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
export async function newCareer(page: Page, o: { team?: string; conf?: 'AFC' | 'NFC'; deleg?: string; name?: string; url?: string } = {}): Promise<void> {
  await page.goto(o.url ?? './');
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
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await path(page, 'events');
      await page.locator('[data-opt="0"]').first().click();
      await page.waitForTimeout(150);
    } else if (b === 'cuts') await api('autoCuts');
    else if (b === 'depth' || b === 'free-agents') {
      await api('signNeeds');
      await api('fillRoster');
      await api('autoDepth');
    } else if (b === 'cap') await api('capFix');
    else if (b === 'draft') await api('draftPick', 0);
    else if (b === 'live') await api('liveFinish');
    else if (b === 'career-end') await api('unretire');
    else return;
  }
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** A tiny server for dist/ that a test can switch off in the middle. */
export async function serve(): Promise<{ url: string; stop: () => Promise<void> }> {
  const open = new Set<Socket>();
  const srv = createServer((q, r) => {
    const f = join('dist', decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!existsSync(f) || !statSync(f).isFile()) return void r.writeHead(404).end();
    r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
  });
  srv.on('connection', (s) => { open.add(s); s.on('close', () => open.delete(s)); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`, stop: () => new Promise<void>((ok) => { srv.close(() => ok()); open.forEach((s) => s.destroy()); }) };
}
