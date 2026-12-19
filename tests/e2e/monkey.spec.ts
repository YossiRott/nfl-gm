import { expect, test } from '@playwright/test';
import { clear, newCareer, path, watch } from './util';

const MIN = Number(process.env.MONKEY_MIN ?? 3);
/** Random taps for several minutes: no crash, no console error, no dead end. */
test('monkey test', async ({ page }) => {
  test.setTimeout((MIN + 2) * 60000);
  const done = watch(page);
  let seed = Number(process.env.SEED ?? 11);
  const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  await newCareer(page, { team: 'GB', conf: 'NFC' });
  page.on('dialog', (d) => void d.dismiss());
  const trail: string[] = [];
  const end = Date.now() + MIN * 60000;
  let n = 0;
  const seen = new Set<string>();
  while (Date.now() < end) {
    n++;
    const r = rnd();
    seen.add((await page.evaluate(() => location.hash)).split('/')[1] ?? '');
    if (n % 40 === 0) { await page.keyboard.press('Escape'); await path(page, ''); }
    if (n % 25 === 0) {
      await clear(page);
      await page.evaluate(() => (window as never as { __act: (n: string) => Promise<unknown> }).__act('advance'));
    }
    const what = await page.evaluate((x) => {
      const box = document.querySelector('[role=dialog]') ?? document.body;
      const l = [...box.querySelectorAll<HTMLElement>('button, a, input, select, [role=radio]')].filter((e) => {
        const b = e.getBoundingClientRect();
        // leaving the career or opening a file picker ends the test, not the app
        return b.width > 0 && b.height > 0 && !(e as HTMLButtonElement).disabled && !/Delete|Exit to start|Start screen|Import|Export|Share|Update|Download/i.test(`${e.innerText} ${e.ariaLabel ?? ''}`) && (e as HTMLInputElement).type !== 'file';
      });
      if (!l.length) return 'nothing to tap';
      const e = l[Math.floor(x * l.length)];
      const name = `${location.hash} ${e.tagName} ${(e.innerText || e.ariaLabel || '').slice(0, 30).replace(/\n/g, ' ')}`;
      if (e instanceof HTMLSelectElement) {
        e.selectedIndex = Math.floor(x * 7919) % Math.max(1, e.options.length);
        e.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (e instanceof HTMLInputElement && e.type === 'range') {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, String(Number(e.min) + (Number(e.max) - Number(e.min)) * ((x * 7919) % 1)));
        e.dispatchEvent(new Event('input', { bubbles: true }));
      } else e.click();
      return name;
    }, r);
    trail.push(what);
    if (await page.getByText('This screen has a problem').isVisible()) throw new Error(`crashed after: ${trail.slice(-6).join(' > ')}`);
    await page.waitForTimeout(25);
  }
  console.log(`${n} taps, ${seen.size} screens, reached ${await page.evaluate(() => { const h = (window as never as { __app: () => { season: number; phase: string; week: number } }).__app(); return `${h?.season} ${h?.phase} ${h?.week}`; })}`);
  await page.keyboard.press('Escape');
  await path(page, 'roster');
  await expect(page.locator('main')).toBeVisible();
  done();
});
