import { formatNumber, formatShare } from '../../format.js';
import { describeLocation } from '../../geo/geo-labels.js';
import type { RegionsReportState } from '../useRegionsReport.js';
import { eventListHref } from '../RawEventsPages.js';
import { OTHER_REGION, rankedRegions, regionId, type Places, statesTableId } from './regions.js';

/** The UTC date of an instant, or of the instant just before an exclusive end. */
const utcDay = (instant: string, exclusive = 0) =>
  new Date(Date.parse(instant) - exclusive).toISOString().slice(0, 10);

/** States and provinces by country, with a bar per row. The accessible equivalent of the markers. */
export function RegionTable({
  state,
  places,
  websiteChosen
}: {
  state: RegionsReportState;
  places: Places;
  websiteChosen: boolean;
}) {
  const { report, status, error, retry } = state;
  const body = () => {
    if (!websiteChosen) return <p>Choose one website to see states and provinces.</p>;
    if (status === 'error')
      return (
        <p role="alert">
          {error}{' '}
          <button type="button" className="secondary" onClick={retry}>
            Try again
          </button>
        </p>
      );
    if (!report) return <p>Loading states and provinces…</p>;
    if (report.countries.length === 0)
      return (
        <p>
          {report.enabled
            ? 'No state or province counts in this range yet.'
            : 'Turned off for this website. Switch it on from the website page under Manage.'}
        </p>
      );
    return report.countries.map((entry) => {
      const name = describeLocation(entry.country).name;
      const ranked = rankedRegions(entry.regions);
      const rows = [...ranked, ...entry.regions.filter((row) => row.region === OTHER_REGION)];
      const top = Math.max(...rows.map((row) => row.views));
      return (
        <div
          className="data-scroll"
          key={entry.country}
          id={statesTableId(entry.country)}
          tabIndex={-1}
        >
          <table>
            <caption>{name}</caption>
            <thead>
              <tr>
                <th scope="col" className="numeric">
                  Rank
                </th>
                <th scope="col">State or province</th>
                <th scope="col" className="numeric">
                  Page views
                </th>
                <th scope="col" className="numeric">
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.region}>
                  <td className="numeric">{index < ranked.length ? index + 1 : '—'}</td>
                  <th scope="row">
                    {row.region === OTHER_REGION
                      ? 'Other or unknown'
                      : (places.get(regionId(entry.country, row.region))?.name ?? row.region)}
                    <span
                      className="region-bar"
                      aria-hidden="true"
                      style={{ width: `${(row.views / top) * 100}%` }}
                    />
                  </th>
                  <td className="numeric">
                    {row.region === OTHER_REGION ? (
                      formatNumber(row.views)
                    ) : (
                      <a
                        href={eventListHref({
                          type: 'page_view',
                          country: entry.country,
                          region: row.region
                        })}
                      >
                        {formatNumber(row.views)}
                      </a>
                    )}
                  </td>
                  <td className="numeric">{formatShare(row.views, entry.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    });
  };
  return (
    <section className="dashboard-card region-table" aria-labelledby="region-table-title">
      <h2 id="region-table-title">States and provinces</h2>
      {report && report.countries.length > 0 && (
        <p className="secondary-text">
          The {report.topPlaces} leading places in each country are listed. The rest, and unknown
          locations, are in Other.
        </p>
      )}
      {report && report.countries.length > 0 && (
        <p className="secondary-text">
          Counts cover whole UTC days, {utcDay(report.startUtc)} to {utcDay(report.endUtc, 1)}, so
          they can differ from the country totals for the chosen range. Bots, visitors who denied
          consent and times when counting was off are not included.
          {!report.enabled && ' Counting is now turned off; these are earlier counts.'}
        </p>
      )}
      {body()}
    </section>
  );
}
