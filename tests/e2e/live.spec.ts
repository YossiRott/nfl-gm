import { expect, test } from '@playwright/test';
import { clear, newCareer, path, watch } from './util';

/** Checks the published site: LIVE=https://... npx playwright test live. Skipped otherwise. */
const url = process.env.LIVE ?? '';
test('published site', async ({ page, context, browserName }) => {
  test.skip(!url, 'set LIVE to the published address');
  const done = watch(page);
  await page.goto(url);
  await expect(page.getByTestId('offline-ready')).toBeVisible({ timeout: 90000 });
  await newCareer(page, { team: 'BUF', url });
  await page.waitForTimeout(2000);
  // WebKit cannot reload with Playwright's offline switch; offline.spec.ts covers it with a server that is shut down
  if (browserName === 'chromium') {
    await context.setOffline(true);
    await page.reload();
    await page.locator('[data-save]').first().click();
    await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible({ timeout: 30000 });
  }
  await clear(page);
  await path(page, 'game');
  await page.locator('[data-mode=quick]').click();
  await expect(page).toHaveURL(/result/, { timeout: 30000 });
  await expect(page.getByText(/seats filled/)).toBeVisible();
  done();
});
