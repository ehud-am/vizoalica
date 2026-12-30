import { useEffect, useState } from 'react';
import { geoCentroid } from 'd3-geo';
import { loadRegionCollection } from 'react-svg-worldmap-regions';
import type { RegionsReport } from '../../api/local-operations.js';
import { PLACE_OVERRIDES } from './place-overrides.js';
import { rankedRegions, regionId, type Place, type Places } from './regions.js';

/** Bundled names and positions for the countries in the report. Nothing leaves the browser. */
export function useRegionPlaces(report: RegionsReport | undefined): Places {
  const [places, setPlaces] = useState<Places>(new Map());
  useEffect(() => {
    let current = true;
    const load = async () => {
      const found = new Map<string, Place>();
      for (const entry of report?.countries ?? []) {
        const wanted = rankedRegions(entry.regions).map((row) =>
          regionId(entry.country, row.region)
        );
        for (const id of wanted) {
          const override = PLACE_OVERRIDES.get(id);
          if (override) found.set(id, override);
        }
        // States and similar first; every administrative division only for codes still unmatched.
        for (const tier of ['governing', 'all'] as const) {
          if (wanted.every((id) => found.has(id))) break;
          const loaded = await loadRegionCollection(entry.country, { level: 0, tier });
          for (const region of loaded?.regions ?? [])
            if (!found.has(region.id))
              found.set(region.id, {
                name: region.name,
                coordinates: geoCentroid(region.geometry)
              });
        }
      }
      if (current) setPlaces(found);
    };
    // Without the files the table still shows the codes, and the map shows no markers.
    void load().catch(() => undefined);
    return () => {
      current = false;
    };
  }, [report]);
  return places;
}
