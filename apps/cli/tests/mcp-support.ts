import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { McpEnvironments } from '../src/mcp/environments.js';
import { createMcpServer, type ServerDeps } from '../src/mcp/server.js';
import { tempHome, writePrivate } from './support.js';

export const SECRETS = {
  prod: 'prod-admin-secret-0123456789abcdefghijkl',
  stage: 'vzk_stage0000000_analystkeyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
};

export type FakeBackend = {
  role?: 'admin' | 'analyst' | 'owner';
  scope?: { projectId: string | null; sourceId: string | null };
  projects?: Array<{ id: string; name: string; status?: string }>;
  sources?: Record<
    string,
    Array<{
      id: string;
      name: string;
      allowedOrigins?: string[];
      status?: string;
      publicSourceKey?: string;
      tokenRequired?: boolean;
    }>
  >;
  pageViews?: (start: string) => number;
  /** Answer every request with this status, or throw like a network failure. */
  fail?: number | 'network';
  workerVersion?: string | null;
  schemaApplied?: number | null;
  health?: { database: 'ok' | 'unavailable'; storage: 'ok' | 'unavailable' } | null;
  availability?: string;
  /** Answer the campaigns report as a Worker that predates it does. */
  noCampaigns?: boolean;
  /** Answer the rage clicks report as a Worker that predates it does. */
  noRageClicks?: boolean;
  /** Answer the goals report as a Worker that predates it does. */
  noGoals?: boolean;
  /** Answer the regions report as a Worker that predates it does. */
  noRegions?: boolean;
  /** State counts switched off, or on with nothing yet. */
  emptyRegions?: 'off' | 'none';
  /** Answer the funnels report as a Worker that predates it does. */
  noFunnels?: boolean;
  /** Funnels report with no funnels in it. */
  emptyFunnels?: boolean | 'none';
  /** Answer the campaigns and rage clicks reports as a Worker newer than its database does. */
  staleDatabase?: boolean;
  /** What the website status says about excluded addresses; absent from an older backend. */
  excluded?: { count: number; hits30d?: number };
  /** Answer the inventory and labels routes as a Worker that predates them does. */
  noInventory?: boolean;
  /** Page labels of every website; replaced by a PUT. */
  labels?: Array<{ key: string; name: string; group: string }>;
  /** Writes the Worker received (goals, website changes, labels), in order. */
  writes?: Array<{ method: string; path: string; body: unknown }>;
  /** Goals and grouping rules the inventory reports as already set. */
  existing?: { goals?: unknown[]; groupingRules?: unknown[] };
  /** Site specs by website id: the stored version and spec; a PUT replaces it. */
  specs?: Record<
    string,
    { version: number; appliedAt: string; spec: unknown; renderedMd?: string }
  >;
  /** Store specs the way a v0.20.0 Worker does: without priority, track, events, flows or scope. */
  oldSpecParser?: boolean;
  /** Answer the spec route as a Worker that predates it does, or refuse the write with a status. */
  specRoute?: 'missing' | 403 | 409;
  /** Pixel path usage in the website status; absent unless the pixel is on. */
  pixelPaths?: { count: number; max: number; capReached: boolean };
};

const json = (body: unknown, status = 200) => Response.json(body, { status });

function overview(backend: FakeBackend, url: URL, sourceId: string | null) {
  const start = url.searchParams.get('start')!;
  const views = backend.pageViews ? backend.pageViews(start) : 100;
  const page = (label: string, count: number, website?: string) => ({
    label,
    count,
    ...(website && !sourceId ? { website } : {})
  });
  return {
    scope: { projectId: 'p1', sourceId, label: 'x', identityMode: 'source-local' },
    range: {
      startUtc: start,
      endUtc: url.searchParams.get('end'),
      interval: 'day',
      timezone: 'UTC'
    },
    totals: { pageViews: views, uniqueUsers: Math.round(views / 4) },
    trend: [{ startUtc: start, pageViews: views, uniqueUsers: 1 }],
    rankings: {
      pagePaths: {
        items: [
          page('/', Math.round(views / 2), 'Shop'),
          page('/pricing', Math.round(views / 4), 'Blog'),
          ...Array.from({ length: 12 }, (_, index) => page(`/p${index}`, 1, 'Shop'))
        ],
        otherCount: 3,
        total: views
      },
      countries: { items: [{ label: 'DE', count: 5 }], otherCount: 0, total: 5 },
      userAgents: { items: [], otherCount: 0, total: 0 },
      referrers: { items: [], otherCount: 0, total: 0 }
    },
    distributions: {
      operatingSystems: { items: [], total: 0 },
      browsers: { items: [], total: 0 },
      devices: { items: [], total: 0 },
      traffic: { items: [], total: 0 }
    },
    availability: { state: backend.availability ?? 'complete', taxonomyVersions: [1] }
  };
}

/** A fetch that answers as one Worker per host, holding each environment's own data. */
export function fakeWorkers(backends: Record<string, FakeBackend>) {
  const requests: Array<{
    host: string;
    path: string;
    query: string;
    authorization: string | null;
  }> = [];
  const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const host = url.hostname.split('.')[0]!;
    const backend = backends[host];
    const authorization = new Headers(init?.headers).get('authorization');
    requests.push({ host, path: url.pathname, query: url.search, authorization });
    if (!backend) throw new TypeError('offline');
    if (backend.fail === 'network') throw new TypeError('offline');
    if (typeof backend.fail === 'number') return json({ error: 'failed' }, backend.fail);
    const path = url.pathname;
    const role = backend.role ?? 'admin';
    if (path === '/v1/admin/whoami')
      return json({
        role,
        scope: backend.scope ?? { projectId: null, sourceId: null },
        keyLabel: role === 'admin' ? null : 'Key',
        workerVersion: backend.workerVersion === undefined ? '9.9.0' : backend.workerVersion,
        features: { accessKeys: true, versions: true }
      });
    if (path === '/v1/admin/backend')
      return json({
        workerVersion: backend.workerVersion === undefined ? '9.9.0' : backend.workerVersion,
        schema: {
          applied: backend.schemaApplied === undefined ? 12 : backend.schemaApplied,
          expected: 12,
          appliedNames: [],
          status: 'current'
        },
        health: backend.health === undefined ? { database: 'ok', storage: 'ok' } : backend.health
      });
    if (path === '/v1/admin/projects') return json(backend.projects ?? []);
    const sources = /^\/v1\/admin\/projects\/([^/]+)\/sources$/.exec(path);
    if (sources) {
      const list = backend.sources?.[sources[1]!];
      return list ? json(list) : json({ error: 'not_found' }, 404);
    }
    const analytics = /^\/v1\/admin\/projects\/([^/]+)\/analytics$/.exec(path);
    if (analytics) {
      if (!backend.projects?.some((project) => project.id === analytics[1]))
        return json({ error: 'not_found' }, 404);
      return json(overview(backend, url, url.searchParams.get('source_id')));
    }
    if (/^\/v1\/admin\/projects\/[^/]+\/analytics\/actions$/.test(path))
      return json({
        scope: {},
        range: {},
        totals: { actions: 30, uniqueUsers: 7 },
        rows: Array.from({ length: 25 }, (_, index) => ({
          page: '/pricing',
          action: `Button ${index}`,
          kind: 'button',
          count: 25 - index,
          visitors: 1,
          pageViews: 40
        })),
        other: { rows: 1, count: 2 },
        actions: [{ action: 'Button 0', kind: 'button', count: 25, visitors: 1, pages: 1 }],
        ...(url.searchParams.get('page')
          ? { selection: { page: { path: url.searchParams.get('page'), views: 40, actions: 30 } } }
          : {}),
        availability: { state: 'processing', taxonomyVersions: [1] }
      });
    if (/^\/v1\/admin\/projects\/[^/]+\/analytics\/custom-events$/.test(path))
      return json({
        scope: {},
        range: {},
        totals: { events: 40, uniqueUsers: 9 },
        events: Array.from({ length: 25 }, (_, index) => ({
          event: `event_${index}`,
          count: 25 - index,
          visitors: 1,
          pages: 1
        })),
        other: { events: 2, count: 5 },
        trend: [{ startUtc: '2026-09-20T00:00:00.000Z', count: 40 }],
        pages: [{ page: '/pricing', count: 30, visitors: 8 }],
        withoutPage: 10,
        properties: url.searchParams.get('event')
          ? [{ key: 'plan', values: [{ value: 'pro', count: 30 }] }]
          : [],
        availability: { state: 'processing', taxonomyVersions: [1] }
      });
    if (/^\/v1\/admin\/projects\/[^/]+\/analytics\/campaigns$/.test(path)) {
      if (backend.noCampaigns) return json({ error: 'not_found' }, 404);
      if (backend.staleDatabase) return json({ error: 'database_update_needed' }, 503);
      return json({
        scope: {},
        range: {},
        totals: { pageViews: 30, uniqueUsers: 9, allPageViews: 120 },
        trend: [{ startUtc: '2026-09-20T00:00:00.000Z', pageViews: 30 }],
        sources: {
          items: Array.from({ length: 12 }, (_, index) => ({
            label: `source_${index}`,
            count: 12 - index,
            visitors: 1
          })),
          otherCount: 2
        },
        mediums: { items: [{ label: 'email', count: 30, visitors: 9 }], otherCount: 0 },
        campaigns: { items: [{ label: '', count: 30, visitors: 9 }], otherCount: 0 },
        rows: Array.from({ length: 12 }, (_, index) => ({
          source: `source_${index}`,
          medium: 'email',
          campaign: index === 0 ? 'spring-sale' : '',
          count: 12 - index,
          visitors: 1
        })),
        other: { rows: 3, count: 4 },
        availability: { state: 'processing', taxonomyVersions: [1] }
      });
    }
    if (/^\/v1\/admin\/projects\/[^/]+\/analytics\/rage-clicks$/.test(path)) {
      if (backend.noRageClicks) return json({ error: 'not_found' }, 404);
      if (backend.staleDatabase) return json({ error: 'database_update_needed' }, 503);
      return json({
        scope: {},
        range: {},
        totals: { bursts: 30, clicks: 200 },
        trend: [{ startUtc: '2026-09-20T00:00:00.000Z', bursts: 30 }],
        rows: Array.from({ length: 12 }, (_, index) => ({
          page: '/checkout',
          action: `Control ${index}`,
          kind: 'button',
          count: 12 - index,
          clicks: 20
        })),
        other: { rows: 3, count: 4 },
        availability: { state: 'processing', taxonomyVersions: [1] }
      });
    }
    if (/^\/v1\/admin\/projects\/[^/]+\/sources\/[^/]+\/regions\/report$/.test(path)) {
      if (backend.noRegions) return json({ error: 'not_found' }, 404);
      return json({
        enabled: backend.emptyRegions !== 'off',
        minimumVisitors: 10,
        countries: backend.emptyRegions
          ? []
          : [{ country: 'US', views: 30, regions: [{ region: 'CA', views: 30 }] }]
      });
    }
    if (/^\/v1\/admin\/projects\/[^/]+\/sources\/[^/]+\/funnels\/report$/.test(path)) {
      if (backend.noFunnels) return json({ error: 'not_found' }, 404);
      return json({
        scope: {},
        range: {},
        hasFunnels: !backend.emptyFunnels,
        switchedOff: backend.emptyFunnels === true ? 2 : 0,
        funnels: backend.emptyFunnels
          ? []
          : [
              {
                id: 'trial',
                name: 'Trial',
                priority: 1,
                steps: [
                  { label: 'Pricing', kind: 'page', target: '/pricing', reached: 10 },
                  { label: 'Start', kind: 'click', target: 'Start', reached: 4 }
                ],
                entered: 10,
                completed: 4,
                rate: 0.4,
                channels: [{ channel: 'Direct', reached: [10, 4] }]
              },
              {
                id: 'empty',
                name: 'Empty',
                priority: 2,
                steps: [],
                entered: 0,
                completed: 0,
                rate: null,
                channels: []
              }
            ],
        availability: { state: 'complete' }
      });
    }
    if (/^\/v1\/admin\/projects\/[^/]+\/sources\/[^/]+\/goals\/report$/.test(path)) {
      if (backend.noGoals) return json({ error: 'not_found' }, 404);
      return json({
        scope: {},
        range: {},
        totals: { pageViews: 400, visitors: 100 },
        goals: [
          {
            goal: { id: 'g1', name: 'Signed up', kind: 'event', target: 'signup' },
            conversions: 12,
            visitors: 10,
            rate: 0.1,
            rateBasis: 'visitors',
            trend: [{ startUtc: '2026-09-20T00:00:00.000Z', conversions: 12 }]
          },
          {
            goal: { id: 'g2', name: 'Saw pricing', kind: 'page', target: '/pricing' },
            conversions: 40,
            visitors: null,
            rate: 0.1,
            rateBasis: 'page_views',
            trend: []
          }
        ],
        availability: { state: 'complete', taxonomyVersions: [1] }
      });
    }
    const site =
      /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)(?:\/(inventory|labels|goals|spec))?$/.exec(
        path
      );
    if (site && (site[3] || init?.method === 'PATCH')) {
      if (site[3] === 'spec') {
        if (backend.specRoute === 'missing') return json({ error: 'not_found' }, 404);
        const specs = (backend.specs ??= {});
        if (init?.method === 'PUT') {
          if (typeof backend.specRoute === 'number')
            return json({ error: 'x', currentVersion: 1 }, backend.specRoute);
          const body = JSON.parse(String(init.body));
          (backend.writes ??= []).push({ method: 'PUT', path, body });
          const current = specs[site[2]!]?.version ?? 0;
          if (body.baseVersion !== current) return json({ error: 'version_conflict' }, 409);
          specs[site[2]!] = {
            version: current + 1,
            appliedAt: '2026-12-20T00:00:00Z',
            spec: backend.oldSpecParser
              ? {
                  ...body.spec,
                  funnels: body.spec.funnels.map(
                    ({ priority: _p, track: _t, ...rest }: Record<string, unknown>) => rest
                  ),
                  events: undefined,
                  flows: undefined,
                  crawl: { ...body.spec.crawl, scope: undefined }
                }
              : body.spec
          };
          return json({ version: current + 1, contentHash: 'h' });
        }
        const stored = specs[site[2]!];
        return json(
          stored ? { ...stored, renderedMd: stored.renderedMd ?? '# Shop' } : { version: 0 }
        );
      }
      if (backend.noInventory && site[3] !== 'goals') return json({ error: 'not_found' }, 404);
      if (init?.method && init.method !== 'GET') {
        const body = init.body ? JSON.parse(String(init.body)) : undefined;
        (backend.writes ??= []).push({ method: init.method, path, body });
        if (site[3] === 'labels' && init.method === 'PUT') backend.labels = body.labels;
        return json(
          site[3] === 'labels' ? body.labels : { ok: true },
          site[3] === 'goals' ? 201 : 200
        );
      }
      if (site[3] === 'labels') return json(backend.labels ?? []);
      if (site[3] === 'goals') return json(backend.existing?.goals ?? []);
      if (site[3] === 'inventory')
        return json({
          scope: {},
          range: {},
          pages: [
            { key: '/pricing', views: 120 },
            { key: '/blog/a', views: 30 },
            { key: '/blog/b', views: 20 }
          ],
          actions: [{ name: 'Buy', kind: 'button', count: 9 }],
          events: [{ name: 'signup', count: 4 }],
          referrers: [{ name: 'news.example', views: 12 }],
          totals: { pages: 3, actions: 1, events: 1 },
          groupingRules: backend.existing?.groupingRules ?? [],
          goals: backend.existing?.goals ?? [],
          labels: backend.labels ?? []
        });
    }
    const status = /^\/v1\/admin\/projects\/[^/]+\/sources\/([^/]+)\/status$/.exec(path);
    if (status)
      return json({
        sourceId: status[1],
        collection: 'healthy',
        aggregation: 'available',
        configuration: 'healthy',
        dataAccess: 'available',
        ...(backend.excluded
          ? {
              excludedAddressCount: backend.excluded.count,
              ...(backend.excluded.hits30d === undefined
                ? {}
                : { excludedHits30d: backend.excluded.hits30d })
            }
          : {}),
        ...(backend.pixelPaths ? { pixelPaths: backend.pixelPaths } : {})
      });
    return json({ error: 'not_found' }, 404);
  });
  return { fetchMock, requests };
}

export const defaultBackends = (): Record<string, FakeBackend> => ({
  prod: {
    projects: [
      { id: 'p1', name: 'Acme' },
      { id: 'p2', name: 'Other' },
      { id: 'p3', name: 'Gone', status: 'deleted' }
    ],
    sources: {
      p1: [
        {
          id: 's1',
          name: 'Shop',
          allowedOrigins: ['https://shop.test'],
          status: 'active',
          publicSourceKey: 'pk_public'
        },
        { id: 's2', name: 'Blog', allowedOrigins: [], status: 'active' },
        { id: 's9', name: 'Old', status: 'deleted' }
      ],
      p2: []
    }
  },
  stage: {
    role: 'analyst',
    scope: { projectId: 'p1', sourceId: null },
    projects: [{ id: 'p1', name: 'Acme' }],
    sources: { p1: [{ id: 's1', name: 'Shop', allowedOrigins: ['https://shop.test'] }] },
    pageViews: () => 7
  }
});

export type Harness = {
  client: Client;
  home: string;
  environments: McpEnvironments;
  requests: ReturnType<typeof fakeWorkers>['requests'];
  call: (
    name: string,
    args?: Record<string, unknown>
  ) => Promise<{ text: string; isError: boolean; data: Record<string, unknown> | undefined }>;
  texts: string[];
};

/** A connected MCP client and server with two environments, prod (admin) and stage (analyst). */
export async function harness(
  options: {
    backends?: Record<string, FakeBackend>;
    environments?: Record<string, unknown>;
    preference?: string;
    server?: Partial<ServerDeps>;
    now?: Date;
  } = {}
): Promise<Harness> {
  const home = tempHome();
  writePrivate(home, 'environments.json', {
    version: 1,
    environments: options.environments ?? {
      prod: { url: 'https://prod.workers.test', role: 'admin', secret: SECRETS.prod },
      stage: { url: 'https://stage.workers.test', role: 'analyst', secret: SECRETS.stage }
    }
  });
  if (options.preference)
    writePrivate(home, 'preferences.json', { environment: options.preference });
  const { fetchMock, requests } = fakeWorkers(options.backends ?? defaultBackends());
  const environments = new McpEnvironments({
    homeDir: `${home}/.config/vizoalica`,
    version: '9.9.0',
    expectedSchema: 12,
    vault: new Vault(vi.fn() as never),
    fetch: fetchMock as never
  });
  const server = createMcpServer({
    environments,
    version: '9.9.0',
    expectedSchema: 12,
    now: () => options.now ?? new Date('2026-09-27T12:00:30Z'),
    ...options.server
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const texts: string[] = [];
  return {
    client,
    home,
    environments,
    requests,
    texts,
    call: async (name, args = {}) => {
      const result = (await client.callTool({ name, arguments: args })) as {
        content: Array<{ type: string; text: string }>;
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
      };
      const text = result.content.map((item) => item.text).join('\n');
      texts.push(text, JSON.stringify(result.structuredContent ?? {}));
      return { text, isError: result.isError === true, data: result.structuredContent };
    }
  };
}
