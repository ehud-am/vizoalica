import type { R2Bucket } from '../env.js';
import { eventObjectPrefix } from './r2-event-batches.js';

/** What a drill-down from a report row asks for. Every field narrows; none is required. */
export interface RawEventFilter {
  type?: 'page_view' | 'custom_event' | 'action';
  /** Page key path, for page views, actions and custom events. */
  page?: string;
  /** Custom event name or action name. */
  name?: string;
  /** Referrer origin of a page view. */
  referrer?: string;
  source?: string;
  medium?: string;
  campaign?: string;
  /** Only the extra event sent when a burst of rapid clicks hits one control. */
  rage?: boolean;
  /** What the Worker derived from the request; only set on events stored from this version on. */
  country?: string;
  region?: string;
  browser?: string;
  os?: string;
  device?: string;
  traffic?: string;
  /** Browser with its major version, as the Technology report names it. */
  userAgent?: string;
  /** One event, for the detail view. */
  id?: string;
}

export interface RawEventRecord {
  projectId: string;
  sourceId: string;
  trustLevel: string;
  consentState: string;
  receivedAt: string;
  event: Record<string, unknown> & { id: string; type: string; time: string };
  /** Absent on events stored before this was collected. */
  context?: Record<string, string>;
}

export interface RawEventsResult {
  events: RawEventRecord[];
  /** More events matched than were returned. */
  hasMore: boolean;
  /** The read stopped at its operation budget, so older events may be missing. */
  partial: boolean;
}

/** Each R2 list or get is one subrequest; keeps one request under Worker limits. */
const OPERATION_BUDGET = 40;
const LIST_PAGE = 1000;
const TYPE_PREFIX = 'com.vizoalica.';

type Reader = Pick<R2Bucket, 'list'> & {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
};

type Loose = Record<string, any>;

export function matchesRawEvent(record: RawEventRecord, filter: RawEventFilter): boolean {
  const event = record.event;
  if (filter.id !== undefined && event.id !== filter.id) return false;
  if (filter.type !== undefined && event.type !== `${TYPE_PREFIX}${filter.type}.v1`) return false;
  const data = (event['data'] ?? {}) as Loose;
  if (filter.page !== undefined && data['page']?.url_path !== filter.page) return false;
  if (filter.name !== undefined) {
    const name = event.type.includes('custom_event') ? data['name'] : data['action']?.name;
    if (name !== filter.name) return false;
  }
  // Reports label a page view with no referrer "Unknown".
  if (filter.referrer !== undefined && (data['referrer']?.origin ?? 'Unknown') !== filter.referrer)
    return false;
  for (const key of ['source', 'medium', 'campaign'] as const) {
    if (filter[key] !== undefined && data['campaign']?.[key] !== filter[key]) return false;
  }
  if (filter.rage && data['action']?.rage !== true) return false;
  const context = record.context ?? {};
  for (const [key, field] of [
    ['country', 'country'],
    ['region', 'region'],
    ['browser', 'browser'],
    ['os', 'os'],
    ['device', 'device'],
    ['traffic', 'traffic'],
    ['userAgent', 'userAgentFamily']
  ] as const) {
    if (filter[key] !== undefined && context[field] !== filter[key]) return false;
  }
  return true;
}

/**
 * Reads accepted events back from the raw batches in R2, newest first. Batches are keyed
 * `events/<project>/<website>/<day>/<id>.json`, so only the days of the range are opened. Raw
 * events exist only until the bucket's lifecycle rule removes them, so older ranges come back empty.
 */
export async function readRawEvents(
  bucket: Reader,
  options: {
    projectId: string;
    sourceId?: string;
    startUtc: string;
    endUtc: string;
    filter: RawEventFilter;
    limit: number;
  }
): Promise<RawEventsResult> {
  const { projectId, sourceId, startUtc, endUtc, filter, limit } = options;
  const firstDay = startUtc.slice(0, 10);
  const lastDay = endUtc.slice(0, 10);
  const prefix = eventObjectPrefix(projectId, sourceId);
  let budget = OPERATION_BUDGET;
  let partial = false;

  const keys: Array<{ key: string; day: string }> = [];
  let cursor: string | undefined;
  for (;;) {
    if (budget < 2) {
      partial = true;
      break;
    }
    budget -= 1;
    const page = await bucket.list({ prefix, limit: LIST_PAGE, ...(cursor ? { cursor } : {}) });
    for (const object of page.objects) {
      const parts = object.key.slice(prefix.length).split('/');
      // With a website the day is the first segment; across a project it is the second.
      const day = sourceId === undefined ? parts[1] : parts[0];
      if (day && day >= firstDay && day <= lastDay) keys.push({ key: object.key, day });
    }
    if (!page.truncated || !page.cursor) break;
    cursor = page.cursor;
  }
  // Newest day first, so the most recent events are read before the budget runs out.
  keys.sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1));

  const matches: RawEventRecord[] = [];
  const from = Date.parse(startUtc);
  const to = Date.parse(endUtc);
  for (const { key } of keys) {
    if (budget < 1) {
      partial = true;
      break;
    }
    budget -= 1;
    const object = await bucket.get(key);
    if (!object) continue;
    let batch: unknown;
    try {
      batch = JSON.parse(await object.text());
    } catch {
      continue;
    }
    if (!Array.isArray(batch)) continue;
    for (const item of batch as Loose[]) {
      const receivedAt = typeof item['receivedAt'] === 'string' ? item['receivedAt'] : '';
      const at = Date.parse(receivedAt);
      if (!item['event'] || typeof item['event'].id !== 'string' || Number.isNaN(at)) continue;
      if (at < from || at >= to) continue;
      const record: RawEventRecord = {
        projectId: String(item['projectId'] ?? ''),
        sourceId: String(item['sourceId'] ?? ''),
        trustLevel: String(item['trustLevel'] ?? ''),
        consentState: String(item['consentState'] ?? ''),
        receivedAt,
        event: item['event'],
        ...(item['context'] && typeof item['context'] === 'object'
          ? { context: item['context'] }
          : {})
      };
      if (matchesRawEvent(record, filter)) matches.push(record);
    }
  }
  matches.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : a.receivedAt > b.receivedAt ? -1 : 0));
  return {
    events: matches.slice(0, limit),
    hasMore: matches.length > limit,
    partial
  };
}
