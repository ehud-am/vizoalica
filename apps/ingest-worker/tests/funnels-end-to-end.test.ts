import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index.js';
import type { Env, R2Bucket } from '../src/env.js';
import { resetDailySaltCache } from '../src/analytics/daily-visitor.js';
import { D1Repositories } from '../src/storage/d1-repositories.js';
import {
  channelOf,
  parseFunnels,
  resetFunnelCache,
  type FunnelHit
} from '../src/storage/funnel-rollups.js';
import { d1, freshDatabase } from './support/sqlite-d1.js';

/** Ordered same-day funnels through the real Worker and schema. */
const ADMIN = 'admin-secret-0123456789abcdefghijklmn';
const ORIGIN = 'https://shop.test';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36';
const day = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const SPEC = {
  site: { url: 'https://www.shop.test' },
  funnels: [
    {
      id: 'minor',
      name: 'Minor',
      priority: 3,
      steps: [
        { label: 'Home', kind: 'page', target: '/' },
        { label: 'Blog', kind: 'page', target: '/blog' }
      ]
    },
    {
      id: 'trial',
      name: 'Trial',
      priority: 1,
      steps: [
        { label: 'Pricing', kind: 'page', target: '/pricing' },
        { label: 'Start', kind: 'click', target: 'Start free trial' },
        { label: 'Signed up', kind: 'event', target: 'signup' }
      ]
    },
    {
      id: 'off',
      name: 'Off',
      track: false,
      steps: [
        { label: 'A', kind: 'page', target: '/a' },
        { label: 'B', kind: 'page', target: '/b' }
      ]
    }
  ]
};

function environment(spec: unknown) {
  const sqlite = freshDatabase();
  sqlite.exec(`
    INSERT INTO quota_policies VALUES ('q1', 131072, 25, 25, 100, 100000, 25, 256, 7);
    INSERT INTO projects VALUES ('p1','Shop','demo',7,'q1','active');
    INSERT INTO sources (id, project_id, name, public_source_key, allowed_origins_json, status, quota_policy_id, created_at, updated_at) VALUES ('s1','p1','Storefront','shop-key','["${ORIGIN}"]','active','q1','t','t');
  `);
  if (spec)
    sqlite
      .prepare(
        "INSERT INTO site_specs (project_id, source_id, version, content_hash, spec_json, rendered_md, applied_at, applied_by) VALUES ('p1','s1',1,'h',?,'','t','')"
      )
      .run(JSON.stringify(spec));
  const objects = new Map<string, string>();
  const bucket: R2Bucket = {
    async put(key, value) {
      objects.set(key, value);
    },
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
    VIZOALICA_ANALYTICS_DIGEST_SECRET: 'analytics-digest-secret-0123456789abcd',
    VIZOALICA_DEMO_MODE: 'true'
  } as unknown as Env;
  return { env, sqlite };
}

let n = 0;
const envelope = (type: string, data: Record<string, unknown>) => ({
  specversion: '1.0',
  id: `evt-fn-${String(++n).padStart(4, '0')}`,
  type,
  source: ORIGIN,
  time: new Date(Date.now() + n * 1000).toISOString(),
  datacontenttype: 'application/json',
  vizoalicaconsent: 'analytics-granted',
  data
});
const view = (path: string, referrer?: string) =>
  envelope('com.vizoalica.page_view.v1', {
    page: { url_origin: ORIGIN, url_path: path, url_query_redacted: false },
    visitor: { anonymous_id: 'anon' },
    session: { id: 's' },
    ...(referrer ? { referrer: { origin: referrer } } : {})
  });
const click = (page: string, name: string) =>
  envelope('com.vizoalica.action.v1', {
    page: { url_origin: ORIGIN, url_path: page },
    action: { name, kind: 'button' },
    visitor: { anonymous_id: 'anon' },
    session: { id: 's' }
  });
const custom = (name: string) =>
  envelope('com.vizoalica.custom_event.v1', {
    name,
    properties: {},
    page: { url_path: '/signup' },
    visitor: { anonymous_id: 'anon' },
    session: { id: 's' }
  });
const ingest = (env: Env, ip: string, events: unknown[], userAgent = CHROME) =>
  worker.fetch(
    new Request('https://worker.test/v1/events:batch', {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/cloudevents-batch+json',
        'x-vizoalica-source': 'shop-key',
        'cf-connecting-ip': ip,
        'user-agent': userAgent
      },
      body: JSON.stringify(events)
    }),
    env
  );
const report = async (env: Env) => {
  const url = new URL('https://worker.test/v1/admin/projects/p1/sources/s1/funnels/report');
  url.searchParams.set('start', `${yesterday}T00:00:00.000Z`);
  const end = new Date();
  end.setUTCSeconds(0, 0);
  url.searchParams.set('end', end.toISOString());
  const response = await worker.fetch(
    new Request(url, { headers: { authorization: `Bearer ${ADMIN}` } }),
    env
  );
  expect(response.status).toBe(200);
  return (await response.json()) as any;
};

beforeEach(() => {
  resetDailySaltCache();
  resetFunnelCache();
});

describe('funnels', () => {
  it('counts visitors in order for the day, by channel, and keeps counts after tokens are deleted', async () => {
    const { env, sqlite } = environment(SPEC);
    // Three visitors from a search engine, a campaign and direct, all enter; two click; one signs up.
    await ingest(env, '203.0.113.1', [view('/pricing', 'https://www.google.com')]);
    await ingest(env, '203.0.113.1', [click('/pricing', 'Start free trial')]);
    await ingest(env, '203.0.113.1', [custom('signup')]);
    await ingest(env, '203.0.113.2', [view('/pricing', 'https://www.google.com')]);
    await ingest(env, '203.0.113.2', [click('/pricing', 'Start free trial')]);
    await ingest(env, '203.0.113.3', [view('/pricing', 'https://www.google.com')]);
    // Out of order: signs up and clicks without having seen the pricing page; never counted.
    await ingest(env, '203.0.113.4', [custom('signup'), click('/pricing', 'Start free trial')]);
    // A skipped step does not count: pricing then signup without the click.
    await ingest(env, '203.0.113.5', [view('/pricing'), custom('signup')]);

    const result = await report(env);
    expect(result.hasFunnels).toBe(true);
    // Ordered by priority; the untracked funnel is absent.
    expect(result.funnels.map((f: any) => f.id)).toEqual(['trial', 'minor']);
    const trial = result.funnels[0];
    expect(trial.priority).toBe(1);
    expect(trial.steps.map((s: any) => s.reached)).toEqual([4, 2, 1]);
    expect(trial.entered).toBe(4);
    expect(trial.completed).toBe(1);
    expect(trial.rate).toBe(0.25);
    // google.com has 3 entrants; the direct visitor is below the minimum and merges into Other.
    expect(trial.channels.map((c: any) => [c.channel, c.reached[0]])).toEqual([
      ['google.com', 3],
      ['Other', 1]
    ]);
    expect(result.funnels[1].entered).toBe(0);

    // No token or address is in any response or stored beside the counts.
    expect(JSON.stringify(result)).not.toMatch(/203\.0\.113|[0-9a-f]{16}/);
    const rows = sqlite.prepare('SELECT * FROM funnel_progress').all() as Array<{ token: string }>;
    expect(rows).toHaveLength(4);
    expect(JSON.stringify(rows)).not.toContain('203.0.113');

    // The daily job: tokens of finished days become counts and are deleted.
    await new D1Repositories(env.VIZOALICA_DB, env.VIZOALICA_ANALYTICS_DIGEST_SECRET).rollUpFunnels(
      tomorrow,
      '2000-01-01'
    );
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM funnel_progress').get()).toEqual({ n: 0 });
    const after = await report(env);
    expect(after.funnels[0].steps.map((s: any) => s.reached)).toEqual([4, 2, 1]);
    // Running it again adds nothing.
    await new D1Repositories(env.VIZOALICA_DB, env.VIZOALICA_ANALYTICS_DIGEST_SECRET).rollUpFunnels(
      tomorrow,
      '2000-01-01'
    );
    expect((await report(env)).funnels[0].entered).toBe(4);
    // Old counts expire.
    await new D1Repositories(env.VIZOALICA_DB, env.VIZOALICA_ANALYTICS_DIGEST_SECRET).rollUpFunnels(
      tomorrow,
      tomorrow
    );
    expect((await report(env)).funnels[0].entered).toBe(0);
  });

  it('stores nothing for a website without a spec, and reports no funnels', async () => {
    const { env, sqlite } = environment(null);
    await ingest(env, '203.0.113.1', [view('/pricing')]);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM funnel_progress').get()).toEqual({ n: 0 });
    const result = await report(env);
    expect(result.hasFunnels).toBe(false);
    expect(result.funnels).toEqual([]);
  });

  it('never fails an ingestion when the funnel tables are missing, and the daily job tolerates it', async () => {
    const { env, sqlite } = environment(SPEC);
    sqlite.exec('DROP TABLE funnel_progress; DROP TABLE funnel_daily;');
    const response = await ingest(env, '203.0.113.1', [view('/pricing')]);
    expect((await response.json()) as { decision: string }).toMatchObject({ decision: 'accepted' });
    await expect(
      new D1Repositories(env.VIZOALICA_DB, env.VIZOALICA_ANALYTICS_DIGEST_SECRET).rollUpFunnels(
        tomorrow,
        '2000-01-01'
      )
    ).resolves.toBeUndefined();
  });

  it('ignores an unreadable spec and a changed funnel starts a new count', async () => {
    expect((await parseFunnels('not json')).funnels).toEqual([]);
    const a = await parseFunnels(JSON.stringify(SPEC));
    const b = await parseFunnels(
      JSON.stringify({
        ...SPEC,
        funnels: [
          {
            ...SPEC.funnels[1],
            steps: [SPEC.funnels[1]!.steps[0], SPEC.funnels[1]!.steps[2]]
          }
        ]
      })
    );
    expect(a.funnels.find((f) => f.id === 'trial')!.shape).not.toBe(b.funnels[0]!.shape);
  });
});

describe('entry channels', () => {
  const hit = (extra: Partial<FunnelHit>): FunnelHit => ({
    projectId: 'p1',
    sourceId: 's1',
    day,
    token: 't',
    kind: 'page',
    target: '/',
    ...extra
  });
  it('names a campaign, the site itself, a host, or direct', () => {
    expect(channelOf(hit({ campaignSource: 'news' }), 'shop.test')).toBe('Campaign: news');
    expect(channelOf(hit({ referrerOrigin: 'https://www.shop.test' }), 'shop.test')).toBe(
      'Within the site'
    );
    expect(channelOf(hit({ referrerOrigin: 'https://www.bing.com' }), 'shop.test')).toBe(
      'bing.com'
    );
    expect(channelOf(hit({}), 'shop.test')).toBe('Direct');
    expect(channelOf(hit({ referrerOrigin: 'not a url' }), 'shop.test')).toBe('Direct');
    expect(channelOf(hit({ kind: 'click' }), 'shop.test')).toBe('Unknown');
  });
});

const repositories = (env: Env) =>
  new D1Repositories(env.VIZOALICA_DB, env.VIZOALICA_ANALYTICS_DIGEST_SECRET);
const progress = (sqlite: ReturnType<typeof environment>['sqlite']) =>
  sqlite.prepare('SELECT COUNT(*) AS n FROM funnel_progress').get() as { n: number };
const seedToken = (
  sqlite: ReturnType<typeof environment>['sqlite'],
  dayUtc: string,
  token: string
) =>
  sqlite
    .prepare(
      "INSERT INTO funnel_progress (project_id, source_id, funnel_id, shape, day_utc, token, step, channel) VALUES ('p1','s1','trial','x',?,?,2,'Direct')"
    )
    .run(dayUtc, token);

describe('funnel privacy and failure isolation', () => {
  it('creates no token for denied consent or for a bot', async () => {
    const { env, sqlite } = environment(SPEC);
    const denied = view('/pricing');
    denied.vizoalicaconsent = 'analytics-denied';
    await ingest(env, '203.0.113.1', [denied]);
    expect(progress(sqlite).n).toBe(0);
    await ingest(env, '203.0.113.2', [view('/pricing')], 'Mozilla/5.0 (compatible; Googlebot/2.1)');
    expect(progress(sqlite).n).toBe(0);
    await ingest(env, '203.0.113.3', [view('/pricing')]);
    expect(progress(sqlite).n).toBe(1);
  });

  it('keeps the purge running when the funnel roll-up fails, and purges funnel rows with a deleted website', async () => {
    const { env, sqlite } = environment(SPEC);
    seedToken(sqlite, yesterday, 'old-token');
    sqlite.exec(
      "CREATE TRIGGER boom BEFORE INSERT ON funnel_daily BEGIN SELECT RAISE(ABORT, 'transient'); END;"
    );
    sqlite.exec("UPDATE sources SET status = 'deleted' WHERE id = 's1'");
    await expect(worker.scheduled!({} as never, env)).resolves.toBeUndefined();
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sources WHERE id = 's1'").get()).toEqual({
      n: 0
    });
    expect(progress(sqlite).n).toBe(0);
  });

  it('rolls up each finished day on its own', async () => {
    const { env, sqlite } = environment(SPEC);
    const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
    days.forEach((d, i) => seedToken(sqlite, d, `t${i}`));
    seedToken(sqlite, tomorrow, 'future');
    await repositories(env).rollUpFunnels(day, '2000-01-01');
    expect(
      sqlite.prepare('SELECT day_utc AS d, visitors AS v FROM funnel_daily ORDER BY d').all()
    ).toEqual(days.map((d) => ({ d, v: 1 })));
    // Today's and later tokens stay until their day is over.
    expect(progress(sqlite).n).toBe(1);
  });
});

describe('funnels report authorization', () => {
  it('answers only to a key whose scope includes the website', async () => {
    const { env, sqlite } = environment(SPEC);
    sqlite.exec(`INSERT INTO projects VALUES ('p2','Other','demo',7,'q1','active');
      INSERT INTO sources (id, project_id, name, public_source_key, allowed_origins_json, status, quota_policy_id, created_at, updated_at) VALUES ('s2','p1','Second','k2','["https://b.test"]','active','q1','t','t'),('s3','p2','Third','k3','["https://c.test"]','active','q1','t','t');`);
    const call = (path: string, token: string | null, init: RequestInit = {}) =>
      worker.fetch(
        new Request(`https://worker.test${path}`, {
          ...init,
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            'content-type': 'application/json'
          }
        }),
        env
      );
    const key = async (role: string, projectId: string, sourceId?: string) =>
      (
        (await (
          await call('/v1/admin/access-keys', ADMIN, {
            method: 'POST',
            body: JSON.stringify({ label: 'k', role, projectId, ...(sourceId ? { sourceId } : {}) })
          })
        ).json()) as { key: string }
      ).key;
    const analyst = await key('analyst', 'p1', 's1');
    const owner = await key('owner', 'p1');
    const range = 'start=2026-01-01T00:00:00.000Z&end=2026-01-01T12:30:00.000Z';
    const status = async (path: string, token: string | null) =>
      (await call(`${path}/funnels/report?${range}`, token)).status;
    expect(await status('/v1/admin/projects/p1/sources/s1', analyst)).toBe(200);
    expect(await status('/v1/admin/projects/p1/sources/s2', analyst)).toBe(404);
    expect(await status('/v1/admin/projects/p2/sources/s1', analyst)).toBe(404);
    expect(await status('/v1/admin/projects/p1/sources/s2', owner)).toBe(200);
    expect(await status('/v1/admin/projects/p1/sources/s3', owner)).toBe(404);
    expect(await status('/v1/admin/projects/p1/sources/s3', ADMIN)).toBe(404);
    expect(await status('/v1/admin/projects/p1/sources/s1', null)).toBe(401);
    expect(await status('/v1/admin/projects/p1/sources/s1', 'nope')).toBe(401);
    expect(
      (await call('/v1/admin/projects/p1/sources/s1/funnels/report?start=x&end=y', ADMIN)).status
    ).toBe(400);
    await call('/v1/admin/projects/p1/sources/s2', ADMIN, { method: 'DELETE' });
    expect(await status('/v1/admin/projects/p1/sources/s2', ADMIN)).toBe(404);
  });
});
