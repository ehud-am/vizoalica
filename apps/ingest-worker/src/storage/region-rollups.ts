import type { RegionCountry, RegionsReport } from '../../../ingest-api/src/domain/types.js';
import type { D1Database } from '../env.js';

/**
 * Visitors by state or province. While a UTC day runs, `region_progress` holds a daily token per
 * visitor. The scheduled job releases only subdivisions with at least MIN_REGION_VISITORS distinct
 * tokens that day, adds the rest into 'Other', and deletes the tokens. Suppressing per day, before
 * storage, means no choice of report range can recover a small count.
 */

type Statement = ReturnType<D1Database['prepare']>;

export const MIN_REGION_VISITORS = 10;
export const OTHER_REGION = 'Other';
/** Tokens never outlive this many days, even when the roll-up keeps failing. */
const MAX_PROGRESS_DAYS = 2;

export type RegionHit = {
  projectId: string;
  sourceId: string;
  day: string;
  token: string;
  country: string;
  region: string;
  eventDigest: string;
};

/** Counts only events this request saw first, so a retried batch adds nothing. */
export function regionStatements(db: D1Database, hits: RegionHit[], nonce: string): Statement[] {
  const groups = new Map<string, RegionHit & { digests: string[] }>();
  for (const hit of hits) {
    const key = JSON.stringify([hit.sourceId, hit.day, hit.token, hit.country, hit.region]);
    const group = groups.get(key) ?? { ...hit, digests: [] };
    group.digests.push(hit.eventDigest);
    groups.set(key, group);
  }
  return Array.from(groups.values(), (group) =>
    db
      .prepare(
        `INSERT INTO region_progress (project_id, source_id, day_utc, token, country, region, views)
         SELECT ?, ?, ?, ?, ?, ?, COUNT(*) FROM dashboard_seen_events
         WHERE project_id = ? AND request_nonce = ? AND event_digest IN (${group.digests.map(() => '?').join(', ')})
         HAVING COUNT(*) > 0
         ON CONFLICT(source_id, day_utc, token, country, region) DO UPDATE SET views = views + excluded.views`
      )
      .bind(
        group.projectId,
        group.sourceId,
        group.day,
        group.token,
        group.country,
        group.region,
        group.projectId,
        nonce,
        ...group.digests
      )
  );
}

export type ProgressRow = { country: string; region: string; token: string; views: number };

/** The counts of one website and day that may be kept. */
export function suppress(
  rows: ProgressRow[],
  minimum = MIN_REGION_VISITORS
): Array<{ country: string; region: string; views: number }> {
  const countries = new Map<string, Map<string, { tokens: Set<string>; views: number }>>();
  for (const row of rows) {
    const regions = countries.get(row.country) ?? new Map();
    const entry = regions.get(row.region) ?? { tokens: new Set<string>(), views: 0 };
    entry.tokens.add(row.token);
    entry.views += Number(row.views);
    regions.set(row.region, entry);
    countries.set(row.country, regions);
  }
  const result: Array<{ country: string; region: string; views: number }> = [];
  for (const [country, regions] of countries) {
    const released: Array<[string, { tokens: Set<string>; views: number }]> = [];
    const other = { tokens: new Set<string>(), views: 0 };
    const fold = (entry: { tokens: Set<string>; views: number }) => {
      for (const token of entry.tokens) other.tokens.add(token);
      other.views += entry.views;
    };
    for (const [region, entry] of regions) {
      if (region !== 'Unknown' && entry.tokens.size >= minimum) released.push([region, entry]);
      else fold(entry);
    }
    // A small "Other" could be subtracted from the country total, so it takes in the smallest
    // released subdivision until it is large enough or nothing else is left.
    released.sort((a, b) => b[1].tokens.size - a[1].tokens.size || a[0].localeCompare(b[0]));
    while (other.views > 0 && other.tokens.size < minimum && released.length)
      fold(released.pop()![1]);
    for (const [region, entry] of released) result.push({ country, region, views: entry.views });
    if (other.views > 0) result.push({ country, region: OTHER_REGION, views: other.views });
  }
  return result;
}

/** Turns every finished day into counts, one website and day per transaction. */
export async function rollUpRegionDays(
  db: D1Database,
  todayUtc: string,
  runBatch: (statements: Statement[]) => Promise<unknown>
): Promise<void> {
  const { results: pending } = await db
    .prepare('SELECT DISTINCT source_id, day_utc FROM region_progress WHERE day_utc < ?')
    .bind(todayUtc)
    .all<{ source_id: string; day_utc: string }>();
  for (const { source_id: sourceId, day_utc: day } of pending) {
    const { results } = await db
      .prepare(
        'SELECT project_id, country, region, token, views FROM region_progress WHERE source_id = ? AND day_utc = ?'
      )
      .bind(sourceId, day)
      .all<ProgressRow & { project_id: string }>();
    const projectId = results[0]?.project_id;
    if (!projectId) continue;
    await runBatch([
      ...suppress(results).map((row) =>
        db
          .prepare(
            `INSERT INTO region_daily (project_id, source_id, day_utc, country, region, views) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(source_id, day_utc, country, region) DO UPDATE SET views = views + excluded.views`
          )
          .bind(projectId, sourceId, day, row.country, row.region, row.views)
      ),
      db
        .prepare('DELETE FROM region_progress WHERE source_id = ? AND day_utc = ?')
        .bind(sourceId, day)
    ]);
  }
}

export async function deleteExpiredRegionData(
  db: D1Database,
  todayUtc: string,
  expireBeforeDay: string
): Promise<void> {
  const oldest = new Date(Date.parse(`${todayUtc}T00:00:00Z`) - MAX_PROGRESS_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await db.prepare('DELETE FROM region_progress WHERE day_utc < ?').bind(oldest).run();
  await db.prepare('DELETE FROM region_daily WHERE day_utc < ?').bind(expireBeforeDay).run();
}

/** Every UTC day the range touches; only days already processed have rows. */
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
  const countries = new Map<string, RegionCountry>();
  for (const row of results) {
    const entry = countries.get(row.country) ?? { country: row.country, views: 0, regions: [] };
    entry.views += Number(row.views);
    entry.regions.push({ region: row.region, views: Number(row.views) });
    countries.set(row.country, entry);
  }
  return {
    ...input,
    minimumVisitors: MIN_REGION_VISITORS,
    countries: Array.from(countries.values()).sort(
      (a, b) => b.views - a.views || a.country.localeCompare(b.country)
    )
  };
}
