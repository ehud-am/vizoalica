import type {
  ActionsReport,
  AnalyticsOverview,
  AnalyticsSummary,
  CampaignsReport,
  CustomEventsReport,
  FunnelsReport,
  RegionsReport,
  GoalsReport,
  RageClicksReport
} from '../contracts.js';
import { isAnalyticsWindow, isSafeId } from '../contracts.js';
import { WorkerClient } from '../remote-client/worker-client.js';
import { databaseUpdateNeeded } from './websites.js';
import {
  AnalyticsRangeError,
  parseAnalyticsRange
} from '../../../ingest-api/src/analytics/range.js';
export async function analytics(
  client: WorkerClient,
  projectId: string,
  websiteId: string,
  window: string | null
): Promise<AnalyticsSummary> {
  if (!isAnalyticsWindow(window)) throw new Error('invalid_window');
  if (!isSafeId(projectId) || !isSafeId(websiteId)) throw new Error('invalid_request');
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(websiteId)}/analytics?window=${window}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) throw new Error('invalid_request');
  if (!response.ok) throw new Error('unavailable');
  const result = (await response.json()) as AnalyticsSummary;
  return {
    projectId,
    websiteId,
    window,
    startUtc: result.startUtc,
    endUtc: result.endUtc,
    availability: result.availability,
    ...(result.pageViews !== undefined ? { pageViews: result.pageViews } : {}),
    ...(result.uniqueUsers !== undefined ? { uniqueUsers: result.uniqueUsers } : {}),
    ...(result.lastCompletedAggregateAt !== undefined
      ? { lastCompletedAggregateAt: result.lastCompletedAggregateAt }
      : {})
  };
}

export async function analyticsOverview(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string
): Promise<AnalyticsOverview> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { field?: unknown; message?: unknown } | undefined;
    throw new AnalyticsRangeError(
      body?.field === 'start' ? 'start' : 'end',
      typeof body?.message === 'string' ? body.message : 'Invalid time range.'
    );
  }
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as AnalyticsOverview;
}

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface ActionsFilterInput {
  page?: string;
  action?: string;
}

export async function analyticsActions(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: ActionsFilterInput = {}
): Promise<ActionsReport> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  // The same limits the Worker enforces, so a bad value never travels further than this process.
  for (const [name, limit] of [
    ['page', 1024],
    ['action', 80]
  ] as const) {
    const value = filters[name];
    if (!value) continue;
    if (value.length > limit || CONTROL_CHARACTERS.test(value)) throw new Error('invalid_request');
    query.set(name, value);
  }
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics/actions?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; field?: unknown; message?: unknown } | undefined;
    if (body?.error === 'invalid_range')
      throw new AnalyticsRangeError(
        body.field === 'start' ? 'start' : 'end',
        typeof body.message === 'string' ? body.message : 'Invalid time range.'
      );
    throw new Error('invalid_request');
  }
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as ActionsReport;
}

export interface CustomEventsFilterInput {
  event?: string;
  page?: string;
}

export async function analyticsCustomEvents(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: CustomEventsFilterInput = {}
): Promise<CustomEventsReport> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  // The same limits the Worker enforces, so a bad value never travels further than this process.
  for (const [name, limit] of [
    ['event', 64],
    ['page', 1024]
  ] as const) {
    const value = filters[name];
    if (!value) continue;
    if (value.length > limit || CONTROL_CHARACTERS.test(value)) throw new Error('invalid_request');
    query.set(name, value);
  }
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics/custom-events?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; field?: unknown; message?: unknown } | undefined;
    if (body?.error === 'invalid_range')
      throw new AnalyticsRangeError(
        body.field === 'start' ? 'start' : 'end',
        typeof body.message === 'string' ? body.message : 'Invalid time range.'
      );
    throw new Error('invalid_request');
  }
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as CustomEventsReport;
}

export interface CampaignsFilterInput {
  source?: string;
  medium?: string;
  campaign?: string;
}

export async function analyticsCampaigns(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: CampaignsFilterInput = {}
): Promise<CampaignsReport> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  // The same limits the Worker enforces, so a bad value never travels further than this process.
  for (const [name, limit] of [
    ['source', 64],
    ['medium', 64],
    ['campaign', 64]
  ] as const) {
    const value = filters[name];
    if (value === undefined) continue;
    // An empty filter is a mistake, not "no filter".
    // Limits count characters, as the Worker does, so a label with astral letters can be filtered.
    if (!value || [...value].length > limit || CONTROL_CHARACTERS.test(value))
      throw new Error('invalid_request');
    query.set(name, value);
  }
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics/campaigns?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; field?: unknown; message?: unknown } | undefined;
    if (body?.error === 'invalid_range')
      throw new AnalyticsRangeError(
        body.field === 'start' ? 'start' : 'end',
        typeof body.message === 'string' ? body.message : 'Invalid time range.'
      );
    throw new Error('invalid_request');
  }
  if (response.status === 503 && (await databaseUpdateNeeded(response)))
    throw new Error('database_update_needed');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as CampaignsReport;
}

export async function analyticsRageClicks(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: ActionsFilterInput = {}
): Promise<RageClicksReport> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  // The same limits the Worker enforces, so a bad value never travels further than this process.
  for (const [name, limit] of [
    ['page', 1024],
    ['action', 80]
  ] as const) {
    const value = filters[name];
    if (value === undefined) continue;
    // An empty filter is a mistake, not "no filter".
    if (!value || value.length > limit || CONTROL_CHARACTERS.test(value))
      throw new Error('invalid_request');
    query.set(name, value);
  }
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics/rage-clicks?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; field?: unknown; message?: unknown } | undefined;
    if (body?.error === 'invalid_range')
      throw new AnalyticsRangeError(
        body.field === 'start' ? 'start' : 'end',
        typeof body.message === 'string' ? body.message : 'Invalid time range.'
      );
    throw new Error('invalid_request');
  }
  if (response.status === 503 && (await databaseUpdateNeeded(response)))
    throw new Error('database_update_needed');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as RageClicksReport;
}

export async function analyticsGoals(
  client: WorkerClient,
  projectId: string,
  sourceId: string,
  startUtc: string,
  endUtc: string
): Promise<GoalsReport> {
  if (!isSafeId(projectId) || !isSafeId(sourceId)) throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/goals/report?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) throw new Error('invalid_request');
  if (response.status === 503 && (await databaseUpdateNeeded(response)))
    throw new Error('database_update_needed');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as GoalsReport;
}

export async function analyticsFunnels(
  client: WorkerClient,
  projectId: string,
  sourceId: string,
  startUtc: string,
  endUtc: string
): Promise<FunnelsReport> {
  if (!isSafeId(projectId) || !isSafeId(sourceId)) throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/funnels/report?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) throw new Error('invalid_request');
  if (response.status === 503 && (await databaseUpdateNeeded(response)))
    throw new Error('database_update_needed');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as FunnelsReport;
}

export async function analyticsRegions(
  client: WorkerClient,
  projectId: string,
  sourceId: string,
  startUtc: string,
  endUtc: string
): Promise<RegionsReport> {
  if (!isSafeId(projectId) || !isSafeId(sourceId)) throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/regions/report?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) throw new Error('invalid_request');
  if (response.status === 503 && (await databaseUpdateNeeded(response)))
    throw new Error('database_update_needed');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as RegionsReport;
}

export interface RawEventsFilterInput {
  type?: string;
  page?: string;
  name?: string;
  referrer?: string;
  source?: string;
  medium?: string;
  campaign?: string;
  rage?: string;
  country?: string;
  region?: string;
  browser?: string;
  os?: string;
  device?: string;
  traffic?: string;
  userAgent?: string;
  id?: string;
}

export interface RawEventsResult {
  events: Array<Record<string, unknown>>;
  hasMore: boolean;
  partial: boolean;
}

/** The events behind a report row, read from the Worker's raw batches; see the Worker route. */
export async function analyticsRawEvents(
  client: WorkerClient,
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: RawEventsFilterInput = {}
): Promise<RawEventsResult> {
  if (!isSafeId(projectId) || (sourceId !== undefined && !isSafeId(sourceId)))
    throw new Error('invalid_request');
  const range = parseAnalyticsRange(startUtc, endUtc);
  const query = new URLSearchParams({ start: range.startUtc, end: range.endUtc });
  if (sourceId) query.set('source_id', sourceId);
  for (const name of [
    'type',
    'page',
    'name',
    'referrer',
    'source',
    'medium',
    'campaign',
    'rage',
    'country',
    'region',
    'browser',
    'os',
    'device',
    'traffic',
    'userAgent',
    'id'
  ] as const) {
    const value = filters[name];
    if (!value) continue;
    if (value.length > 1024 || CONTROL_CHARACTERS.test(value)) throw new Error('invalid_request');
    query.set(name, value);
  }
  const response = await client.request(
    `/v1/admin/projects/${encodeURIComponent(projectId)}/analytics/raw-events?${query.toString()}`
  );
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  if (response.status === 404) throw new Error('not_found');
  if (response.status === 400) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; field?: unknown; message?: unknown } | undefined;
    if (body?.error === 'invalid_range')
      throw new AnalyticsRangeError(
        body.field === 'start' ? 'start' : 'end',
        typeof body.message === 'string' ? body.message : 'Invalid time range.'
      );
    throw new Error('invalid_request');
  }
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as RawEventsResult;
}
