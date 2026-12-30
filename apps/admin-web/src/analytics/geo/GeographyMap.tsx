import { useMemo, useState, type ComponentProps, type FocusEvent } from 'react';
import WorldMap, { type ISOCode, type MapPin } from 'react-svg-worldmap';
import { createRegionsDetailProvider } from 'react-svg-worldmap-regions';
import type { RegionsReport } from '../../api/local-operations.js';
import { formatNumber, formatShare } from '../../format.js';
import type { LocationData, LocationRow } from './locations.js';
import { countryRowId, rankedRegions, regionId, statesTableId, type Places } from './regions.js';

/** The zoom level from which state borders and markers are drawn. */
export const REGION_SCALE = 3;
/** Below 8, where the library would ask for finer borders than the console bundles. */
export const MAX_SCALE = 7.5;
const STEPS = 4;

/** The three leading states of a country differ by shape as well as color. */
const LEADERS = [
  { shape: 'diamond', color: 'var(--map-pin-1)', symbol: '◆' },
  { shape: 'square', color: 'var(--map-pin-2)', symbol: '■' },
  { shape: 'pin', color: 'var(--map-pin-3)', symbol: '●' }
] as const;

/**
 * Class 1..4 on a square-root scale between the smallest and the largest value shown, so a few
 * large countries neither wash out the rest nor push every other country into the top class.
 */
export function stepFor(count: number, min: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  if (max <= min) return STEPS;
  const position = (Math.sqrt(count) - Math.sqrt(min)) / (Math.sqrt(max) - Math.sqrt(min));
  return Math.min(STEPS, Math.max(1, 1 + Math.floor(position * (STEPS - 1) + 1e-9)));
}

/** One marker per listed state. Its name, rank and count show on hover or focus. */
export function regionPins(report: RegionsReport | undefined, places: Places): MapPin[] {
  return (report?.countries ?? []).flatMap((entry) =>
    rankedRegions(entry.regions).flatMap((row, index) => {
      const id = regionId(entry.country, row.region);
      const place = places.get(id);
      if (!place) return [];
      const leader = LEADERS[index];
      return [
        {
          id,
          coordinates: place.coordinates,
          caption: '',
          tooltip: `${place.name}: ${formatNumber(row.views)} page views, rank ${index + 1}`,
          shape: leader?.shape ?? 'pin',
          color: leader?.color ?? 'var(--map-pin-other)',
          priority: row.views
        }
      ];
    })
  );
}

/** The marker under the pointer or focus; undefined for anything else. */
const markerOf = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-map-pin]') ? target : undefined;

/**
 * The library places a tooltip from the pointer only, and only once it is shown, so a focused
 * marker gives it its own position in the next frame.
 */
function placeTooltip(marker: Element) {
  requestAnimationFrame(() => {
    if (document.activeElement !== marker) return;
    const box = marker.getBoundingClientRect();
    marker.dispatchEvent(
      new MouseEvent('mousemove', {
        bubbles: true,
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2
      })
    );
  });
}

/** Moves to the country's row in the tables below the map: its states when listed there. */
function showInTable(code: string) {
  const target =
    document.getElementById(statesTableId(code)) ?? document.getElementById(countryRowId(code));
  target?.scrollIntoView?.({ block: 'center' });
  target?.focus({ preventScroll: true });
}

/**
 * The world map: countries shaded by page views and, when states are counted, a marker per state
 * once zoomed in. It draws bundled shapes only (no map service is contacted), and the tables
 * below carry every value, so color alone never carries information.
 */
export function GeographyMap({
  data,
  report,
  places
}: {
  data: LocationData;
  /** Set only when there are states to show. */
  report?: RegionsReport | undefined;
  places: Places;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [active, setActive] = useState('');
  const provider = useMemo(() => createRegionsDetailProvider(), []);
  const pins = useMemo(() => regionPins(report, places), [report, places]);
  const byCode = useMemo(
    () => new Map(data.rows.filter((row) => row.kind === 'country').map((row) => [row.code!, row])),
    [data.rows]
  );
  const countries = [...byCode.values()];
  const counts = countries.map((row) => row.count);
  const max = Math.max(0, ...counts);
  const min = counts.length ? Math.min(...counts) : 0;
  const describe = (row: LocationRow) =>
    `${row.name}: ${formatNumber(row.count)} page views, ${formatShare(row.count, data.total)}`;
  const title = report ? 'Page views by country and state' : 'Page views by country';

  /** A country with traffic is a link to its row, so it is reachable and named by keyboard. */
  const linkFor = (code: string): ComponentProps<'a'> | undefined => {
    const row = byCode.get(code.toUpperCase());
    if (!row) return undefined;
    return {
      href: '#/analytics/geography',
      'aria-label': describe(row),
      onClick: (event) => {
        event.preventDefault();
        showInTable(row.code!);
      },
      onFocus: () => setActive(describe(row)),
      onBlur: () => setActive(''),
      onMouseEnter: () => setActive(describe(row)),
      onMouseLeave: () => setActive('')
    };
  };

  const focusMarker = (event: FocusEvent) => {
    const marker = markerOf(event.target);
    if (!marker) return;
    setActive(marker.getAttribute('aria-label') ?? '');
    placeTooltip(marker);
  };

  return (
    <figure
      className="dashboard-card world-map"
      aria-label={title}
      onFocus={focusMarker}
      onBlur={(event) => markerOf(event.target) && setActive('')}
      onMouseOver={(event) =>
        markerOf(event.target) &&
        setActive((event.target as Element).getAttribute('aria-label') ?? '')
      }
      onMouseOut={(event) => markerOf(event.target) && setActive('')}
    >
      <figcaption>
        <h2>{title}</h2>
        <p>
          {report
            ? 'Zoom in for state and province markers. Select a country to see its numbers below.'
            : 'Select a country to see its numbers below.'}
        </p>
      </figcaption>
      <WorldMap
        data={countries.map((row) => ({
          country: row.code!.toLowerCase() as ISOCode,
          value: row.count
        }))}
        size="responsive"
        theme="atlasLight"
        projection="equalEarth"
        showAntarctica={false}
        backgroundColor="var(--map-water)"
        borderColor="var(--map-outline)"
        tooltipBgColor="var(--map-tooltip)"
        tooltipTextColor="var(--map-tooltip-text)"
        pinOutlineColor="var(--color-surface-raised)"
        valueSuffix="page views"
        styleFunction={({ countryValue }) => ({
          fill: countryValue ? `var(--map-${stepFor(countryValue, min, max)})` : 'var(--map-none)',
          stroke: 'var(--map-border)',
          strokeWidth: 0.6
        })}
        hrefFunction={({ countryCode }) => linkFor(countryCode)}
        zoom={{
          maxScale: MAX_SCALE,
          detailedGeometry: false,
          regionDetailMinScale: REGION_SCALE,
          showCountryLabels: false,
          keepOverlappingPins: true
        }}
        onZoomChange={({ scale }) => {
          const focused = markerOf(document.activeElement);
          if (focused && scale >= REGION_SCALE) placeTooltip(focused);
          // The markers go away here; focus stays on the map rather than falling to the page.
          else if (focused) focused.closest<SVGSVGElement>('svg')?.focus();
          setZoomed(scale >= REGION_SCALE);
        }}
        detailLevel={report ? 'regions' : 'countries'}
        detailProvider={provider}
        pins={zoomed ? pins : []}
      />
      <div className="map-foot" aria-hidden="true">
        <p className="map-readout">{active || 'Hover or focus a shaded country for its value.'}</p>
        <div className="map-legend">
          {pins.length > 0 && (
            <span className="legend-pins">
              States:
              {LEADERS.map((leader, index) => (
                <span key={leader.shape}>
                  <span style={{ color: leader.color }}>{leader.symbol}</span> {index + 1}
                </span>
              ))}
              <span>
                <span style={{ color: 'var(--map-pin-other)' }}>●</span> 4–10
              </span>
            </span>
          )}
          <span>{formatNumber(min)}</span>
          <span className="legend-ramp">
            {Array.from({ length: STEPS }, (_, index) => (
              <span key={index} style={{ background: `var(--map-${index + 1})` }} />
            ))}
          </span>
          <span>{formatNumber(max)} page views</span>
        </div>
      </div>
    </figure>
  );
}
