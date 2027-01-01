// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { flattenFields } from '../src/analytics/RawEventsPages.js';
import { hrefFor } from '../src/router.js';

const api = vi.hoisted(() => ({
  bootstrapSession: vi.fn(),
  listProjects: vi.fn(),
  listWebsites: vi.fn(),
  getStatus: vi.fn(),
  getReachability: vi.fn(),
  getAnalyticsRawEvents: vi.fn()
}));
vi.mock('../src/api/local-operations.js', async (load) => ({ ...(await load()), ...api }));

const record = {
  projectId: 'p1',
  sourceId: 's1',
  trustLevel: 'origin-checked',
  consentState: 'unknown',
  receivedAt: '2026-01-01T10:00:00.000Z',
  event: {
    id: 'e1',
    type: 'com.vizoalica.page_view.v1',
    time: '2026-01-01T10:00:00.000Z',
    data: { page: { url_path: '/blog' }, visitor: { anonymous_id: 'abc' } }
  }
};

beforeEach(() => {
  api.bootstrapSession.mockResolvedValue(undefined);
  api.listProjects.mockResolvedValue([{ id: 'p1', name: 'Acme', websiteCount: 1 }]);
  api.listWebsites.mockResolvedValue([]);
  api.getStatus.mockResolvedValue({
    collection: 'healthy',
    aggregation: 'available',
    configuration: 'healthy',
    dataAccess: 'available'
  });
  api.getReachability.mockResolvedValue({
    configEndpointReachable: true,
    configEndpointCheckedAt: '2026-01-01T00:00:00.000Z',
    configEndpointError: null
  });
  api.getAnalyticsRawEvents.mockResolvedValue({ events: [record], hasMore: false, partial: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('event drill-down', () => {
  it('lists the events behind a page and links each to its detail', async () => {
    window.location.hash = '#/analytics/event-list?type=page_view&page=%2Fblog';
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Events table' });
    expect(api.getAnalyticsRawEvents).toHaveBeenCalledWith(
      'p1',
      undefined,
      expect.any(String),
      expect.any(String),
      { type: 'page_view', page: '/blog' },
      expect.anything()
    );
    const link = within(table).getAllByRole('link')[0]!;
    expect(link.getAttribute('href')).toBe(
      hrefFor('analytics/event-detail', undefined, { id: 'e1' })
    );
  });

  it('shows every stored field of one event', async () => {
    window.location.hash = '#/analytics/event-detail?id=e1';
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Event fields table' });
    await waitFor(() => expect(within(table).getByText('data.page.url_path')).toBeTruthy());
    expect(within(table).getByText('/blog')).toBeTruthy();
    expect(within(table).getByText('data.visitor.anonymous_id')).toBeTruthy();
  });

  it('flattens nested fields into dotted names', () => {
    expect(flattenFields({ a: { b: 1 }, c: 'x', d: [1, 2] })).toEqual([
      ['a.b', '1'],
      ['c', 'x'],
      ['d', '[1,2]']
    ]);
  });

  it('explains an empty result, a partial search and every active filter', async () => {
    api.getAnalyticsRawEvents.mockResolvedValue({ events: [], hasMore: true, partial: true });
    window.location.hash =
      '#/analytics/event-list?type=action&name=Buy&referrer=x&source=a&medium=b&campaign=c&rage=1';
    render(<App />);
    await screen.findByText(/No stored events match/);
    expect(screen.getByText(/older matches may be missing/)).toBeTruthy();
    expect(screen.getByText(/Rage clicks only/)).toBeTruthy();
    expect(screen.getByText('Buy')).toBeTruthy();
  });

  it('summarizes each event type and says when more exist', async () => {
    const at = '2026-01-01T10:00:00.000Z';
    api.getAnalyticsRawEvents.mockResolvedValue({
      events: [
        {
          ...record,
          event: {
            id: 'c',
            type: 'com.vizoalica.custom_event.v1',
            time: at,
            data: { name: 'signup', page: { url_path: '/p' } }
          }
        },
        {
          ...record,
          event: {
            id: 'a',
            type: 'com.vizoalica.action.v1',
            time: at,
            data: { action: { name: 'Buy', rage: true }, page: { url_path: '/q' } }
          }
        },
        { ...record, event: { id: 'z', type: 'other.v1', time: at } }
      ],
      hasMore: true,
      partial: false
    });
    window.location.hash = '#/analytics/event-list';
    render(<App />);
    await screen.findByText('signup on /p');
    expect(screen.getByText('Buy on /q (rage click)')).toBeTruthy();
    expect(screen.getByText(/Showing the newest 3 events/)).toBeTruthy();
  });

  it('says an event was not found', async () => {
    api.getAnalyticsRawEvents.mockResolvedValue({ events: [], hasMore: false, partial: false });
    window.location.hash = '#/analytics/event-detail?id=gone';
    render(<App />);
    await screen.findByText(/This event was not found/);
  });

  it('offers a retry when the request fails', async () => {
    api.getAnalyticsRawEvents.mockRejectedValue(new Error('boom'));
    window.location.hash = '#/analytics/event-list';
    render(<App />);
    await screen.findByRole('alert');
  });

  it('flattens empty objects', () => {
    expect(flattenFields({ a: {} })).toEqual([['a', '{}']]);
  });
});
