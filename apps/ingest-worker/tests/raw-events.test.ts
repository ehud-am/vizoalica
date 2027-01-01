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
});
