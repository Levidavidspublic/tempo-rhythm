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
    if (!he) {
      const visit = async (name) => {
        await link(name);
        await page.waitForURL((url) => url.pathname !== '/explore');
      };
      await visit('Projects');
      await field('Project name', 'Design');
      await button('Create project');
      await field('Quick add', 'Outline');
      await button('Add task');
      await button('Open board');
      await expect(text('Outline')).toBeVisible();
      await button('In progress');
      await expect(
        page.getByRole('button', { name: 'In progress', exact: true })
      ).toHaveAttribute('aria-pressed', 'true');
      await menu();
      await visit('Habits');
      await field('Habit name', 'Walk');
      await button('Add habit');
      await link('Walk');
      await expect(text('Last six weeks')).toBeVisible();
      await expect(
        page.getByRole('button', { name: /^Check Walk / })
      ).toHaveCount(42);
      await page
        .getByRole('button', { name: /^Check Walk / })
        .first()
        .click();
      await expect(
        page.getByRole('button', { name: /^Undo Walk / })
      ).toHaveCount(1);
      await menu();
      await visit('Goals');
      await field('Goal', 'A milestone');
      await button('Add goal');
      await link('A milestone');
      await field('Progress · %', '35');
      await button('Save');
      await menu();
      await visit('Goal progress');
      await expect(text('35%')).toBeVisible();
      await menu();
      await visit('Routines');
      await field('Title', 'Two steps');
      await field('One step per line', 'Water\nWalk');
      await button('Create routine');
      await link('Two steps');
      await expect(text('Water')).toBeVisible();
      await button('Next step');
      await expect(text('Walk')).toBeVisible();
      await menu();
      await visit('Modules');
      await field('Title', 'Notebook outline');
      await field('Outline', 'An idea');
      await button('Save draft');
      await button('Approve outline');
      await expect(text('Enabled')).toBeVisible();
      await menu();
      await visit('Templates');
      await button('Notebook outline');
      await expect(text('An idea')).toBeVisible();
      await menu();
      await visit('Template builder');
      await field('Name', 'A template');
      await field('Markdown', 'My {{date}}');
      await button('Save template');
      await button('Edit');
      await field('Name', 'Edited');
      await button('Save template');
      await button('Edited');
      await expect(text('Create page')).toBeVisible();
      await menu();
      await visit('Marketplace');
      await link('Weekly reset');
      await expect(text('Requested permissions')).toBeVisible();
      await menu();
      await visit('Study');
      await field('Question', 'Study-only question');
      await field('Answer', 'Study-only answer');
      await button('Add card');
      await button('Reveal answer');
      await expect(text('Study-only answer')).toBeVisible();
      await button('Got it');
      await menu();
      await visit('Search pages and tasks');
      await field('Tasks and pages', 'Study-only');
      await expect(text('Nothing here yet.')).toBeVisible();
      await menu();
      await visit('Calendar');
      await button('New event');
      await field('Event title', 'Meet');
      await button('Save event');
      await link('Meet');
      await button('Remove');
      await button('Undo');
      await expect(text('Meet')).toBeVisible();
      await menu();
      await visit('Plan my day');
      await field('Intention', 'Start small');
      await button('Commit plan');
      await button('Schedule a block');
      await field('Block title', 'Read');
      await button('Save block');
      await expect(text('Read')).toBeVisible();
      await button('Skip');
      await button('Remove');
      await button('Confirm');
      await expect(text('Read')).toHaveCount(0);
      await menu();
      await visit('Import memory');
      await field('One memory per line', 'Train\n train \nWalk');
      await button('Review');
      await expect(text('Duplicate · train')).toBeVisible();
      await button('Train');
      await button('Keep selected');
      await expect(text('Completed 1 / 1')).toBeVisible();
      await menu();
      await visit('Memory');
      await button('Export Markdown');
      await expect(text('- Train')).toBeVisible();
      await menu();
      await visit('Focus');
      await field('Label (optional)', 'Deep work');
      await button('Start');
      await button('Pause');
      await button('Resume');
      await button('Stop');
      await button('Save elapsed time');
      await expect(text('Deep work')).toBeVisible();
      await menu();
    }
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
