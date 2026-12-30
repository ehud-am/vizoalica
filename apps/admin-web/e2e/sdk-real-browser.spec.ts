import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * The built SDK bundle in a real browser, where keyboard activation, history navigation, and
 * fragment routes behave as they do for visitors (jsdom only approximates them). Needs
 * `pnpm browser-sdk:build`, which CI runs before the end-to-end tests.
 */
const bundlePath = resolve(process.cwd(), '../../packages/browser-sdk/dist/vizoalica.js');
if (!existsSync(bundlePath))
  throw new Error(
    'Build the SDK first: pnpm browser-sdk:build (this spec tests the built bundle).'
  );
const bundle = readFileSync(bundlePath, 'utf8');
const ORIGIN = 'http://sdk-test.example';
const INGEST = 'http://ingest.example/v1/events:batch';

const pageHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shop</title>
<script async src="${ORIGIN}/vizoalica.js" data-endpoint="${INGEST}" data-source="src" data-project="proj"
  data-token-url="/token" data-consent="analytics-granted"></script></head>
<body>
  <nav>
    <a href="#/pricing">Pricing</a>
    <a href="#/orders/8841">First order</a>
    <a href="#/orders/8842">Second order</a>
    <button type="button" data-path="/docs">Docs</button>
    <button type="button" data-path="/docs/start">Start</button>
    <a data-spa href="/spa-target">Router link</a>
  </nav>
  <button type="button" data-vizoalica-action="Buy now">cart</button>
  <button type="button" data-vizoalica-ignore>Delete jane@example.com</button>
  <a href="https://other.example/pricing?utm=demo#top">Elsewhere</a>
  <input type="text" aria-label="Note">
  <script>
    document.querySelectorAll('button[data-path]').forEach((b) =>
      b.addEventListener('click', () => history.pushState({}, '', b.dataset.path)));
    document.querySelector('a[href^="https://other"]').addEventListener('click', (e) => e.preventDefault());
    // A single-page router such as VitePress's: it handles link clicks in a capture listener on
    // window, so it has already navigated by the time a document-level listener sees the click.
    window.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-spa]');
      if (!link) return;
      e.preventDefault();
      history.pushState({}, '', link.getAttribute('href'));
    }, true);
  </script>
</body></html>`;

type Sent = Array<Array<{ type: string; data: any }>>;

test('reports pages and actions from the built bundle in a real browser', async ({ page }) => {
  const posts: Sent = [];
  await page.route(`${ORIGIN}/vizoalica.js`, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: bundle })
  );
  await page.route(`${ORIGIN}/`, (route) =>
    route.fulfill({ contentType: 'text/html', body: pageHtml })
  );
  await page.route(INGEST, async (route) => {
    posts.push(JSON.parse(route.request().postData() ?? '[]'));
    await route.fulfill({ status: 202, body: '{}' });
  });
  await page.route(`${ORIGIN}/token`, (route) => route.fulfill({ status: 404, body: '' }));

  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => Boolean((window as any).vizoalica));
  const settle = () => page.waitForTimeout(250);
  await settle();

  await page.getByRole('link', { name: 'Pricing' }).click();
  await settle();
  await page.getByRole('link', { name: 'First order' }).click();
  await settle();
  await page.getByRole('link', { name: 'Second order' }).click();
  await settle();
  await page.getByRole('button', { name: 'Docs' }).click();
  await settle();
  await page.getByRole('button', { name: 'Start' }).click();
  await settle();
  await page.getByRole('link', { name: 'Router link' }).click();
  await settle();
  // A real keyboard activation of a named control, then things that must not be recorded.
  await page.getByRole('button', { name: 'cart' }).focus();
  await page.keyboard.press('Enter');
  await settle();
  await page.getByRole('button', { name: 'Delete jane@example.com' }).click();
  await page.getByRole('textbox', { name: 'Note' }).fill('a private note');
  await page.getByRole('textbox', { name: 'Note' }).click();
  await page.getByRole('link', { name: 'Elsewhere' }).click();
  await settle();
  await page.goBack();
  await settle();

  const events = posts.flat();
  const views = events
    .filter((e) => e.type.endsWith('page_view.v1'))
    .map((e) => e.data.page.url_path);
  // Each screen once (the two orders are one page), and back returns to /docs.
  expect(views).toEqual([
    '/',
    '/#/pricing',
    '/#/orders/:id',
    '/docs',
    '/docs/start',
    '/spa-target',
    '/docs/start'
  ]);

  const actions = events.filter((e) => e.type.endsWith('action.v1'));
  const names = actions.map((e) => e.data.action.name);
  expect(names).toEqual([
    'Pricing',
    'First order',
    'Second order',
    'Docs',
    'Start',
    'Router link',
    'Buy now',
    'Elsewhere'
  ]);
  expect(actions.find((e) => e.data.action.name === 'Elsewhere')!.data.action).toEqual({
    name: 'Elsewhere',
    kind: 'link',
    destination: {
      url_origin: 'https://other.example',
      url_path: '/pricing'
    }
  });
  // A click belongs to the page it happened on, even when the router navigates first.
  const pageOf = (name: string) =>
    actions.find((e) => e.data.action.name === name)!.data.page.url_path;
  expect(pageOf('Router link')).toBe('/docs/start');
  expect(pageOf('Buy now')).toBe('/spa-target');
  // Actions travel in their own requests, never mixed with page views.
  expect(
    posts.filter((batch) => new Set(batch.map((e) => e.type.endsWith('action.v1'))).size > 1)
  ).toEqual([]);
  // Nothing typed, ignored, or query-shaped was sent.
  const wire = JSON.stringify(posts);
  for (const secret of ['a private note', 'jane@example.com', 'utm=demo', '8841', '8842'])
    expect(wire, secret).not.toContain(secret);
});

async function openWithBundle(
  page: import('@playwright/test').Page,
  path: string,
  posts: Sent,
  options: { html?: string } = {}
) {
  await page.route(`${ORIGIN}/vizoalica.js`, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: bundle })
  );
  await page.route(`${ORIGIN}/**`, (route) => {
    if (route.request().url().endsWith('/vizoalica.js')) return route.fallback();
    if (route.request().url().endsWith('/token')) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'text/html', body: options.html ?? pageHtml });
  });
  await page.route(INGEST, async (route) => {
    posts.push(JSON.parse(route.request().postData() ?? '[]'));
    await route.fulfill({ status: 202, body: '{}' });
  });
  await page.goto(`${ORIGIN}${path}`);
  await page.waitForTimeout(400);
}

test('sends the cleaned campaign on the landing page view only, from the built bundle', async ({
  page
}) => {
  const posts: Sent = [];
  await openWithBundle(
    page,
    '/?utm_source=Newsletter&utm_medium=email&utm_campaign=Spring-Sale&utm_term=shoes&token=query-secret',
    posts
  );
  await page.getByRole('link', { name: 'Pricing' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Docs' }).click();
  await page.waitForTimeout(300);

  const views = posts.flat().filter((e) => e.type.endsWith('page_view.v1'));
  expect(views.length).toBeGreaterThanOrEqual(3);
  expect(views[0]!.data.campaign).toEqual({
    source: 'newsletter',
    medium: 'email',
    campaign: 'spring-sale'
  });
  expect(views.slice(1).filter((e) => e.data.campaign)).toEqual([]);
  const wire = JSON.stringify(posts);
  for (const unread of ['shoes', 'utm_term', 'query-secret', 'token='])
    expect(wire, unread).not.toContain(unread);
});

test('?vizoalica_ignore=1 silences the built bundle, and sticks until it is turned off', async ({
  page
}) => {
  const posts: Sent = [];
  await openWithBundle(page, '/?vizoalica_ignore=1', posts);
  await page.getByRole('link', { name: 'Pricing' }).click();
  await page.getByRole('button', { name: 'cart' }).click();
  await page.waitForTimeout(400);
  expect(posts).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('vizoalica.ignore'))).toBe('1');

  // A later visit without the parameter is still silent.
  await page.goto(`${ORIGIN}/pricing`);
  await page.waitForTimeout(400);
  expect(posts).toEqual([]);

  // Turning it off restores counting, and clears the stored value.
  await page.goto(`${ORIGIN}/?vizoalica_ignore=0`);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem('vizoalica.ignore'))).toBeNull();
  expect(posts.flat().filter((e) => e.type.endsWith('page_view.v1'))).toHaveLength(1);
});
