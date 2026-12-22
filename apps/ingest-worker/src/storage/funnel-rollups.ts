import type {
  AnalyticsOverview,
  FunnelChannel,
  FunnelResult,
  FunnelsReport
} from '../../../ingest-api/src/domain/types.js';
import type { D1Database } from '../env.js';

type Statement = ReturnType<D1Database['prepare']>;

/**
 * Ordered, same-day funnels. A visitor is linked across steps by a token for one UTC day: a keyed
 * digest of the Worker's daily visitor identifier, whose salt is deleted after the day. While the day
 * runs, `funnel_progress` holds how far each token has got; the scheduled job turns finished days
 * into counts (`funnel_daily`) and deletes the tokens. Nothing returns a token, and a visit on two
 * days counts as two visitors.
 */

export type StepKind = 'page' | 'click' | 'event';
export type FunnelDefinition = {
  id: string;
  name: string;
  priority: 1 | 2 | 3;
  /** A short hash of the steps, so a changed funnel starts a new count instead of mixing with the old. */
  shape: string;
  steps: Array<{ label: string; kind: StepKind; target: string }>;
};
export type FunnelDefinitions = {
  ownHost: string;
  funnels: FunnelDefinition[];
  /** Funnels in the spec that are switched off (`track: false`). */
  off: number;
};

/** What one stored event offers to a funnel. */
export type FunnelHit = {
  projectId: string;
  sourceId: string;
  /** The UTC day of the event, `YYYY-MM-DD`. */
  day: string;
  token: string;
  kind: StepKind;
  target: string;
  /** Only for page views: where the visitor came from. */
  referrerOrigin?: string;
  campaignSource?: string;
};

const MAX_CHANNELS = 8;
/** Entry channels with fewer visitors than this are merged into "Other" in a report. */
export const MIN_CHANNEL_VISITORS = 3;
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; value: FunnelDefinitions }>();

/** For tests: forget cached definitions. */
export function resetFunnelCache(): void {
  cache.clear();
}

async function shapeOf(steps: FunnelDefinition['steps']): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(steps.map((s) => [s.kind, s.target])));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest.slice(0, 6), (v) => v.toString(16).padStart(2, '0')).join('');
}

/** Funnels of a stored spec's JSON; an unreadable or funnel-less spec gives none. */
export async function parseFunnels(specJson: string): Promise<FunnelDefinitions> {
  const empty: FunnelDefinitions = { ownHost: '', funnels: [], off: 0 };
  let spec: {
    site?: { url?: unknown };
    funnels?: Array<{
      id?: unknown;
      name?: unknown;
      priority?: unknown;
      track?: unknown;
      steps?: unknown;
    }>;
  };
  try {
    spec = JSON.parse(specJson) as typeof spec;
  } catch {
    return empty;
  }
  let ownHost = '';
  try {
    ownHost = hostOf(new URL(String(spec.site?.url ?? '')).hostname);
  } catch {
    ownHost = '';
  }
  const funnels: FunnelDefinition[] = [];
  let off = 0;
  for (const raw of Array.isArray(spec.funnels) ? spec.funnels : []) {
    if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !Array.isArray(raw.steps))
      continue;
    const steps = (raw.steps as Array<Record<string, unknown>>).flatMap((step) =>
      (step.kind === 'page' || step.kind === 'click' || step.kind === 'event') &&
      typeof step.target === 'string' &&
      step.target &&
      typeof step.label === 'string'
        ? [{ label: step.label, kind: step.kind as StepKind, target: step.target }]
        : []
    );
    if (raw.track === false) {
      off += 1;
      continue;
    }
    if (steps.length < 2 || steps.length !== raw.steps.length) continue;
    const priority = raw.priority === 1 || raw.priority === 3 ? raw.priority : 2;
    funnels.push({ id: raw.id, name: raw.name, priority, shape: await shapeOf(steps), steps });
  }
  funnels.sort((a, b) => a.priority - b.priority);
  return { ownHost, funnels, off };
}

/** The deployed spec's funnels for one website, cached for a minute. Empty on any failure. */
export async function loadFunnels(
  db: D1Database,
  projectId: string,
  sourceId: string,
  now = Date.now()
): Promise<FunnelDefinitions> {
  const cached = cache.get(sourceId);
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  let value: FunnelDefinitions = { ownHost: '', funnels: [], off: 0 };
  try {
    const row = await db
      .prepare('SELECT spec_json FROM site_specs WHERE project_id = ? AND source_id = ?')
      .bind(projectId, sourceId)
      .first<{ spec_json: string }>();
    if (row) value = await parseFunnels(row.spec_json);
  } catch {
    // A database older than schema 14 has no specs, so no funnels.
  }
  cache.set(sourceId, { at: now, value });
  return value;
}

function hostOf(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

/** Where a visitor came from, in few buckets: a campaign source, the site itself, a host, or direct. */
export function channelOf(hit: FunnelHit, ownHost: string): string {
  if (hit.kind !== 'page') return 'Unknown';
  if (hit.campaignSource) return `Campaign: ${hit.campaignSource}`.slice(0, 60);
  if (!hit.referrerOrigin) return 'Direct';
  try {
    const host = hostOf(new URL(hit.referrerOrigin).hostname);
    if (!host) return 'Direct';
    return ownHost && host === ownHost ? 'Within the site' : host.slice(0, 60);
  } catch {
    return 'Direct';
  }
}

/**
 * Statements that move tokens forward, in event order. A token enters at step 1 and moves from step
 * n-1 to n only, so out-of-order events and repeats change nothing.
 */
export function funnelProgressStatements(
  db: D1Database,
  definitions: FunnelDefinitions,
  hits: FunnelHit[]
): Statement[] {
  const statements: Statement[] = [];
  for (const hit of hits)
    for (const funnel of definitions.funnels)
      funnel.steps.forEach((step, index) => {
        if (step.kind !== hit.kind || step.target !== hit.target) return;
        const number = index + 1;
        if (number === 1)
          statements.push(
            db
              .prepare(
                'INSERT OR IGNORE INTO funnel_progress (project_id, source_id, funnel_id, shape, day_utc, token, step, channel) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
              )
              .bind(
                hit.projectId,
                hit.sourceId,
                funnel.id,
                funnel.shape,
                hit.day,
                hit.token,
                channelOf(hit, definitions.ownHost)
              )
          );
        else
          statements.push(
            db
              .prepare(
                'UPDATE funnel_progress SET step = ? WHERE source_id = ? AND funnel_id = ? AND shape = ? AND day_utc = ? AND token = ? AND step = ?'
              )
              .bind(number, hit.sourceId, funnel.id, funnel.shape, hit.day, hit.token, number - 1)
          );
      });
  return statements;
}

/**
 * Turns finished days' tokens into counts, then deletes them, one day at a time so no statement grows
 * with the backlog (a run handles at most 40 days; the next run continues). Run by the scheduled job.
 * Safe to run twice: a day's counts are added and its rows deleted in the same batch.
 */
export async function rollUpFinishedDays(db: D1Database, todayUtc: string): Promise<void> {
  const days = (
    await db
      .prepare(
        'SELECT DISTINCT day_utc AS day FROM funnel_progress WHERE day_utc < ? ORDER BY day_utc LIMIT 40'
      )
      .bind(todayUtc)
      .all<{ day: string }>()
  ).results;
  for (const { day } of days) {
    const statements = [
      db
        .prepare(
          `INSERT INTO funnel_daily (project_id, source_id, funnel_id, shape, day_utc, channel, step, visitors)
           SELECT project_id, source_id, funnel_id, shape, day_utc, channel, step, COUNT(*) FROM funnel_progress
           WHERE day_utc = ? GROUP BY project_id, source_id, funnel_id, shape, day_utc, channel, step
           ON CONFLICT(source_id, funnel_id, shape, day_utc, channel, step) DO UPDATE SET visitors = visitors + excluded.visitors`
        )
        .bind(day),
      db.prepare('DELETE FROM funnel_progress WHERE day_utc = ?').bind(day)
    ];
    if (db.batch) await db.batch(statements);
    else for (const statement of statements) await statement.run();
  }
}

/** Drops counts older than the retention boundary (a UTC day). */
export async function deleteExpiredFunnelCounts(db: D1Database, beforeDay: string): Promise<void> {
  await db.prepare('DELETE FROM funnel_daily WHERE day_utc < ?').bind(beforeDay).run();
}

export type FunnelsReportRequest = {
  projectId: string;
  sourceId: string;
  startUtc: string;
  endUtc: string;
  definitions: FunnelDefinitions;
  scope: AnalyticsOverview['scope'];
};

type CountRow = {
  funnel_id: string;
  shape: string;
  channel: string;
  step: number;
  visitors: number;
};

/**
 * Counts per funnel from finished days (`funnel_daily`) plus today's open tokens, for the days the
 * range touches. Each row says how many visitors got as far as `step`, so a step's total is the sum
 * of that step and every later one.
 */
export function funnelsReportQueries(db: D1Database, request: FunnelsReportRequest) {
  const { projectId, sourceId, startUtc, endUtc, definitions } = request;
  const firstDay = startUtc.slice(0, 10);
  const lastDay = new Date(new Date(endUtc).getTime() - 1).toISOString().slice(0, 10);
  const head = 'project_id = ? AND source_id = ? AND day_utc >= ? AND day_utc <= ?';
  const values = [projectId, sourceId, firstDay, lastDay];
  const statements: Statement[] = [
    db
      .prepare(
        `SELECT funnel_id, shape, channel, step, SUM(visitors) AS visitors FROM funnel_daily WHERE ${head} GROUP BY funnel_id, shape, channel, step`
      )
      .bind(...values),
    db
      .prepare(
        `SELECT funnel_id, shape, channel, step, COUNT(*) AS visitors FROM funnel_progress WHERE ${head} GROUP BY funnel_id, shape, channel, step`
      )
      .bind(...values),
    db
      .prepare(
        'SELECT MAX(last_completed_at) AS lastCompletedAt FROM dashboard_aggregate_watermarks WHERE project_id = ? AND source_id = ?'
      )
      .bind(projectId, sourceId)
  ];

  const shape = (results: unknown[][]): FunnelsReport => {
    const rows = [...((results[0] ?? []) as CountRow[]), ...((results[1] ?? []) as CountRow[])];
    const watermark = ((results[2] ?? [])[0] ?? {}) as { lastCompletedAt?: string | null };
    const funnels: FunnelResult[] = definitions.funnels.map((funnel) => {
      const count = funnel.steps.length;
      // visitors whose furthest step was exactly s, per channel
      const byChannel = new Map<string, number[]>();
      for (const row of rows) {
        if (row.funnel_id !== funnel.id || row.shape !== funnel.shape) continue;
        const stops = byChannel.get(row.channel) ?? new Array<number>(count).fill(0);
        const at = Math.min(Math.max(Number(row.step), 1), count) - 1;
        stops[at] = (stops[at] ?? 0) + Number(row.visitors);
        byChannel.set(row.channel, stops);
      }
      const reachedOf = (stops: number[]) => {
        const reached = new Array<number>(count).fill(0);
        let running = 0;
        for (let i = count - 1; i >= 0; i -= 1) {
          running += stops[i] ?? 0;
          reached[i] = running;
        }
        return reached;
      };
      const ranked = [...byChannel.entries()]
        .map(([channel, stops]) => ({ channel, stops, reached: reachedOf(stops) }))
        .sort((a, b) => b.reached[0]! - a.reached[0]! || a.channel.localeCompare(b.channel));
      // Small channels, and all but the largest few, merge into "Other" so no rare source stands out.
      const keep = ranked.filter(
        (c, index) => c.reached[0]! >= MIN_CHANNEL_VISITORS && index < MAX_CHANNELS
      );
      const channels: FunnelChannel[] = keep.map(({ channel, reached }) => ({ channel, reached }));
      const rest = ranked.filter((c) => !keep.includes(c));
      if (rest.length) {
        const stops = new Array<number>(count).fill(0);
        for (const c of rest) c.stops.forEach((n, i) => (stops[i] = (stops[i] ?? 0) + n));
        channels.push({ channel: 'Other', reached: reachedOf(stops) });
      }
      const total = new Array<number>(count).fill(0);
      for (const c of channels) c.reached.forEach((n, i) => (total[i] = (total[i] ?? 0) + n));
      const entered = total[0] ?? 0;
      const completed = total[count - 1] ?? 0;
      return {
        id: funnel.id,
        name: funnel.name,
        priority: funnel.priority,
        steps: funnel.steps.map((step, i) => ({ ...step, reached: total[i] ?? 0 })),
        entered,
        completed,
        rate: entered > 0 ? Math.round((completed / entered) * 10_000) / 10_000 : null,
        channels
      };
    });
    return {
      scope: request.scope,
      range: {
        startUtc,
        endUtc,
        interval:
          new Date(endUtc).getTime() - new Date(startUtc).getTime() <= 86_400_000 ? 'hour' : 'day',
        timezone: 'UTC'
      },
      hasFunnels: definitions.funnels.length > 0,
      switchedOff: definitions.off,
      funnels,
      availability: {
        state: 'complete',
        ...(watermark.lastCompletedAt ? { lastCompletedAt: watermark.lastCompletedAt } : {}),
        taxonomyVersions: [1]
      }
    };
  };
  return { statements, shape };
}
