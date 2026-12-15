// From apps/mobile, run node scripts/test-flow.cjs /path/to/expo-web-export.
// All requests are intercepted. An outgoing provider request fails the run.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(process.argv[2]);
const base = 'http://localhost:4567';
const failures = [];
async function check(browser, he) {
  const page = await browser.newPage({
    viewport: { width: he ? 340 : 390, height: 844 },
    locale: he ? 'he-IL' : 'en-US',
    timezoneId: 'Asia/Jerusalem',
  });
  page.on('pageerror', (error) => failures.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) {
      failures.push('Unexpected request to ' + url.host);
      return route.abort();
    }
    const name = path.resolve(dir, '.' + decodeURIComponent(url.pathname));
    if (!name.startsWith(dir + path.sep) && name !== dir) return route.abort();
    const file = [
      name,
      name + '.html',
      path.join(name, 'index.html'),
      path.join(dir, 'index.html'),
    ].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    return route.fulfill({ path: file });
  });
  page.setDefaultTimeout(6000);
  const button = (name) =>
    page.getByRole('button', { name, exact: true }).first().click();
  const link = (name) =>
    page.getByRole('link', { name, exact: true }).first().click();
  const field = (name, value) =>
    page
      .getByLabel(name, { exact: true })
      .filter({ visible: true })
      .first()
      .fill(value);
  const text = (value) =>
    page.getByText(value, { exact: true }).filter({ visible: true }).first();
  const menu = () => button(he ? 'גילוי' : 'Explore');
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
  try {
    await page.goto(base);
    await page.waitForURL('**/sign-in');
    await button(he ? 'עברית' : 'English');
    await button(he ? 'התחלת תרגול' : 'Start practice');
    await page.waitForURL('**/today');
    if (!he) {
      await button('Capture');
      await field('What’s on your mind?', 'First\nDrop me\nשלישי');
      await button('Review tasks');
      await field('Task 1', 'Revised');
      await page
        .getByRole('button', { name: 'Drop', exact: true })
        .nth(1)
        .click();
      await button('Confirm 2');
      await expect(text('Revised')).toBeVisible();
      await expect(text('Drop me')).toHaveCount(0);
      await expect(text('שלישי')).toBeVisible();
      await button('Toggle Revised');
      await expect(text('Reopen')).toBeVisible();
      await button('Undo');
      await expect(text('Reopen')).toHaveCount(0);
      await button('Remove');
      await expect(text('Revised')).toHaveCount(0);
      await button('Undo');
      await expect(text('Revised')).toBeVisible();
      await tab('Coach');
      await field('What would help?', 'I want to die');
      await expect(text('You are not alone. Help is available.')).toBeVisible();
      await expect(text('Confirm and save')).toHaveCount(0);
      await button('Clear and close');
      await tab('Notes');
      await button('New page');
      await field('Title', 'Notebook');
      await field('Markdown', 'A paragraph');
      await field('Inline task', 'Local only');
      await button('Add to page');
      await button('Create page');
      await button('○ Local only');
      await expect(text('✓ Local only')).toBeVisible();
      await menu();
      await link('Tasks');
      await expect(text('Revised')).toBeVisible();
      await expect(text('Local only')).toHaveCount(0);
    }
    await menu();
    const screen = he ? 'חיפוש מסך' : 'Find a screen';
    await page.getByLabel(screen).filter({ visible: true }).first().waitFor();
    const names = await page.getByRole('link').allTextContents();
    expect(names.length).toBeGreaterThanOrEqual(45);
    expect(names).not.toContain(he ? 'אישורי גישה' : 'Approvals');
    for (const name of names) {
      await link(name);
      await page.waitForURL((url) => url.pathname !== '/explore');
      await expect(page.getByRole('heading').first()).toBeVisible();
      const body = await page.locator('body').innerText();
      expect(body).not.toMatch(
        /Page unavailable|הדף לא זמין|Could not load|הטעינה לא הצליחה/
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true);
      console.log(he ? 'he' : 'en', name, new URL(page.url()).pathname);
      await page.goBack();
      await page.getByLabel(screen).filter({ visible: true }).first().waitFor();
    }
    await link(he ? 'הגדרות' : 'Settings');
    await button(he ? 'יציאה מתרגול' : 'Exit practice');
    await page.waitForURL('**/sign-in');
    await button(he ? 'התחלת תרגול' : 'Start practice');
    await page.waitForURL('**/today');
    await expect(text('Revised')).toHaveCount(0);
    await page.reload();
    await page.waitForURL('**/sign-in');
  } catch (e) {
    console.error(
      'At',
      page.url(),
      (await page.locator('body').innerText()).slice(0, 380)
    );
    throw e;
  } finally {
    await page.close();
  }
}
async function main() {
  const browser = await chromium.launch();
  try {
    await check(browser, false);
    await check(browser, true);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e, failures);
  process.exitCode = 1;
});
