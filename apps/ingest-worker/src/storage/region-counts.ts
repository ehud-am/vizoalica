import type { RegionCountry, RegionsReport } from '../../../ingest-api/src/domain/types.js';
import type { D1Database } from '../env.js';

/**
 * Page views by state or province, kept as daily totals per country and subdivision. No visitor
 * token or identifier is stored with them.
 */

type Statement = ReturnType<D1Database['prepare']>;

export const TOP_REGIONS = 10;
export const OTHER_REGION = 'Other';
const UNKNOWN_REGION = 'Unknown';

export type RegionHit = {
  projectId: string;
  sourceId: string;
  day: string;
  country: string;
  region: string;
  eventDigest: string;
};

/** Counts only events this request saw first, so a retried batch adds nothing. */
export function regionStatements(db: D1Database, hits: RegionHit[], nonce: string): Statement[] {
  const groups = new Map<string, RegionHit & { digests: string[] }>();
  for (const hit of hits) {
    const key = JSON.stringify([hit.sourceId, hit.day, hit.country, hit.region]);
    const group = groups.get(key) ?? { ...hit, digests: [] };
    group.digests.push(hit.eventDigest);
    groups.set(key, group);
  }
  return Array.from(groups.values(), (group) =>
    db
      .prepare(
        `INSERT INTO region_daily (project_id, source_id, day_utc, country, region, views)
         SELECT ?, ?, ?, ?, ?, COUNT(*) FROM dashboard_seen_events
         WHERE project_id = ? AND request_nonce = ? AND event_digest IN (${group.digests.map(() => '?').join(', ')})
         HAVING COUNT(*) > 0
         ON CONFLICT(source_id, day_utc, country, region) DO UPDATE SET views = views + excluded.views`
      )
      .bind(
        group.projectId,
        group.sourceId,
        group.day,
        group.country,
        group.region,
        group.projectId,
        nonce,
        ...group.digests
      )
  );
}

export async function deleteExpiredRegionData(
  db: D1Database,
  expireBeforeDay: string
): Promise<void> {
  await db.prepare('DELETE FROM region_daily WHERE day_utc < ?').bind(expireBeforeDay).run();
}

/** Every UTC day the range touches; the leading places are picked over the whole range. */
export async function readRegionsReport(
  db: D1Database,
  input: {
    projectId: string;
    sourceId: string;
    startUtc: string;
    endUtc: string;
    enabled: boolean;
  }
): Promise<RegionsReport> {
  const first = input.startUtc.slice(0, 10);
  const last = new Date(Date.parse(input.endUtc) - 1).toISOString().slice(0, 10);
  const { results } = await db
    .prepare(
      `SELECT country, region, SUM(views) AS views FROM region_daily
       WHERE project_id = ? AND source_id = ? AND day_utc >= ? AND day_utc <= ?
       GROUP BY country, region ORDER BY views DESC, region ASC`
    )
    .bind(input.projectId, input.sourceId, first, last)
    .all<{ country: string; region: string; views: number }>();
  const countries = new Map<string, RegionCountry & { rest: number }>();
  for (const row of results) {
    const entry = countries.get(row.country) ?? {
      country: row.country,
      views: 0,
      regions: [],
      rest: 0
    };
    const views = Number(row.views);
    entry.views += views;
    // Rows arrive with the most views first, so the first ten known places are the leading ones.
    if (row.region !== UNKNOWN_REGION && entry.regions.length < TOP_REGIONS)
      entry.regions.push({ region: row.region, views });
    else entry.rest += views;
    countries.set(row.country, entry);
  }
  return {
    ...input,
    topPlaces: TOP_REGIONS,
    countries: Array.from(countries.values(), ({ rest, ...entry }) => ({
      ...entry,
      regions: rest ? [...entry.regions, { region: OTHER_REGION, views: rest }] : entry.regions
    })).sort((a, b) => b.views - a.views || a.country.localeCompare(b.country))
  };
}
