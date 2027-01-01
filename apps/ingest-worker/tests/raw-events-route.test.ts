import { describe, expect, it, vi } from 'vitest';
import { handleAdminRequest } from '../src/http/admin-adapter.js';

const RANGE = 'start=2026-01-01T00:00:00.000Z&end=2026-01-02T00:00:00.000Z';
const result = { events: [], hasMore: false, partial: false };

function setup(withReader = true) {
  const readRawEvents = vi.fn(async () => result);
  const repositories = { saveAdminAudit: vi.fn(async () => undefined) };
  const call = (path: string, authorization: string | null = 'Bearer secret') =>
    handleAdminRequest(
      new Request(`https://worker.test${path}`, {
        headers: authorization ? { authorization } : {}
      }),
      {
        repositories: repositories as never,
        adminSecret: 'secret',
        ...(withReader ? { readRawEvents } : {})
      }
    );
  return { call, readRawEvents };
}
const path = (query: string) => `/v1/admin/projects/p1/analytics/raw-events?${query}`;

describe('raw events admin route', () => {
  it('rejects a missing credential without reading', async () => {
    const { call, readRawEvents } = setup();
    expect((await call(path(RANGE), null))?.status).toBe(401);
    expect(readRawEvents).not.toHaveBeenCalled();
  });

  it('passes the range, website and filters, with a no-store header', async () => {
    const { call, readRawEvents } = setup();
    const response = await call(
      path(`${RANGE}&source_id=s1&type=custom_event&name=signup&page=%2Fblog&rage=1`)
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get('cache-control')).toBe('no-store');
    expect(readRawEvents).toHaveBeenCalledWith({
      projectId: 'p1',
      sourceId: 's1',
      startUtc: '2026-01-01T00:00:00.000Z',
      endUtc: '2026-01-02T00:00:00.000Z',
      filter: { type: 'custom_event', name: 'signup', page: '/blog', rage: true },
      limit: 100
    });
  });

  it('asks for one event when an id is given', async () => {
    const { call, readRawEvents } = setup();
    await call(path(`${RANGE}&id=e1`));
    expect(readRawEvents).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { id: 'e1' }, limit: 1 })
    );
  });

  it('refuses a bad type, an empty filter, a control character, or a bad range', async () => {
    const { call, readRawEvents } = setup();
    for (const query of [
      `${RANGE}&type=nope`,
      `${RANGE}&page=`,
      `${RANGE}&name=a%00b`,
      'start=x&end=y'
    ])
      expect((await call(path(query)))?.status).toBe(400);
    expect(readRawEvents).not.toHaveBeenCalled();
  });

  it('is not found when the backend cannot read raw events', async () => {
    const { call } = setup(false);
    expect((await call(path(RANGE)))?.status).toBe(404);
  });
});
