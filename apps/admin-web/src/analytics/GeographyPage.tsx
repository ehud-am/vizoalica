import { useScope } from '../scope/ScopeProvider.js';
import { AnalyticsView } from './AnalyticsView.js';
import { ContinentSummary } from './geo/ContinentSummary.js';
import { CountryTable } from './geo/CountryTable.js';
import { WorldMap } from './geo/WorldMap.js';
import { toLocationData } from './geo/locations.js';
import { RegionMap } from './geo/RegionMap.js';
import { RegionTable } from './geo/RegionTable.js';
import { hasRegionRows } from './geo/regions.js';
import { useRegionPlaces } from './geo/useRegionPlaces.js';
import { useRegionsReport } from './useRegionsReport.js';

export function GeographyPage() {
  const { websiteId } = useScope();
  const regions = useRegionsReport();
  const places = useRegionPlaces(regions.report);
  return (
    <AnalyticsView
      page="geography"
      title="Geography"
      description="Where your visitors are, by country, state or province, and continent."
    >
      {(overview) => {
        const data = toLocationData(overview.rankings.countries);
        if (data.total === 0) return <p className="chart-empty">No location data in this range.</p>;
        return (
          <div className="geo-layout">
            {hasRegionRows(regions.report) ? (
              <RegionMap data={data} report={regions.report!} places={places} />
            ) : (
              <WorldMap data={data} />
            )}
            <RegionTable state={regions} places={places} websiteChosen={Boolean(websiteId)} />
            <ContinentSummary data={data} />
            <CountryTable data={data} />
          </div>
        );
      }}
    </AnalyticsView>
  );
}
