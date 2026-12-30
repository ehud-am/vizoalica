import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { COUNTRY_CODES, mockConsole } from './mock-console.js';

const origin = 'http://127.0.0.1:4173';

test.beforeEach(async ({ page }) => {
  await mockConsole(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
});

test('groups navigation into Analytics and Manage', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(nav.locator('.nav-group')).toHaveCount(2);
  await expect(nav.locator('[data-area="analytics"] a')).toHaveText([
    'Overview',
    'Pages',
    'Actions',
    'Events',
    'Rage clicks',
    'Sources',
    'Campaigns',
    'Goals',
    'Funnels',
    'Geography',
    'Technology',
    'Traffic quality'
  ]);
  await expect(nav.locator('[data-area="manage"] a')).toHaveText(['Websites', 'Spec', 'Health']);
});

test('Analytics screens contain no state-changing controls', async ({ page }) => {
  for (const name of [
    'Overview',
    'Pages',
    'Actions',
    'Events',
    'Rage clicks',
    'Sources',
    'Campaigns',
    'Goals',
    'Funnels',
    'Geography',
    'Technology',
    'Traffic quality'
  ]) {
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('[data-capability]')).toHaveCount(0);
  }
});

test('remembers project, website, and range across a reload', async ({ page }) => {
  const scope = page.getByRole('region', { name: 'Scope' });
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByRole('menuitemradio', { name: /project-2/ }).click();
  await expect(scope.getByLabel('Website')).toBeVisible();
  await page.getByRole('button', { name: /^Last/ }).click();
  await page.getByRole('radio', { name: 'Last 7 days' }).check();
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Project/ })).toHaveAttribute(
    'title',
    'project-2'
  );
  await expect(page.getByRole('button', { name: 'Last 7 days' })).toBeVisible();
});

test('Geography shows every country by full name, a map, and continent totals', async ({
  page
}) => {
  await page.getByRole('link', { name: 'Geography', exact: true }).click();
  const table = page.getByRole('region', { name: 'Locations table' });
  // 25 countries plus Tor and unknown traffic.
  await expect(table.locator('tbody tr')).toHaveCount(COUNTRY_CODES.length + 2);
  await expect(table.getByRole('rowheader', { name: 'United States US' })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Germany DE' })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Tor network' })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Unknown location' })).toBeVisible();
  await expect(table).not.toContainText(/\bT1\b/);
  const map = page.getByRole('figure', { name: 'Page views by country' });
  await expect(map.getByRole('link')).toHaveCount(COUNTRY_CODES.length);
  // No names are printed on the map.
  await expect(map.locator('svg text').filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Continents table' })).toContainText('Europe');
  // Keyboard reachable: focusing a shaded country reads out its value; Enter leads to its row.
  await map.getByRole('link', { name: /^United States/ }).focus();
  await expect(page.locator('.map-readout')).toContainText('United States:');
  // By keyboard, the focused country has a full-strength outline.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(map.locator('a:focus-visible path')).toHaveCSS('stroke-opacity', '1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#country-US')).toBeFocused();
});

test('Geography shows state markers once zoomed in, on the same map', async ({ page }) => {
  await page.getByRole('link', { name: 'Geography', exact: true }).click();
  await page.getByLabel('Website', { exact: true }).selectOption('site-1');
  const map = page.getByRole('figure', { name: 'Page views by country and state' });
  await expect(map).toBeVisible();
  await expect(page.getByRole('region', { name: 'States and provinces' })).toContainText(
    'California'
  );
  await expect(map.locator('[data-map-pin]')).toHaveCount(0);
  await map.getByRole('button', { name: 'Zoom in' }).click();
  await map.getByRole('button', { name: 'Zoom in' }).click();
  await expect(map.locator('[data-map-pin]')).toHaveCount(6);
  // A focused marker shows its value beside it, not only on hover.
  const frame = (await map.locator('svg[aria-label]').boundingBox())!;
  for (let drag = 0; drag < 3; drag += 1) {
    await page.mouse.move(frame.x + 200, frame.y + 150);
    await page.mouse.down();
    await page.mouse.move(frame.x + 430, frame.y + 280, { steps: 8 });
    await page.mouse.up();
  }
  await page.mouse.move(2, 2);
  const marker = map.getByRole('img', { name: /^Texas/ });
  await marker.focus();
  const value = (await marker.getAttribute('aria-label'))!;
  await expect(map.locator('.map-readout')).toHaveText(value);
  const tip = map.locator('svg text').filter({ hasText: value.split(':')[0]!, visible: true });
  await expect(tip.first()).toBeVisible();
  await page.waitForTimeout(300);
  const [at, near] = [(await marker.boundingBox())!, (await tip.first().boundingBox())!];
  expect(Math.abs(at.x - near.x) + Math.abs(at.y - near.y)).toBeLessThan(200);
  // The value follows the marker when the map moves, and focus stays on the map when it goes away.
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(400);
  const [moved, beside] = [(await marker.boundingBox())!, (await tip.first().boundingBox())!];
  expect(moved.x).not.toBe(at.x);
  expect(Math.abs(moved.x - beside.x) + Math.abs(moved.y - beside.y)).toBeLessThan(200);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await expect(map.locator('[data-map-pin]')).toHaveCount(0);
  await expect(map.locator('svg[aria-label]')).toBeFocused();
  await expect(map.locator('svg text').filter({ visible: true })).toHaveCount(0);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((item) => ['critical', 'serious'].includes(item.impact ?? '')),
      scheme
    ).toEqual([]);
  }
  await page.reload();
  await expect(page.getByLabel('Website', { exact: true })).toHaveValue('site-1');
});

test('Geography fits at phone width and passes axe in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole('link', { name: 'Geography', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Locations table' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((item) => ['critical', 'serious'].includes(item.impact ?? '')),
      scheme
    ).toEqual([]);
  }
});

test('deleting a website is a keyboard-only, named confirmation that returns focus', async ({
  page
}) => {
  await page.goto('/#/manage/websites/site-1');
  await expect(page.getByRole('heading', { level: 1, name: /Docs/ })).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Delete website…' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Delete Docs?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Website Docs deleted/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Websites' })).toBeVisible();
});

test('never contacts anything outside the local console', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'))
      outside.push(url);
  });
  for (const address of [
    'analytics/overview',
    'analytics/geography',
    'analytics/technology',
    'manage/websites',
    'manage/websites/site-1',
    'manage/websites/site-1/edit',
    'manage/websites/site-1/install',
    'manage/health'
  ]) {
    await page.goto(`/#/${address}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('.skeleton')).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(outside).toEqual([]);
});
