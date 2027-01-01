import { afterEach, describe, expect, it } from 'vitest';
import { startApi } from './support.js';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

const RANGE = 'start=2026-01-01T00:00:00.000Z&end=2026-01-02T00:00:00.000Z';
const body = { events: [], hasMore: false, partial: false };

async function start(remote: (url: URL) => Response | Promise<Response>) {
  const seen: URL[] = [];
  const api = await startApi((url) => {
    seen.push(url);
    return remote(url);
  });
  closers.push(api.close);
  return { api, seen, cookie: await api.session() };
}

describe('raw events local API contract', () => {
  it('proxies the website and filters to the Worker and returns the body', async () => {
    const { api, seen, cookie } = await start(() => Response.json(body));
    const result = await api.call(
      `/api/projects/p1/analytics/raw-events?${RANGE}&source_id=s1&type=page_view&page=${encodeURIComponent('/blog')}&rage=1`,
      { cookie }
    );
    expect(result.status).toBe(200);
    expect(result.body).toEqual(body);
    const remote = seen.find((url) => url.pathname.endsWith('/analytics/raw-events'))!;
    expect(remote.pathname).toBe('/v1/admin/projects/p1/analytics/raw-events');
    expect(remote.searchParams.get('source_id')).toBe('s1');
    expect(remote.searchParams.get('type')).toBe('page_view');
    expect(remote.searchParams.get('page')).toBe('/blog');
    expect(remote.searchParams.get('rage')).toBe('1');
  });

  it('refuses unsafe identifiers, control characters and bad ranges before proxying', async () => {
    const { api, seen, cookie } = await start(() => Response.json(body));
    for (const path of [
      `/api/projects/p%201/analytics/raw-events?${RANGE}`,
      `/api/projects/p1/analytics/raw-events?${RANGE}&source_id=${encodeURIComponent('s 1')}`,
      `/api/projects/p1/analytics/raw-events?${RANGE}&name=${encodeURIComponent('a\nb')}`
    ])
      expect((await api.call(path, { cookie })).status, path).toBe(400);
    const range = await api.call('/api/projects/p1/analytics/raw-events?start=x&end=y', {
      cookie
    });
    expect(range.body).toMatchObject({ error: 'invalid_range' });
    expect(seen.some((url) => url.pathname.endsWith('/analytics/raw-events'))).toBe(false);
  });

  it('maps Worker failures like the other reports', async () => {
    const cases: Array<[Response, number, string]> = [
      [Response.json({ error: 'unauthorized' }, { status: 401 }), 401, 'access_revoked'],
      [Response.json({ error: 'not_found' }, { status: 404 }), 404, 'not_found'],
      [Response.json({ error: 'invalid_request' }, { status: 400 }), 400, 'invalid_request'],
      [
        Response.json(
          { error: 'invalid_range', field: 'end', message: 'Bad end.' },
          { status: 400 }
        ),
        400,
        'invalid_range'
      ],
      [Response.json({ error: 'boom' }, { status: 500 }), 503, 'remote_unavailable']
    ];
    for (const [remoteResponse, status, error] of cases) {
      const { api, cookie } = await start(() => remoteResponse.clone());
      const result = await api.call(`/api/projects/p1/analytics/raw-events?${RANGE}`, { cookie });
      expect(result.status).toBe(status);
      expect(result.body).toMatchObject({ error });
    }
  });
});
