import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index.js';
import type { Env, R2Bucket } from '../src/env.js';
import { resetDailySaltCache } from '../src/analytics/daily-visitor.js';
import { D1Repositories } from '../src/storage/d1-repositories.js';
import { suppress, type ProgressRow } from '../src/storage/region-rollups.js';
import { d1, freshDatabase } from './support/sqlite-d1.js';

/** State and province counts through the real Worker and schema. */
const ADMIN = 'admin-secret-0123456789abcdefghijklmn';
const ORIGIN = 'https://shop.test';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36';
const DIGEST = 'analytics-digest-secret-0123456789abcd';
const day = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const now = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();

const rows = (region: string, visitors: number, country = 'US'): ProgressRow[] =>
  Array.from({ length: visitors }, (_, i) => ({ country, region, token: region + i, views: 2 }));
const result = (...all: ProgressRow[][]) =>
  Object.fromEntries(suppress(all.flat()).map((r) => [r.region, r.views]));

describe('suppression', () => {
  it('releases 10 visitors and folds 9 into Other', () => {
    expect(result(rows('TX', 10), rows('CA', 12), rows('NV', 9), rows('OR', 9))).toEqual({
      CA: 24,
      TX: 20,
      Other: 36
    });
  });
  it('widens a small Other so it cannot be subtracted out', () => {
    expect(result(rows('CA', 20), rows('TX', 11), rows('NV', 3))).toEqual({ CA: 40, Other: 28 });
  });
  it('keeps one Other row when nothing reaches the minimum, and never names Unknown', () => {
    expect(result(rows('TX', 4), rows('Unknown', 30))).toEqual({ Other: 68 });
    expect(result(rows('TX', 3))).toEqual({ Other: 6 });
  });
  it('counts one visitor in two small subdivisions once toward Other', () => {
    const same = rows('NV', 6).map((row) => ({ ...row, region: 'OR' }));
    expect(result(rows('CA', 15), rows('NV', 6), same)).toEqual({ Other: 54 });
  });
});

function environment({ enabled = true } = {}) {
  const sqlite = freshDatabase();
  sqlite.exec(`
    INSERT INTO quota_policies VALUES ('q1', 131072, 25, 25, 100, 100000, 25, 256, 7);
    INSERT INTO projects VALUES ('p1','Shop','demo',7,'q1','active');
    INSERT INTO sources (id, project_id, name, public_source_key, allowed_origins_json, status, quota_policy_id, created_at, updated_at, regions_enabled) VALUES ('s1','p1','Storefront','shop-key','["${ORIGIN}"]','active','q1','t','t',${enabled ? 1 : 0});
  `);
  const bucket: R2Bucket = {
    async put() {},
    async list() {
      return { objects: [], truncated: false };
    },
    async delete() {}
  };
  const env = {
    VIZOALICA_DB: d1(sqlite),
    VIZOALICA_EVENTS: bucket,
    VIZOALICA_TOKEN_SECRET: 'test-token-secret-0123456789abcdefgh',
    VIZOALICA_ADMIN_SECRET: ADMIN,
    VIZOALICA_ANALYTICS_DIGEST_SECRET: DIGEST,
    VIZOALICA_DEMO_MODE: 'true'
  } as unknown as Env;
  return { env, sqlite };
}

let n = 0;
async function view(
  env: Env,
  visitor: number,
  {
    country = 'US',
    regionCode = 'TX' as unknown,
    consent = 'analytics-granted',
    agent = CHROME,
    id = `evt-rg-${++n}`
  } = {}
) {
  const request = new Request('https://worker.test/v1/events:batch', {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'application/cloudevents-batch+json',
      'user-agent': agent,
      'x-vizoalica-source': 'shop-key',
      'cf-connecting-ip': `203.0.113.${visitor}`
    },
    body: JSON.stringify([
      {
        specversion: '1.0',
        id,
        type: 'com.vizoalica.page_view.v1',
        source: ORIGIN,
        time: new Date().toISOString(),
        datacontenttype: 'application/json',
        vizoalicaconsent: consent,
        data: {
          page: { url_origin: ORIGIN, url_path: '/', url_query_redacted: false },
          visitor: { anonymous_id: 'anon' },
          session: { id: 's' }
        }
      }
    ])
  });
  Object.defineProperty(request, 'cf', { value: { country, regionCode } });
  const response = await worker.fetch(request, env);
  expect(response.status).toBeLessThan(300);
}

const count = (sqlite: ReturnType<typeof freshDatabase>, table: string) =>
  Number((sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
const admin = (env: Env, path: string, init: RequestInit = {}) =>
  worker.fetch(
    new Request(`https://worker.test/v1/admin/projects/p1/sources${path}`, {
      ...init,
      headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' }
    }),
    env
  );
const report = async (env: Env) =>
  (await (
    await admin(env, `/s1/regions/report?start=${day}T00:00:00.000Z&end=${now()}`)
  ).json()) as {
    enabled: boolean;
    countries: unknown[];
  };
const rollUp = (env: Env) =>
  new D1Repositories(env.VIZOALICA_DB, DIGEST).rollUpRegions(tomorrow, '2000-01-01');

describe('regions end to end', () => {
  beforeEach(() => resetDailySaltCache());

  it('shows nothing while the day runs, then suppressed counts, and drops the tokens', async () => {
    const { env, sqlite } = environment();
    for (let v = 1; v <= 10; v++) await view(env, v);
    for (let v = 11; v <= 20; v++) await view(env, v, { regionCode: 'ca' });
    expect((await report(env)).countries).toEqual([]);
    await rollUp(env);
    expect((await report(env)).countries).toEqual([
      {
        country: 'US',
        views: 20,
        regions: [
          { region: 'CA', views: 10 },
          { region: 'TX', views: 10 }
        ]
      }
    ]);
    expect(count(sqlite, 'region_progress')).toBe(0);
  });

  it('lists countries by page views, then by code', async () => {
    const { env, sqlite } = environment();
    sqlite.exec(
      `INSERT INTO region_daily VALUES ('p1','s1','${day}','US','TX',10), ('p1','s1','${day}','CA','ON',10);`
    );
    expect((await report(env)).countries).toMatchObject([{ country: 'CA' }, { country: 'US' }]);
  });

  it('counts a retried event once', async () => {
    const { env, sqlite } = environment();
    await view(env, 1, { id: 'evt-again-1' });
    await view(env, 1, { id: 'evt-again-1' });
    expect(sqlite.prepare('SELECT views FROM region_progress').all()).toEqual([{ views: 1 }]);
  });

  it('records nothing when off, for bots, denied consent, Tor or an unknown country', async () => {
    const off = environment({ enabled: false });
    await view(off.env, 1);
    expect(count(off.sqlite, 'region_progress')).toBe(0);
    const on = environment();
    await view(on.env, 1, { agent: 'Googlebot/2.1' });
    await view(on.env, 2, { consent: 'analytics-denied' });
    await view(on.env, 3, { country: 'T1' });
    await view(on.env, 4, { country: 'XX' });
    expect(count(on.sqlite, 'region_progress')).toBe(0);
    await view(on.env, 5, { regionCode: '<script>' });
    expect(on.sqlite.prepare('SELECT region FROM region_progress').all()).toEqual([
      { region: 'Unknown' }
    ]);
  });

  it('is switched per website, and switching off drops the open day', async () => {
    const { env, sqlite } = environment({ enabled: false });
    const patch = (regionsEnabled: unknown) =>
      admin(env, '/s1', { method: 'PATCH', body: JSON.stringify({ regionsEnabled }) });
    expect((await patch('yes')).status).toBe(400);
    expect(await (await patch(true)).json()).toMatchObject({ regionsEnabled: true });
    await view(env, 1);
    expect(count(sqlite, 'region_progress')).toBe(1);
    await patch(false);
    expect(count(sqlite, 'region_progress')).toBe(0);
    expect((await report(env)).enabled).toBe(false);
  });

  it('keeps accepting events on a database without the migration, and says so', async () => {
    const { env, sqlite } = environment();
    sqlite.exec(
      `DROP TABLE region_progress; DROP TABLE region_daily;
       ALTER TABLE sources DROP COLUMN regions_enabled;`
    );
    await view(env, 1);
    const patch = await admin(env, '/s1', {
      method: 'PATCH',
      body: JSON.stringify({ regionsEnabled: true })
    });
    expect(patch.status).toBe(503);
    const create = await admin(env, '', {
      method: 'POST',
      body: JSON.stringify({ name: 'New', allowedOrigins: [ORIGIN], regionsEnabled: true })
    });
    expect(create.status).toBe(503);
    const read = await admin(env, `/s1/regions/report?start=${day}T00:00:00.000Z&end=${now()}`);
    expect(read.status).toBe(503);
  });

  it('can be switched on when the website is created', async () => {
    const { env } = environment();
    const create = await admin(env, '', {
      method: 'POST',
      body: JSON.stringify({ name: 'New', allowedOrigins: [ORIGIN], regionsEnabled: true })
    });
    expect(await create.json()).toMatchObject({ regionsEnabled: true });
  });

  it('expires stale tokens and old counts, and rejects a bad range or unknown website', async () => {
    const { env, sqlite } = environment();
    sqlite.exec(
      `INSERT INTO region_progress VALUES ('p1','s1','2000-01-01','t','US','TX',1);
       INSERT INTO region_daily VALUES ('p1','s1','1999-01-01','US','TX',10);`
    );
    await new D1Repositories(env.VIZOALICA_DB, DIGEST).rollUpRegions(day, '2000-01-01');
    expect(count(sqlite, 'region_progress')).toBe(0);
    expect(count(sqlite, 'region_daily')).toBe(1);
    expect((await admin(env, '/s1/regions/report?start=no&end=no')).status).toBe(400);
    expect(
      (await admin(env, `/nope/regions/report?start=${day}T00:00:00.000Z&end=${now()}`)).status
    ).toBe(404);
  });
});
