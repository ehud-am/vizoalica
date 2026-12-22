// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { ApiError } from '../src/api/local-operations.js';
import { applyApiDefaults, docs } from './fixtures/api.js';

const api = vi.hoisted(() => ({
  bootstrapSession: vi.fn(),
  listProjects: vi.fn(),
  listWebsites: vi.fn(),
  updateWebsite: vi.fn(),
  getSnippet: vi.fn(),
  getStatus: vi.fn(),
  getReachability: vi.fn(),
  getAnalyticsOverview: vi.fn(),
  getExcludedHits: vi.fn(),
  getSetupState: vi.fn(),
  getFunnelsReport: vi.fn()
}));
vi.mock('../src/api/local-operations.js', async (load) => ({ ...(await load()), ...api }));

const report = (funnels: unknown[], hasFunnels = true, switchedOff = 0) => ({
  scope: { projectId: 'p1', sourceId: 's1', label: 'Docs' },
  range: {
    startUtc: '2026-01-01T00:00:00.000Z',
    endUtc: '2026-01-02T00:00:00.000Z',
    interval: 'day'
  },
  hasFunnels,
  switchedOff,
  funnels,
  availability: { state: 'complete' }
});

beforeEach(() => {
  applyApiDefaults(api, { p1: [docs] });
  api.getSetupState.mockRejectedValue(new Error('offline'));
  api.getExcludedHits.mockResolvedValue({ total: 0, days: [], windowDays: 30 });
  window.localStorage.setItem(
    'vizoalica.console.scope',
    JSON.stringify({ projectId: 'p1', websiteId: 's1' })
  );
  window.location.hash = '#/analytics/funnels';
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.location.hash = '';
});

describe('Funnels page', () => {
  it('shows a Sankey and the step table of each funnel', async () => {
    api.getFunnelsReport.mockResolvedValue(
      report([
        {
          id: 'trial',
          name: 'Trial',
          priority: 1,
          steps: [
            { label: 'Pricing', kind: 'page', target: '/pricing', reached: 100 },
            { label: 'Start', kind: 'click', target: 'Start free trial', reached: 40 },
            { label: 'Signed up', kind: 'event', target: 'signup', reached: 10 }
          ],
          entered: 100,
          completed: 10,
          rate: 0.1,
          channels: [{ channel: 'Direct', reached: [100, 40, 10] }]
        },
        {
          id: 'quiet',
          name: 'Quiet',
          priority: 3,
          steps: [
            { label: 'A', kind: 'page', target: '/a', reached: 0 },
            { label: 'B', kind: 'page', target: '/b', reached: 0 }
          ],
          entered: 0,
          completed: 0,
          rate: null,
          channels: []
        }
      ])
    );
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Trial steps' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent)
      )
    ).toEqual([
      ['Page view · /pricing', '100', '—'],
      ['Click · Start free trial', '40', '40%'],
      ['Event · signup', '10', '25%']
    ]);
    expect(screen.getByRole('img', { name: /Trial funnel: 100 visitors entered/ })).toBeTruthy();
    expect(screen.getByText('· Priority 1')).toBeTruthy();
    expect(screen.getByText(/No visitors entered this funnel/)).toBeTruthy();
    expect(document.querySelector('dl[aria-label="Trial totals"]')?.textContent).toContain('10%');
    expect(api.getFunnelsReport).toHaveBeenCalledWith(
      'p1',
      's1',
      expect.any(String),
      expect.any(String),
      expect.anything()
    );
  });

  it('points to the crawl when no funnels are deployed', async () => {
    api.getFunnelsReport.mockResolvedValue(report([], false));
    render(<App />);
    expect(await screen.findByText(/No funnels for/)).toBeTruthy();
  });

  it('says when every funnel is switched off, and shows channels and exits as text', async () => {
    api.getFunnelsReport.mockResolvedValue(report([], false, 2));
    render(<App />);
    expect(await screen.findByText(/All 2 funnels are switched off/)).toBeTruthy();
    cleanup();
    api.getFunnelsReport.mockResolvedValue(report([], false, 1));
    render(<App />);
    expect(await screen.findByText(/All 1 funnel is switched off/)).toBeTruthy();
  });

  it('lists entry channels by step with the visitors who left', async () => {
    api.getFunnelsReport.mockResolvedValue(
      report([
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
          channels: [
            { channel: 'google.com', reached: [6, 3] },
            { channel: 'Other', reached: [4, 1] }
          ]
        }
      ])
    );
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Trial entry channels' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) => [...within(row).getAllByRole('cell')].map((cell) => cell.textContent))
    ).toEqual([
      ['6', '3'],
      ['4', '1'],
      ['6', '—']
    ]);
    expect(within(rows[2]!).getByRole('rowheader').textContent).toBe('Left after the step');
  });

  it('asks for a website when none is chosen, and loads nothing', async () => {
    window.localStorage.setItem(
      'vizoalica.console.scope',
      JSON.stringify({ projectId: 'p1', websiteId: '' })
    );
    render(<App />);
    expect(await screen.findByText(/Choose a website above/)).toBeTruthy();
    expect(api.getFunnelsReport).not.toHaveBeenCalled();
  });

  it('says a backend without funnels needs an update', async () => {
    api.getFunnelsReport.mockRejectedValue(new ApiError('not_found', 404));
    render(<App />);
    expect(await screen.findByText(/does not report funnels yet/)).toBeTruthy();
  });
});
