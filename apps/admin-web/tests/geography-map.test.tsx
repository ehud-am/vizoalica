// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_SCALE, REGION_SCALE, GeographyMap } from '../src/analytics/geo/GeographyMap.js';
import { toLocationData } from '../src/analytics/geo/locations.js';

// The library's zoom needs real layout, so what this component passes to it is checked instead.
const map = vi.hoisted(() => ({ props: undefined as any }));
vi.mock('react-svg-worldmap', () => ({
  default: (props: unknown) => {
    map.props = props;
    return null;
  }
}));
vi.mock('react-svg-worldmap-regions', () => ({ createRegionsDetailProvider: () => ({}) }));

afterEach(cleanup);

const data = toLocationData({
  items: [
    { label: 'US', count: 100 },
    { label: 'T1', count: 3 }
  ],
  otherCount: 0,
  total: 103
});
const report = {
  enabled: true,
  startUtc: '2026-12-28T00:00:00.000Z',
  endUtc: '2026-12-30T00:00:00.000Z',
  topPlaces: 10,
  countries: [{ country: 'US', views: 40, regions: [{ region: 'CA', views: 40 }] }]
};
const places = new Map([
  ['US-CA', { name: 'California', coordinates: [-119, 37] as [number, number] }]
]);

describe('GeographyMap', () => {
  it('shades countries, and adds state markers only once zoomed in', () => {
    render(<GeographyMap data={data} report={report} places={places} />);
    expect(screen.getByRole('figure')).toBeTruthy();
    expect(map.props.data).toEqual([{ country: 'us', value: 100 }]);
    expect(map.props.pins).toEqual([]);
    expect(MAX_SCALE).toBeLessThan(8);
    expect(map.props.zoom.maxScale).toBe(MAX_SCALE);
    act(() => map.props.onZoomChange({ scale: REGION_SCALE, translate: [0, 0] }));
    expect(map.props.pins).toHaveLength(1);
    act(() => map.props.onZoomChange({ scale: 1, translate: [0, 0] }));
    expect(map.props.pins).toEqual([]);
    expect(map.props.zoom.showCountryLabels).toBe(false);
    expect(map.props.detailLevel).toBe('regions');
    expect(screen.getByRole('figure').textContent).toContain('States:');
    expect(map.props.styleFunction({ countryValue: 100 }).fill).toBe('var(--map-4)');
    expect(map.props.styleFunction({}).fill).toBe('var(--map-none)');
  });

  it('is the same map without state counts, with no markers or state borders', () => {
    render(<GeographyMap data={data} places={new Map()} />);
    act(() => map.props.onZoomChange({ scale: REGION_SCALE, translate: [0, 0] }));
    expect(map.props.pins).toEqual([]);
    expect(map.props.detailLevel).toBe('countries');
    expect(screen.getByRole('figure').textContent).not.toContain('States:');
    expect(map.props.hrefFunction({ countryCode: 'FR' })).toBeUndefined();
  });

  it('copes with a range that has no located countries', () => {
    const none = toLocationData({ items: [], otherCount: 0, total: 0 });
    render(<GeographyMap data={none} report={report} places={new Map()} />);
    expect(map.props.data).toEqual([]);
    expect(map.props.pins).toEqual([]);
  });
});
