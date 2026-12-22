import { expect, test } from '@playwright/test';
import { mockConsole } from './mock-console.js';

test.beforeEach(async ({ page }) => {
  await mockConsole(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
});

test('Funnels is in the Analytics navigation and draws a Sankey with a step table', async ({
  page
}) => {
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('link', { name: 'Funnels', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Funnels' })).toBeVisible();
  // Funnels belong to one website.
  await page
    .getByRole('region', { name: 'Scope' })
    .getByLabel('Website')
    .selectOption({ index: 1 });
  await expect(page.getByRole('img', { name: /Trial funnel: 120 visitors entered/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Trial steps' })).toContainText('Start free trial');
  if (process.env.FUNNEL_SHOT)
    await page.screenshot({ path: process.env.FUNNEL_SHOT, fullPage: true });
});
