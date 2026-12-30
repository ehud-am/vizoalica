import { afterEach, describe, expect, it } from 'vitest';
import { startApi } from './support.js';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function start(remote: () => Response) {
  const seen: Array<{ path: string; body: unknown }> = [];
  const api = await startApi((url, init) => {
    seen.push({
      path: url.pathname + url.search,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    });
    return remote();
  });
  closers.push(api.close);
  return { api, seen, cookie: await api.session() };
}

const report =
  '/api/projects/p1/websites/s1/regions/report?start=2026-01-01T00:00:00.000Z&end=2026-01-02T00:00:00.000Z';

describe('states and provinces in the local API', () => {
  it('passes the report through', async () => {
    const { api, seen, cookie } = await start(() => Response.json({ countries: [] }));
    expect((await api.call(report, { cookie })).body).toEqual({ countries: [] });
    expect(seen[0]!.path).toBe(
      '/v1/admin/projects/p1/sources/s1/regions/report?start=2026-01-01T00%3A00%3A00.000Z&end=2026-01-02T00%3A00%3A00.000Z'
    );
  });

  it.each([401, 403, 404, 400, 500])('reports a Worker %s as an error', async (status) => {
    const { api, cookie } = await start(() => Response.json({ error: 'x' }, { status }));
    expect((await api.call(report, { cookie })).status).toBeGreaterThanOrEqual(400);
  });

  it('names a database that needs its update', async () => {
    const { api, cookie } = await start(() =>
      Response.json({ error: 'database_update_needed' }, { status: 503 })
    );
    expect((await api.call(report, { cookie })).body).toMatchObject({
      error: 'database_update_needed'
    });
  });

  it('refuses a missing range before the Worker', async () => {
    const { api, seen, cookie } = await start(() => Response.json({}));
    const bare = await api.call('/api/projects/p1/websites/s1/regions/report', { cookie });
    expect(bare.status).toBe(400);
    expect(seen).toEqual([]);
  });

  it('sends the website setting, and refuses anything but yes or no', async () => {
    const { api, seen, cookie } = await start(() => Response.json({ id: 's1' }));
    const patch = (regionsEnabled: unknown) =>
      api.call('/api/projects/p1/websites/s1', {
        method: 'PATCH',
        cookie,
        body: { regionsEnabled }
      });
    expect((await patch('yes')).status).toBe(400);
    await patch(true);
    expect(seen.map((call) => call.body)).toEqual([{ regionsEnabled: true }]);
  });
});
