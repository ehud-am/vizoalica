import { describe, expect, it } from 'vitest';
import { readRawEvents } from '../src/storage/raw-events.js';

const record = (id: string, receivedAt: string, type: string, data: Record<string, unknown>) => ({
  projectId: 'p1',
  sourceId: 's1',
  trustLevel: 'origin-checked',
  consentState: 'unknown',
  receivedAt,
  event: { id, type, time: receivedAt, data }
});

function bucket(objects: Record<string, unknown[]>) {
  return {
    async list({ prefix }: { prefix?: string }) {
      return {
        objects: Object.keys(objects)
          .filter((key) => key.startsWith(prefix ?? ''))
          .map((key) => ({ key })),
        truncated: false
      };
    },
    async get(key: string) {
      const batch = objects[key];
      return batch ? { text: async () => JSON.stringify(batch) } : null;
    }
  };
}

const PV = 'com.vizoalica.page_view.v1';
const store = bucket({
  'events/p1/s1/2027-01-01/a.json': [
    record('1', '2027-01-01T10:00:00.000Z', PV, { page: { url_path: '/blog' } }),
    record('2', '2027-01-01T11:00:00.000Z', PV, { page: { url_path: '/blog' } }),
    record('3', '2027-01-01T12:00:00.000Z', PV, { page: { url_path: '/' } })
  ],
  'events/p1/s1/2026-12-01/b.json': [
    record('4', '2026-12-01T10:00:00.000Z', PV, { page: { url_path: '/blog' } })
  ],
  'events/p1/s2/2027-01-01/c.json': [
    record('5', '2027-01-01T13:00:00.000Z', 'com.vizoalica.custom_event.v1', {
      name: 'signup',
      page: { url_path: '/blog' }
    })
  ]
});
const range = { startUtc: '2027-01-01T00:00:00.000Z', endUtc: '2027-01-02T00:00:00.000Z' };

describe('readRawEvents', () => {
  it('returns the events behind a page row, newest first, within the range', async () => {
    const result = await readRawEvents(store, {
      projectId: 'p1',
      sourceId: 's1',
      ...range,
      filter: { type: 'page_view', page: '/blog' },
      limit: 100
    });
    expect(result.events.map((e) => e.event.id)).toEqual(['2', '1']);
    expect(result.hasMore).toBe(false);
  });

  it('spans every website of a project and filters by custom event name', async () => {
    const result = await readRawEvents(store, {
      projectId: 'p1',
      ...range,
      filter: { type: 'custom_event', name: 'signup' },
      limit: 100
    });
    expect(result.events.map((e) => e.event.id)).toEqual(['5']);
  });

  it('limits the list and says there is more', async () => {
    const result = await readRawEvents(store, {
      projectId: 'p1',
      ...range,
      filter: { page: '/blog' },
      limit: 1
    });
    expect(result.events).toHaveLength(1);
    expect(result.hasMore).toBe(true);
  });

  it('finds one event by id', async () => {
    const result = await readRawEvents(store, {
      projectId: 'p1',
      ...range,
      filter: { id: '3' },
      limit: 1
    });
    expect(result.events[0]?.event.id).toBe('3');
  });

  it('matches referrer (with Unknown for none), campaign labels, rage clicks and action names', async () => {
    const action = 'com.vizoalica.action.v1';
    const b = bucket({
      'events/p1/s1/2027-01-01/x.json': [
        record('a', '2027-01-01T10:00:00.000Z', PV, {
          page: { url_path: '/' },
          referrer: { origin: 'https://a.test' },
          campaign: { source: 'news', medium: 'email', campaign: 'spring' }
        }),
        record('b', '2027-01-01T11:00:00.000Z', PV, { page: { url_path: '/' } }),
        record('c', '2027-01-01T12:00:00.000Z', action, {
          page: { url_path: '/' },
          action: { name: 'Buy', rage: true }
        }),
        record('d', '2027-01-01T13:00:00.000Z', action, {
          page: { url_path: '/' },
          action: { name: 'Buy' }
        })
      ]
    });
    const ids = async (filter: Parameters<typeof readRawEvents>[1]['filter']) =>
      (await readRawEvents(b, { projectId: 'p1', ...range, filter, limit: 10 })).events.map(
        (e) => e.event.id
      );
    expect(await ids({ referrer: 'https://a.test' })).toEqual(['a']);
    expect(await ids({ type: 'page_view', referrer: 'Unknown' })).toEqual(['b']);
    expect(await ids({ source: 'news', medium: 'email', campaign: 'spring' })).toEqual(['a']);
    expect(await ids({ type: 'action', name: 'Buy', rage: true })).toEqual(['c']);
    expect(await ids({ type: 'action', name: 'Buy' })).toEqual(['d', 'c']);
  });

  it('skips unreadable, missing and malformed batches', async () => {
    const b = {
      async list() {
        return {
          objects: ['1', '2', '3', '4'].map((n) => ({ key: `events/p1/s1/2027-01-01/${n}.json` })),
          truncated: false
        };
      },
      async get(key: string) {
        if (key.endsWith('1.json')) return null;
        if (key.endsWith('2.json')) return { text: async () => 'not json' };
        if (key.endsWith('3.json')) return { text: async () => '{}' };
        return {
          text: async () =>
            JSON.stringify([
              { receivedAt: 'bad', event: { id: 'x' } },
              { receivedAt: '2027-01-01T10:00:00.000Z' },
              record('ok', '2027-01-01T10:00:00.000Z', PV, {})
            ])
        };
      }
    };
    const result = await readRawEvents(b, {
      projectId: 'p1',
      sourceId: 's1',
      ...range,
      filter: {},
      limit: 10
    });
    expect(result.events.map((e) => e.event.id)).toEqual(['ok']);
  });

  it('stops at its operation budget and says it is partial', async () => {
    const keys = Array.from({ length: 60 }, (_, n) => `events/p1/s1/2027-01-01/${n}.json`);
    const b = {
      async list() {
        return { objects: keys.map((key) => ({ key })), truncated: false };
      },
      async get() {
        return { text: async () => '[]' };
      }
    };
    const result = await readRawEvents(b, {
      projectId: 'p1',
      sourceId: 's1',
      ...range,
      filter: {},
      limit: 10
    });
    expect(result.partial).toBe(true);
  });

  it('pages through a long listing', async () => {
    let calls = 0;
    const b = {
      async list({ cursor }: { cursor?: string }) {
        calls += 1;
        return cursor
          ? { objects: [], truncated: false }
          : { objects: [], truncated: true, cursor: 'next' };
      },
      async get() {
        return null;
      }
    };
    await readRawEvents(b, { projectId: 'p1', ...range, filter: {}, limit: 10 });
    expect(calls).toBe(2);
  });

  it('is partial when even listing exhausts the budget', async () => {
    const b = {
      async list() {
        return { objects: [], truncated: true, cursor: 'more' };
      },
      async get() {
        return null;
      }
    };
    const result = await readRawEvents(b, { projectId: 'p1', ...range, filter: {}, limit: 10 });
    expect(result.partial).toBe(true);
  });

  it('matches what the Worker derived from the request, and skips events stored without it', async () => {
    const withContext = (id: string, context: Record<string, string>) => ({
      ...record(id, '2027-01-01T10:00:00.000Z', PV, { page: { url_path: '/' } }),
      context
    });
    const b = bucket({
      'events/p1/s1/2027-01-01/ctx.json': [
        withContext('de', {
          country: 'DE',
          region: 'BY',
          browser: 'Chrome',
          os: 'macOS',
          device: 'desktop',
          traffic: 'human',
          userAgentFamily: 'Chrome 120'
        }),
        withContext('us', { country: 'US', browser: 'Safari' }),
        record('old', '2027-01-01T10:00:00.000Z', PV, { page: { url_path: '/' } })
      ]
    });
    const ids = async (filter: Parameters<typeof readRawEvents>[1]['filter']) =>
      (await readRawEvents(b, { projectId: 'p1', ...range, filter, limit: 10 })).events.map(
        (e) => e.event.id
      );
    expect(await ids({ country: 'DE' })).toEqual(['de']);
    expect(await ids({ country: 'DE', region: 'BY' })).toEqual(['de']);
    expect(await ids({ browser: 'Safari' })).toEqual(['us']);
    expect(await ids({ os: 'macOS', device: 'desktop', traffic: 'human' })).toEqual(['de']);
    expect(await ids({ userAgent: 'Chrome 120' })).toEqual(['de']);
    expect(await ids({ country: 'FR' })).toEqual([]);
  });

  it('matches what the Worker derived from the request, and skips events stored without it', async () => {
    const withContext = (id: string, context: Record<string, string>) => ({
      ...record(id, '2027-01-01T10:00:00.000Z', PV, { page: { url_path: '/' } }),
      context
    });
    const b = bucket({
      'events/p1/s1/2027-01-01/ctx.json': [
        withContext('de', {
          country: 'DE',
          region: 'BY',
          browser: 'Chrome',
          os: 'macOS',
          device: 'desktop',
          traffic: 'human',
          userAgentFamily: 'Chrome 120'
        }),
        withContext('us', { country: 'US', browser: 'Safari' }),
        record('old', '2027-01-01T10:00:00.000Z', PV, { page: { url_path: '/' } })
      ]
    });
    const ids = async (filter: Parameters<typeof readRawEvents>[1]['filter']) =>
      (await readRawEvents(b, { projectId: 'p1', ...range, filter, limit: 10 })).events.map(
        (e) => e.event.id
      );
    expect(await ids({ country: 'DE' })).toEqual(['de']);
    expect(await ids({ country: 'DE', region: 'BY' })).toEqual(['de']);
    expect(await ids({ browser: 'Safari' })).toEqual(['us']);
    expect(await ids({ os: 'macOS', device: 'desktop', traffic: 'human' })).toEqual(['de']);
    expect(await ids({ userAgent: 'Chrome 120' })).toEqual(['de']);
    expect(await ids({ country: 'FR' })).toEqual([]);
  });
});
