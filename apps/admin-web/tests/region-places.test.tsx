// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRegionPlaces } from '../src/analytics/geo/useRegionPlaces.js';
import { regionPins } from '../src/analytics/geo/GeographyMap.js';

const load = vi.hoisted(() => vi.fn());
vi.mock('react-svg-worldmap-regions', () => ({
  loadRegionCollection: load,
  createRegionsDetailProvider: () => ({})
}));

const point = (id: string) => ({
  id,
  name: id,
  geometry: { type: 'Point', coordinates: [1, 2] }
});
const report = (country: string, codes: string[]) => ({
  enabled: true,
  startUtc: '2026-12-28T00:00:00.000Z',
  endUtc: '2026-12-30T00:00:00.000Z',
  topPlaces: 10,
  countries: [{ country, views: 1, regions: codes.map((region, i) => ({ region, views: 50 - i })) }]
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('useRegionPlaces', () => {
  it('asks for every administrative division only when a code has no state', async () => {
    load.mockImplementation(async (_country: string, { tier }: { tier: string }) => ({
      regions: tier === 'all' ? [point('GB-ABD'), point('GB-SCT')] : [point('GB-SCT')]
    }));
    const data = report('GB', ['SCT', 'ABD']);
    const { result } = renderHook(() => useRegionPlaces(data));
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('stays empty for a country without files, a failed load, or no report', async () => {
    load.mockResolvedValue(undefined);
    const first = report('ZZ', ['A']);
    const one = renderHook(() => useRegionPlaces(first));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(one.result.current.size).toBe(0);
    load.mockRejectedValue(new Error('chunk'));
    const second = report('US', ['CA']);
    const two = renderHook(() => useRegionPlaces(second));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    expect(two.result.current.size).toBe(0);
    renderHook(() => useRegionPlaces(undefined)).unmount();
  });

  it('draws the fourth and later states plainly, and skips one it cannot place', () => {
    const places = new Map(
      ['A', 'B', 'C', 'D'].map((code) => [
        `US-${code}`,
        { name: code, coordinates: [1, 2] as [number, number] }
      ])
    );
    const pins = regionPins(report('US', ['A', 'B', 'C', 'D', 'E']), places);
    expect(pins.map((pin) => pin.shape)).toEqual(['diamond', 'square', 'pin', 'pin']);
    expect(pins[3]!.color).toBe('var(--map-pin-other)');
  });
});
