import type { RegionsReport } from '../../api/local-operations.js';

export const OTHER_REGION = 'Other';

/** The name and map position of one state or province, keyed by an id such as `US-CA`. */
export interface Place {
  name: string;
  /** `[longitude, latitude]`. */
  coordinates: [number, number];
}
export type Places = ReadonlyMap<string, Place>;

export const regionId = (country: string, region: string) => `${country}-${region}`;

export const hasRegionRows = (report: RegionsReport | undefined): boolean =>
  Boolean(
    report?.countries.some((entry) => entry.regions.some((row) => row.region !== OTHER_REGION))
  );

/** Released states of one country, most page views first. "Other" is never a place. */
export const rankedRegions = (regions: ReadonlyArray<{ region: string; views: number }>) =>
  regions
    .filter((row) => row.region !== OTHER_REGION)
    .sort((a, b) => b.views - a.views || a.region.localeCompare(b.region));

/** Where a country's values are on the page, so the map can lead there. */
export const countryRowId = (code: string) => `country-${code}`;
export const statesTableId = (code: string) => `states-${code}`;
