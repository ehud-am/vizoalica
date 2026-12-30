import { useMemo, useState } from 'react';
import WorldMap, { type ISOCode, type MapPin } from 'react-svg-worldmap';
import { createRegionsDetailProvider } from 'react-svg-worldmap-regions';
import type { RegionsReport } from '../../api/local-operations.js';
import { formatNumber } from '../../format.js';
import type { LocationData } from './locations.js';
import { rankedRegions, regionId, type Places } from './regions.js';
import { stepFor } from './WorldMap.js';

/** The zoom level from which state borders and markers are drawn. */
export const REGION_SCALE = 3;
/** Below 8, where the library would ask for finer borders than the console bundles. */
export const MAX_SCALE = 7.5;

/** The three leading states of a country differ by shape as well as color. */
const LEADERS = [
  { shape: 'diamond', color: '#b45309' },
  { shape: 'square', color: '#1d4ed8' },
  { shape: 'pin', color: '#047857' }
] as const;

/**
 * One marker per released state. The library has one marker size, so rank and count are written
 * on the marker, and the higher count wins where captions would collide.
 */
export function regionPins(report: RegionsReport, places: Places): MapPin[] {
  return report.countries.flatMap((entry) =>
    rankedRegions(entry.regions).flatMap((row, index) => {
      const id = regionId(entry.country, row.region);
      const place = places.get(id);
      if (!place) return [];
      const leader = LEADERS[index];
      return [
        {
          id,
          coordinates: place.coordinates,
          caption: `#${index + 1} ${row.region} ${formatNumber(row.views)}`,
          tooltip: `${place.name}: ${formatNumber(row.views)} page views, rank ${index + 1}`,
          shape: leader?.shape ?? 'pin',
          color: leader?.color ?? '#6b7280',
          priority: row.views
        }
      ];
    })
  );
}

/** Zoomable world map: countries shaded by page views, then state markers once zoomed in. */
export function RegionMap({
  data,
  report,
  places
}: {
  data: LocationData;
  report: RegionsReport;
  places: Places;
}) {
  const [zoomed, setZoomed] = useState(false);
  const provider = useMemo(() => createRegionsDetailProvider(), []);
  const countries = data.rows.filter((row) => row.kind === 'country');
  const counts = countries.map((row) => row.count);
  const max = Math.max(0, ...counts);
  const min = counts.length ? Math.min(...counts) : 0;
  const pins = useMemo(() => regionPins(report, places), [report, places]);
  return (
    <figure className="dashboard-card world-map region-map">
      <figcaption>
        <h2>Page views by country and state</h2>
        <p>
          Zoom in to see state and province markers, labelled with their rank in the country and
          page views. The tables below list every value.
        </p>
      </figcaption>
      <WorldMap
        data={countries.map((row) => ({
          country: row.code!.toLowerCase() as ISOCode,
          value: row.count
        }))}
        size="responsive"
        projection="equalEarth"
        backgroundColor="var(--color-surface-raised)"
        valueSuffix="page views"
        labelColor="var(--color-text-primary)"
        labelHaloColor="var(--color-surface-raised)"
        styleFunction={({ countryValue }) => ({
          // The lighter half of the ramp, so state borders stay visible on the busiest country.
          fill: countryValue
            ? `var(--map-${Math.ceil(stepFor(countryValue, min, max) / 2)})`
            : 'var(--map-none)',
          stroke: 'var(--map-outline)',
          strokeWidth: 0.5
        })}
        zoom={{
          maxScale: MAX_SCALE,
          detailedGeometry: false,
          regionDetailMinScale: REGION_SCALE,
          keepOverlappingPins: true
        }}
        onZoomChange={({ scale }) => setZoomed(scale >= REGION_SCALE)}
        detailLevel="regions"
        detailProvider={provider}
        pins={zoomed ? pins : []}
      />
    </figure>
  );
}
