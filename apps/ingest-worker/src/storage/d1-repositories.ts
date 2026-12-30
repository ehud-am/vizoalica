import type {
  AccessKeyRecord,
  AccessKeyRole,
  AccessKeyScope,
  AccessKeySummary,
  AdminAuditEntry,
  IngestionDecision,
  Project,
  QuotaPolicy,
  Source,
  AnalyticsSummary,
  AnalyticsOverview,
  AnalyticsDimensionKind,
  RequestAnalyticsContext,
  RankedResult,
  DistributionResult,
  ActionsFilters,
  ActionsReport,
  CampaignsFilters,
  CampaignsReport,
  RageClicksReport,
  ExcludedHitsReport,
  Goal,
  PageLabel,
  StoredSiteSpec,
  SetupInventory,
  FunnelsReport,
  RegionsReport,
  GoalsReport,
  GroupingRule,
  CustomEventsFilters,
  CustomEventsReport
} from '../../../ingest-api/src/domain/types.js';
import type {
  IngestionDecisionRepository,
  AdminRepository,
  ProjectRepository
} from '../../../ingest-api/src/storage/repositories.js';
import type { D1Database } from '../env.js';
import {
  deleteExpiredFunnelCounts,
  funnelProgressStatements,
  funnelsReportQueries,
  loadFunnels,
  rollUpFinishedDays,
  type FunnelHit
} from './funnel-rollups.js';
import {
  deleteExpiredRegionData,
  readRegionsReport,
  regionStatements,
  rollUpRegionDays,
  type RegionHit
} from './region-rollups.js';
import { isMissingSchema } from './missing-schema.js';
import {
  ACTION_EVENT_TYPE,
  actionStatements,
  actionsReportQueries,
  expandActionEvent,
  type ActionItem
} from './action-rollups.js';
import {
  campaignOf,
  campaignStatements,
  campaignsReportQueries,
  type CampaignItem
} from './campaign-rollups.js';
import { rageReportQueries, rageStatements } from './rage-rollups.js';
import { goalsReportQueries } from './goal-reports.js';

/** The most page keys, and the most actions or events, an inventory lists. */
const INVENTORY_PAGES = 300;
const INVENTORY_OTHERS = 100;
import {
  CUSTOM_EVENT_TYPE,
  customEventStatements,
  customEventsReportQueries,
  expandCustomEvent,
  type CustomEventItem
} from './custom-event-rollups.js';
import type { StoredEvent } from '../../../ingest-api/src/domain/types.js';
import type { QuotaReservation } from '../../../ingest-api/src/storage/repositories.js';

type ProjectRow = {
  id: string;
  name: string;
  mode: Project['mode'];
  default_retention_days: number;
  quota_policy_id: string;
  status: Project['status'];
};
type SourceRow = {
  id: string;
  project_id: string;
  name: string;
  public_source_key: string;
  allowed_origins_json: string;
  status: Source['status'];
  quota_policy_id?: string | null;
  /** Absent on a database older than schema 3, where every website needs a token. */
  token_required?: number | null;
  /** Absent on a database older than schema 6, where nothing is excluded. */
  excluded_addresses_json?: string | null;
  /** Absent on a database older than schema 8, where the pixel is off. */
  pixel_enabled?: number | null;
  /** Absent on a database older than schema 9, where nothing is grouped. */
  grouping_rules_json?: string | null;
  /** Absent on a database older than schema 16, where no state or province is counted. */
  regions_enabled?: number | null;
  created_at?: string;
  updated_at?: string;
};

/** A stored list that is not a list of strings (a hand-edited database) excludes nothing. */
function excludedAddressesFrom(json: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(json || '[]');
    return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

/** A stored list that is not a list of rules (a hand-edited database) groups nothing. */
function groupingRulesFrom(json: string | null | undefined): GroupingRule[] {
  try {
    const value: unknown = JSON.parse(json || '[]');
    return Array.isArray(value)
      ? value.filter(
          (rule): rule is GroupingRule =>
            typeof rule?.pattern === 'string' && typeof rule?.key === 'string'
        )
      : [];
  } catch {
    return [];
  }
}

function sourceFromRow(row: SourceRow): Source {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    publicSourceKey: row.public_source_key,
    allowedOrigins: JSON.parse(row.allowed_origins_json) as string[],
    status: row.status,
    ...(row.quota_policy_id ? { quotaPolicyId: row.quota_policy_id } : {}),
    tokenRequired: row.token_required !== 0,
    excludedAddresses: excludedAddressesFrom(row.excluded_addresses_json),
    pixelEnabled: row.pixel_enabled === 1,
    groupingRules: groupingRulesFrom(row.grouping_rules_json),
    regionsEnabled: row.regions_enabled === 1,
    ...(row.created_at ? { createdAt: row.created_at } : {}),
    ...(row.updated_at ? { updatedAt: row.updated_at } : {})
  };
}
type QuotaRow = {
  id: string;
  max_request_bytes: number;
  max_events_per_batch: number;
  max_events_per_token: number;
  max_events_per_second: number;
  max_events_per_day: number;
  max_property_count: number;
  max_property_value_length: number;
  retention_days: number;
};

let lastFunnelWarning = 0;

/** Queues an event for funnel counting unless the visitor denied analytics consent. */
function pushHit(
  hits: FunnelHit[],
  stored: StoredEvent,
  hit: Omit<FunnelHit, 'projectId' | 'sourceId' | 'day' | 'token'>
): void {
  if (stored.consentState === 'analytics-denied') return;
  hits.push({ ...funnelBase(stored), ...hit });
}

function funnelBase(stored: StoredEvent) {
  return {
    projectId: stored.projectId,
    sourceId: stored.sourceId,
    day: stored.receivedAt.toISOString().slice(0, 10),
    token: ''
  };
}

async function hmacDigest(digestKey: string, ...parts: string[]): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(digestKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(parts.join('\0')));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join(
    ''
  );
}

// Rows returned per overview ranking; see `ranked` in the analytics overview query.
const COUNTRY_RANKING_LIMIT = 300;
const RANKING_LIMIT = 100;
const RETENTION_BATCH_ROWS = 1000;
const RETENTION_MAX_PASSES = 200;

// Physical purge of soft-deleted websites and projects. A website is purgeable when it is deleted
// itself or belongs to a deleted project; a project only when it is deleted.
const DELETED_PROJECTS = "SELECT id FROM projects WHERE status = 'deleted'";
const DELETED_SOURCES = `SELECT id FROM sources WHERE status = 'deleted' OR project_id IN (${DELETED_PROJECTS})`;
const PURGE_SOURCE_TABLES = [
  'dashboard_rollups',
  'dashboard_daily_users',
  'dashboard_hourly_page_views',
  'dashboard_hourly_visitors',
  'dashboard_minute_totals',
  'dashboard_minute_dimensions',
  'dashboard_minute_visitors',
  'dashboard_minute_actions',
  'dashboard_minute_action_visitors',
  'dashboard_minute_custom_events',
  'dashboard_minute_custom_event_visitors',
  'dashboard_minute_custom_event_properties',
  'dashboard_minute_campaigns',
  'dashboard_minute_campaign_visitors',
  'dashboard_minute_rage_clicks',
  'dashboard_excluded_hits',
  'dashboard_aggregate_watermarks',
  'goals',
  'pixel_paths',
  'page_labels',
  'site_specs',
  'funnel_progress',
  'funnel_daily',
  'region_progress',
  'region_daily',
  'quota_windows',
  'ingestion_decisions',
  'administrative_audit'
];
// Rows are matched by website, or by project for rows recorded without one (project audit entries).
const PURGE_SOURCE_WHERE = `source_id IN (${DELETED_SOURCES}) OR project_id IN (${DELETED_PROJECTS})`;
// A deleted project and each deleted website own a quota policy. Drop those, but never one that a
// live project or website still references; done before the website and project rows go.
const PURGE_POLICY_WHERE = `(id IN (SELECT quota_policy_id FROM projects WHERE status = 'deleted')
    OR id IN (SELECT quota_policy_id FROM sources WHERE quota_policy_id IS NOT NULL AND id IN (${DELETED_SOURCES})))
  AND id NOT IN (SELECT quota_policy_id FROM projects WHERE status != 'deleted')
  AND id NOT IN (SELECT quota_policy_id FROM sources WHERE quota_policy_id IS NOT NULL AND id NOT IN (${DELETED_SOURCES}))`;
const PURGE_TABLES: Array<{ table: string; where: string }> = [
  ...PURGE_SOURCE_TABLES.map((table) => ({ table, where: PURGE_SOURCE_WHERE })),
  // Not attributable to a website; only a deleted project's digests can be removed.
  { table: 'dashboard_seen_events', where: `project_id IN (${DELETED_PROJECTS})` },
  { table: 'quota_policies', where: PURGE_POLICY_WHERE },
  // A key scoped to a deleted website or project goes with it; a key scoped to everything is untouched.
  {
    table: 'access_keys',
    where: `project_id IN (${DELETED_PROJECTS}) OR source_id IN (${DELETED_SOURCES})`
  },
  { table: 'sources', where: `id IN (${DELETED_SOURCES})` },
  { table: 'projects', where: "status = 'deleted'" }
];

export type PurgeTargets = {
  /** Deleted projects: their whole object prefix goes. */
  projectIds: string[];
  /** Deleted websites of projects that are still live. */
  sources: Array<{ projectId: string; sourceId: string }>;
};
export type PurgeRowResult = { rows: Record<string, number>; complete: boolean };

export class D1Repositories
  implements ProjectRepository, IngestionDecisionRepository, AdminRepository
{
  constructor(
    private readonly db: D1Database,
    private readonly analyticsDigestSecret = 'test-only-analytics-digest-secret'
  ) {}
  async findProject(id: string): Promise<Project | undefined> {
    const row = await this.db
      .prepare('SELECT * FROM projects WHERE id = ?')
      .bind(id)
      .first<ProjectRow>();
    return row
      ? {
          id: row.id,
          name: row.name,
          mode: row.mode,
          defaultRetentionDays: row.default_retention_days,
          quotaPolicyId: row.quota_policy_id,
          status: row.status
        }
      : undefined;
  }
  async findSourceByPublicKey(key: string): Promise<Source | undefined> {
    const row = await this.db
      .prepare('SELECT * FROM sources WHERE public_source_key = ?')
      .bind(key)
      .first<SourceRow>();
    if (!row) return undefined;
    try {
      return sourceFromRow(row);
    } catch {
      return undefined;
    }
  }
  async findQuotaPolicy(id: string): Promise<QuotaPolicy | undefined> {
    const row = await this.db
      .prepare('SELECT * FROM quota_policies WHERE id = ?')
      .bind(id)
      .first<QuotaRow>();
    return row
      ? {
          id: row.id,
          maxRequestBytes: row.max_request_bytes,
          maxEventsPerBatch: row.max_events_per_batch,
          maxEventsPerToken: row.max_events_per_token,
          maxEventsPerSecond: row.max_events_per_second,
          maxEventsPerDay: row.max_events_per_day,
          maxPropertyCount: row.max_property_count,
          maxPropertyValueLength: row.max_property_value_length,
          retentionDays: row.retention_days
        }
      : undefined;
  }
  async saveDecision(decision: IngestionDecision): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO ingestion_decisions (project_id, source_id, decision, accepted_count, rejected_count, reason_codes_json, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        decision.projectId ?? null,
        decision.sourceId ?? null,
        decision.decision,
        decision.acceptedCount,
        decision.rejectedCount,
        JSON.stringify(decision.reasonCodes),
        decision.receivedAt.toISOString()
      )
      .run();
  }
  async reserveQuota(reservation: QuotaReservation): Promise<boolean> {
    const reserve = async (windowKind: 'second' | 'day', windowStart: string, limit: number) => {
      const result = await this.db
        .prepare(
          `INSERT INTO quota_windows (project_id, source_id, window_kind, window_start, accepted_events, accepted_bytes)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(project_id, source_id, window_kind, window_start) DO UPDATE SET
             accepted_events = accepted_events + excluded.accepted_events,
             accepted_bytes = accepted_bytes + excluded.accepted_bytes
           WHERE quota_windows.accepted_events + excluded.accepted_events <= ?`
        )
        .bind(
          reservation.projectId,
          reservation.sourceId,
          windowKind,
          windowStart,
          reservation.eventCount,
          reservation.requestBytes,
          limit
        )
        .run();
      return (result.meta?.changes ?? 1) > 0;
    };
    const second = reservation.now.toISOString().slice(0, 19);
    const day = reservation.now.toISOString().slice(0, 10);
    return (
      (await reserve('second', second, reservation.maxEventsPerSecond)) &&
      (await reserve('day', day, reservation.maxEventsPerDay))
    );
  }
  /** Runs read statements in one round trip when the database supports batching (D1 does). */
  private async readAll(statements: ReturnType<D1Database['prepare']>[]): Promise<unknown[][]> {
    if (this.db.batch)
      return (await this.db.batch(statements)).map((result) => result.results ?? []);
    return Promise.all(statements.map(async (statement) => (await statement.all()).results));
  }
  private async runBatch(
    statements: ReturnType<D1Database['prepare']>[]
  ): Promise<Array<{ meta?: { changes?: number } }>> {
    if (this.db.batch) return this.db.batch(statements);
    const results: Array<{ meta?: { changes?: number } }> = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }

  async recordDashboardRollups(
    events: StoredEvent[],
    context?: RequestAnalyticsContext
  ): Promise<void> {
    const hits: FunnelHit[] = [];
    await this.recordAggregates(events, context, hits);
    await this.recordFunnelHits(hits, context);
  }

  /**
   * Moves daily tokens along the deployed spec's funnels. Own batches, after the aggregates, and
   * best effort: a failure loses only funnel counts, never page views or visitors.
   */
  private async recordFunnelHits(
    hits: FunnelHit[],
    context: RequestAnalyticsContext | undefined
  ): Promise<void> {
    // No token for a bot, and (below) none for a visit whose consent is denied.
    if (!hits.length || !context?.dailyVisitorId || context.traffic === 'bot') return;
    try {
      const first = hits[0]!;
      const definitions = await loadFunnels(this.db, first.projectId, first.sourceId);
      if (!definitions.funnels.length) return;
      const token = (
        await hmacDigest(
          this.analyticsDigestSecret,
          'funnel-v1',
          first.sourceId,
          context.dailyVisitorId
        )
      ).slice(0, 16);
      const statements = funnelProgressStatements(
        this.db,
        definitions,
        hits.map((hit) => ({ ...hit, token }))
      );
      for (let at = 0; at < statements.length; at += 50)
        await this.runBatch(statements.slice(at, at + 50));
    } catch (error) {
      // Best effort: funnel counts must never fail the ingestion whose page views are already
      // recorded (a database without schema 14 or 15, or a transient error, loses only these counts).
      // Logged without any visitor value, at most once a minute per Worker instance.
      const now = Date.now();
      if (now - lastFunnelWarning > 60_000 && !isMissingSchema(error)) {
        lastFunnelWarning = now;
        console.warn('funnel counts not recorded', error instanceof Error ? error.name : 'error');
      }
    }
  }

  private async regionsEnabled(sourceId: string): Promise<boolean> {
    try {
      const row = await this.db
        .prepare('SELECT regions_enabled FROM sources WHERE id = ?')
        .bind(sourceId)
        .first<{ regions_enabled: number }>();
      return row?.regions_enabled === 1;
    } catch (error) {
      if (!isMissingSchema(error)) throw error;
      return false;
    }
  }

  async getRegionsReport(
    projectId: string,
    sourceId: string,
    startUtc: string,
    endUtc: string
  ): Promise<RegionsReport | undefined> {
    const source = await this.getSource(projectId, sourceId);
    if (!source || source.status === 'deleted') return undefined;
    return readRegionsReport(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      enabled: source.regionsEnabled === true
    });
  }

  /** Finished days become suppressed counts; stale tokens and old counts expire. */
  async rollUpRegions(todayUtc: string, expireBeforeDay: string): Promise<void> {
    try {
      try {
        await rollUpRegionDays(this.db, todayUtc, (statements) => this.runBatch(statements));
      } finally {
        await deleteExpiredRegionData(this.db, todayUtc, expireBeforeDay);
      }
    } catch (error) {
      if (!isMissingSchema(error)) throw error;
    }
  }

  private async recordAggregates(
    events: StoredEvent[],
    context: RequestAnalyticsContext | undefined,
    hits: FunnelHit[]
  ): Promise<void> {
    const expanded: Array<{
      event: StoredEvent;
      eventDigest: string;
      minute: string;
      dimensions: Array<[AnalyticsDimensionKind, string]>;
      visitorDigest?: string;
      identityKind?: 'source-local' | 'project-supplied';
    }> = [];
    const actionItems: ActionItem[] = [];
    const rageItems: ActionItem[] = [];
    const customItems: CustomEventItem[] = [];
    const campaignItems: CampaignItem[] = [];
    const regionHits: RegionHit[] = [];
    const regionsOn = new Map<string, boolean>();
    const digest = (...parts: string[]) => hmacDigest(this.analyticsDigestSecret, ...parts);
    for (const stored of events) {
      const day = stored.receivedAt.toISOString().slice(0, 10);
      const eventType = stored.event.type;
      if (eventType === ACTION_EVENT_TYPE) {
        // Actions have their own aggregates; none of the page-view tables below are touched.
        const item = await expandActionEvent(stored, digest, context);
        if (item) (item.rage ? rageItems : actionItems).push(item);
        if (item && !item.rage) pushHit(hits, stored, { kind: 'click', target: item.name });
        continue;
      }
      const data = stored.event.data as { page?: { url_path?: unknown } };
      const pagePath =
        eventType === 'com.vizoalica.page_view.v1' && typeof data.page?.url_path === 'string'
          ? data.page.url_path
          : '';
      await this.db
        .prepare(
          'INSERT INTO dashboard_rollups (project_id, source_id, event_date, event_type, page_path, event_count) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(project_id, source_id, event_date, event_type, page_path) DO UPDATE SET event_count = event_count + 1'
        )
        .bind(stored.projectId, stored.sourceId, day, eventType, pagePath)
        .run();
      if (eventType === CUSTOM_EVENT_TYPE) {
        const item = await expandCustomEvent(stored, digest, context);
        if (item) customItems.push(item);
        if (item) pushHit(hits, stored, { kind: 'event', target: item.name });
      }
      if (eventType === 'com.vizoalica.page_view.v1') {
        if (pagePath) {
          const campaignSource = campaignOf(stored)?.source;
          const origin = (stored.event.data as { referrer?: { origin?: unknown } }).referrer
            ?.origin;
          pushHit(hits, stored, {
            kind: 'page',
            target: pagePath,
            ...(typeof origin === 'string' && origin ? { referrerOrigin: origin } : {}),
            ...(campaignSource ? { campaignSource } : {})
          });
        }
        const hour = stored.receivedAt.toISOString().slice(0, 13) + ':00:00.000Z';
        await this.db
          .prepare(
            'INSERT INTO dashboard_hourly_page_views (project_id, source_id, hour_utc, page_view_count) VALUES (?, ?, ?, 1) ON CONFLICT(project_id, source_id, hour_utc) DO UPDATE SET page_view_count = page_view_count + 1'
          )
          .bind(stored.projectId, stored.sourceId, hour)
          .run();
        // The Worker's daily identifier when there is one; the browser's per-page-load id only for
        // callers without it (tests, a local ingest).
        const browserVisitorId = (stored.event.data as { visitor?: { anonymous_id?: unknown } })
          .visitor?.anonymous_id;
        const visitorId =
          context?.dailyVisitorId ??
          (typeof browserVisitorId === 'string' && browserVisitorId ? browserVisitorId : undefined);
        if (visitorId) {
          await this.db
            .prepare(
              'INSERT OR IGNORE INTO dashboard_hourly_visitors (project_id, source_id, hour_utc, visitor_digest) VALUES (?, ?, ?, ?)'
            )
            .bind(
              stored.projectId,
              stored.sourceId,
              hour,
              await hmacDigest(this.analyticsDigestSecret, 'legacy-v1', visitorId)
            )
            .run();
        }
        if (typeof stored.event.id === 'string' && stored.event.id) {
          const minute = stored.receivedAt.toISOString().slice(0, 16) + ':00.000Z';
          const referrer = (stored.event.data as { referrer?: { origin?: unknown } }).referrer
            ?.origin;
          const safeContext =
            context ??
            ({
              country: 'Unknown',
              browser: 'Unknown',
              os: 'Unknown',
              device: 'unknown',
              traffic: 'unknown',
              userAgentFamily: 'Unknown',
              taxonomyVersion: 1
            } satisfies RequestAnalyticsContext);
          const identity = safeContext.projectVisitorId ?? visitorId;
          const identityKind = safeContext.projectVisitorId ? 'project-supplied' : 'source-local';
          const visitorDigest = identity
            ? await hmacDigest(
                this.analyticsDigestSecret,
                ...[
                  identityKind === 'project-supplied' ? 'project-v1' : 'source-v1',
                  stored.projectId,
                  identityKind === 'source-local' ? stored.sourceId : undefined,
                  identity
                ].filter((part): part is string => part !== undefined)
              )
            : undefined;
          const eventDigest = await hmacDigest(
            this.analyticsDigestSecret,
            'event-v1',
            stored.projectId,
            stored.event.id
          );
          const campaign = campaignOf(stored);
          if (campaign)
            campaignItems.push({
              projectId: stored.projectId,
              sourceId: stored.sourceId,
              minute,
              source: campaign.source ?? '',
              medium: campaign.medium ?? '',
              campaign: campaign.campaign ?? '',
              eventDigest,
              ...(visitorDigest ? { visitorDigest, identityKind } : {})
            });
          if (
            eventType === 'com.vizoalica.page_view.v1' &&
            stored.consentState !== 'analytics-denied' &&
            safeContext.traffic !== 'bot' &&
            safeContext.dailyVisitorId &&
            /^[A-Z]{2}$/.test(safeContext.country)
          ) {
            let on = regionsOn.get(stored.sourceId);
            if (on === undefined) {
              on = await this.regionsEnabled(stored.sourceId);
              regionsOn.set(stored.sourceId, on);
            }
            if (on)
              regionHits.push({
                projectId: stored.projectId,
                sourceId: stored.sourceId,
                day,
                token: (
                  await digest('region-v1', stored.sourceId, safeContext.dailyVisitorId)
                ).slice(0, 16),
                country: safeContext.country,
                region: safeContext.region ?? 'Unknown',
                eventDigest
              });
          }
          expanded.push({
            event: stored,
            eventDigest,
            minute,
            dimensions: [
              ['page_path', pagePath || 'Unknown'],
              ['country', safeContext.country],
              ['user_agent', safeContext.userAgentFamily],
              ['browser', safeContext.browser],
              ['os', safeContext.os],
              ['device', safeContext.device],
              ['traffic', safeContext.traffic],
              ['referrer', typeof referrer === 'string' && referrer ? referrer : 'Unknown']
            ],
            ...(visitorDigest ? { visitorDigest, identityKind } : {})
          });
        }
      }
    }
    if (!expanded.length && !actionItems.length && !rageItems.length && !customItems.length) return;

    const nonce = crypto.randomUUID();
    const seen = [
      ...expanded.map(({ event, eventDigest }) => ({
        projectId: event.projectId,
        eventDigest,
        receivedAt: event.receivedAt
      })),
      ...actionItems,
      ...rageItems,
      ...customItems
    ];
    const statements = seen.map(({ projectId, eventDigest, receivedAt }) =>
      this.db
        .prepare(
          'INSERT OR IGNORE INTO dashboard_seen_events (project_id, event_digest, received_at, request_nonce, digest_version) VALUES (?, ?, ?, ?, 1)'
        )
        .bind(projectId, eventDigest, receivedAt.toISOString(), nonce)
    );
    type Group = { projectId: string; sourceId: string; minute: string; eventDigests: string[] };
    const totals = new Map<string, Group>();
    const dimensions = new Map<
      string,
      Group & { kind: AnalyticsDimensionKind; value: string; taxonomyVersion: number }
    >();
    const visitors = new Map<
      string,
      Group & { visitorDigest: string; identityKind: 'source-local' | 'project-supplied' }
    >();
    for (const item of expanded) {
      const base = {
        projectId: item.event.projectId,
        sourceId: item.event.sourceId,
        minute: item.minute
      };
      const totalKey = JSON.stringify(base);
      const total = totals.get(totalKey) ?? { ...base, eventDigests: [] };
      total.eventDigests.push(item.eventDigest);
      totals.set(totalKey, total);
      for (const [kind, value] of item.dimensions) {
        const key = JSON.stringify({
          ...base,
          kind,
          value,
          taxonomyVersion: context?.taxonomyVersion ?? 1
        });
        const group = dimensions.get(key) ?? {
          ...base,
          kind,
          value,
          taxonomyVersion: context?.taxonomyVersion ?? 1,
          eventDigests: []
        };
        group.eventDigests.push(item.eventDigest);
        dimensions.set(key, group);
      }
      if (item.visitorDigest && item.identityKind) {
        const key = JSON.stringify({
          ...base,
          visitorDigest: item.visitorDigest,
          identityKind: item.identityKind
        });
        const group = visitors.get(key) ?? {
          ...base,
          visitorDigest: item.visitorDigest,
          identityKind: item.identityKind,
          eventDigests: []
        };
        group.eventDigests.push(item.eventDigest);
        visitors.set(key, group);
      }
    }
    const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');
    for (const group of totals.values()) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO dashboard_minute_totals (project_id, source_id, minute_utc, page_view_count)
             SELECT ?, ?, ?, COUNT(*) FROM dashboard_seen_events
             WHERE project_id = ? AND request_nonce = ? AND event_digest IN (${placeholders(group.eventDigests.length)})
             HAVING COUNT(*) > 0
             ON CONFLICT(project_id, source_id, minute_utc) DO UPDATE SET page_view_count = page_view_count + excluded.page_view_count`
          )
          .bind(
            group.projectId,
            group.sourceId,
            group.minute,
            group.projectId,
            nonce,
            ...group.eventDigests
          )
      );
    }
    for (const group of dimensions.values()) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO dashboard_minute_dimensions (project_id, source_id, minute_utc, dimension_kind, dimension_value, taxonomy_version, event_count)
             SELECT ?, ?, ?, ?, ?, ?, COUNT(*) FROM dashboard_seen_events
             WHERE project_id = ? AND request_nonce = ? AND event_digest IN (${placeholders(group.eventDigests.length)})
             HAVING COUNT(*) > 0
             ON CONFLICT(project_id, source_id, minute_utc, dimension_kind, dimension_value, taxonomy_version) DO UPDATE SET event_count = event_count + excluded.event_count`
          )
          .bind(
            group.projectId,
            group.sourceId,
            group.minute,
            group.kind,
            group.value,
            group.taxonomyVersion,
            group.projectId,
            nonce,
            ...group.eventDigests
          )
      );
    }
    for (const group of visitors.values()) {
      statements.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO dashboard_minute_visitors (project_id, source_id, minute_utc, visitor_digest, digest_version, identity_kind)
             SELECT ?, ?, ?, ?, 1, ? FROM dashboard_seen_events
             WHERE project_id = ? AND request_nonce = ? AND event_digest IN (${placeholders(group.eventDigests.length)}) LIMIT 1`
          )
          .bind(
            group.projectId,
            group.sourceId,
            group.minute,
            group.visitorDigest,
            group.identityKind,
            group.projectId,
            nonce,
            ...group.eventDigests
          )
      );
    }
    statements.push(...actionStatements(this.db, actionItems, nonce));
    statements.push(...customEventStatements(this.db, customItems, nonce));
    const watermarks = new Map<string, { projectId: string; sourceId: string; minute: string }>();
    for (const item of [
      ...expanded.map((entry) => ({
        projectId: entry.event.projectId,
        sourceId: entry.event.sourceId,
        minute: entry.minute
      })),
      ...actionItems,
      ...rageItems,
      ...customItems
    ]) {
      const key = `${item.projectId}\0${item.sourceId}`;
      const current = watermarks.get(key);
      if (!current || item.minute > current.minute)
        watermarks.set(key, {
          projectId: item.projectId,
          sourceId: item.sourceId,
          minute: item.minute
        });
    }
    for (const watermark of watermarks.values())
      statements.push(
        this.db
          .prepare(
            `INSERT INTO dashboard_aggregate_watermarks (project_id, source_id, expanded_from_utc, last_completed_at, taxonomy_version)
             VALUES (?, ?, ?, ?, 1)
             ON CONFLICT(project_id, source_id) DO UPDATE SET last_completed_at = excluded.last_completed_at, taxonomy_version = excluded.taxonomy_version`
          )
          .bind(watermark.projectId, watermark.sourceId, watermark.minute, new Date().toISOString())
      );
    const releaseNonce = this.db
      .prepare('UPDATE dashboard_seen_events SET request_nonce = NULL WHERE request_nonce = ?')
      .bind(nonce);
    if (campaignItems.length === 0 && rageItems.length === 0 && regionHits.length === 0) {
      statements.push(releaseNonce);
      await this.runBatch(statements);
      return;
    }
    // Campaign and rage click counts run on their own, after the rest and before the nonce is
    // released, so a database that has not had migration 0005 or 0007 yet loses only those counts
    // of this batch, not the page views, dimensions and visitors recorded alongside them.
    await this.runBatch(statements);
    try {
      for (const later of [
        campaignItems.length ? campaignStatements(this.db, campaignItems, nonce) : [],
        rageItems.length ? rageStatements(this.db, rageItems, nonce) : [],
        regionHits.length ? regionStatements(this.db, regionHits, nonce) : []
      ]) {
        if (!later.length) continue;
        try {
          await this.runBatch(later);
        } catch (error) {
          if (!isMissingSchema(error)) throw error;
        }
      }
    } finally {
      await this.runBatch([releaseNonce]);
    }
  }
  async listDecisions(): Promise<IngestionDecision[]> {
    return [];
  }
  async createProject(project: Project): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO projects (id, name, mode, default_retention_days, quota_policy_id, status) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .bind(
        project.id,
        project.name,
        project.mode,
        project.defaultRetentionDays,
        project.quotaPolicyId,
        project.status
      )
      .run();
  }
  async setProjectStatus(
    projectId: string,
    status: 'active' | 'deleted'
  ): Promise<Project | undefined> {
    const result = await this.db
      .prepare("UPDATE projects SET status = ? WHERE id = ? AND status != 'deleted'")
      .bind(status, projectId)
      .run();
    if ((result.meta?.changes ?? 0) !== 1) return undefined;
    if (status === 'deleted') {
      await this.db
        .prepare(
          "UPDATE sources SET status = 'deleted', updated_at = ? WHERE project_id = ? AND status != 'deleted'"
        )
        .bind(new Date().toISOString(), projectId)
        .run();
    }
    return this.findProject(projectId);
  }
  async createQuotaPolicy(policy: QuotaPolicy): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO quota_policies (id, max_request_bytes, max_events_per_batch, max_events_per_token, max_events_per_second, max_events_per_day, max_property_count, max_property_value_length, retention_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        policy.id,
        policy.maxRequestBytes,
        policy.maxEventsPerBatch,
        policy.maxEventsPerToken,
        policy.maxEventsPerSecond,
        policy.maxEventsPerDay,
        policy.maxPropertyCount,
        policy.maxPropertyValueLength,
        policy.retentionDays
      )
      .run();
  }
  async listProjects(): Promise<Project[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM projects ORDER BY name')
      .all<ProjectRow>();
    return results.map((row) => ({
      id: row.id,
      name: row.name,
      mode: row.mode,
      defaultRetentionDays: row.default_retention_days,
      quotaPolicyId: row.quota_policy_id,
      status: row.status
    }));
  }
  async createSource(source: Source): Promise<void> {
    const createdAt = source.createdAt ?? new Date().toISOString();
    // token_required is only written when it differs from the column default, so a website that
    // needs tokens can still be created on a database older than schema 3.
    const staticSite = source.tokenRequired === false;
    // Likewise the exclusion list: written only when there is one.
    const excluded = source.excludedAddresses?.length ? source.excludedAddresses : undefined;
    const pixel = source.pixelEnabled === true;
    const grouping = source.groupingRules?.length ? source.groupingRules : undefined;
    const regions = source.regionsEnabled === true;
    await this.db
      .prepare(
        `INSERT INTO sources (id, project_id, name, public_source_key, allowed_origins_json, status, quota_policy_id, created_at, updated_at${staticSite ? ', token_required' : ''}${excluded ? ', excluded_addresses_json' : ''}${pixel ? ', pixel_enabled' : ''}${grouping ? ', grouping_rules_json' : ''}${regions ? ', regions_enabled' : ''}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?${staticSite ? ', 0' : ''}${excluded ? ', ?' : ''}${pixel ? ', 1' : ''}${grouping ? ', ?' : ''}${regions ? ', 1' : ''})`
      )
      .bind(
        source.id,
        source.projectId,
        source.name,
        source.publicSourceKey,
        JSON.stringify(source.allowedOrigins),
        source.status,
        source.quotaPolicyId ?? null,
        createdAt,
        source.updatedAt ?? new Date().toISOString(),
        ...(excluded ? [JSON.stringify(excluded)] : []),
        ...(grouping ? [JSON.stringify(grouping)] : [])
      )
      .run();
    const expandedFrom = new Date(createdAt);
    expandedFrom.setUTCSeconds(0, 0);
    await this.db
      .prepare(
        'INSERT OR IGNORE INTO dashboard_aggregate_watermarks (project_id, source_id, expanded_from_utc, last_completed_at, taxonomy_version) VALUES (?, ?, ?, ?, 1)'
      )
      .bind(source.projectId, source.id, expandedFrom.toISOString(), createdAt)
      .run();
  }
  async listSources(projectId: string): Promise<Source[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM sources WHERE project_id = ? ORDER BY id')
      .bind(projectId)
      .all<SourceRow>();
    return results.map(sourceFromRow);
  }
  async setSourceStatus(
    projectId: string,
    sourceId: string,
    status: 'active' | 'disabled' | 'deleted'
  ): Promise<Source | undefined> {
    const result = await this.db
      .prepare(
        "UPDATE sources SET status = ?, updated_at = ? WHERE id = ? AND project_id = ? AND status != 'deleted'"
      )
      .bind(status, new Date().toISOString(), sourceId, projectId)
      .run();
    return (result.meta?.changes ?? 0) === 1 ? this.getSource(projectId, sourceId) : undefined;
  }
  async getSource(projectId: string, sourceId: string): Promise<Source | undefined> {
    const row = await this.db
      .prepare('SELECT * FROM sources WHERE id = ? AND project_id = ?')
      .bind(sourceId, projectId)
      .first<SourceRow>();
    return row ? sourceFromRow(row) : undefined;
  }
  async updateSource(
    projectId: string,
    sourceId: string,
    changes: {
      name?: string;
      allowedOrigins?: string[];
      status?: 'active' | 'disabled';
      tokenRequired?: boolean;
      excludedAddresses?: string[];
      pixelEnabled?: boolean;
      groupingRules?: GroupingRule[];
      regionsEnabled?: boolean;
    }
  ): Promise<Source | undefined> {
    const existing = await this.getSource(projectId, sourceId);
    if (!existing || existing.status === 'deleted') return undefined;
    const withToken = changes.tokenRequired !== undefined;
    const withExcluded = changes.excludedAddresses !== undefined;
    const withPixel = changes.pixelEnabled !== undefined;
    const withGrouping = changes.groupingRules !== undefined;
    const withRegions = changes.regionsEnabled !== undefined;
    const result = await this.db
      .prepare(
        `UPDATE sources SET name = ?, allowed_origins_json = ?, status = ?, updated_at = ?${withToken ? ', token_required = ?' : ''}${withExcluded ? ', excluded_addresses_json = ?' : ''}${withPixel ? ', pixel_enabled = ?' : ''}${withGrouping ? ', grouping_rules_json = ?' : ''}${withRegions ? ', regions_enabled = ?' : ''} WHERE id = ? AND project_id = ? AND status != 'deleted'`
      )
      .bind(
        changes.name ?? existing.name,
        JSON.stringify(changes.allowedOrigins ?? existing.allowedOrigins),
        changes.status ?? existing.status,
        new Date().toISOString(),
        ...(withToken ? [changes.tokenRequired ? 1 : 0] : []),
        ...(withExcluded ? [JSON.stringify(changes.excludedAddresses)] : []),
        ...(withPixel ? [changes.pixelEnabled ? 1 : 0] : []),
        ...(withGrouping ? [JSON.stringify(changes.groupingRules)] : []),
        ...(withRegions ? [changes.regionsEnabled ? 1 : 0] : []),
        sourceId,
        projectId
      )
      .run();
    // Turning it off also drops the tokens not yet turned into counts.
    if ((result.meta?.changes ?? 0) && changes.regionsEnabled === false)
      await this.db.prepare('DELETE FROM region_progress WHERE source_id = ?').bind(sourceId).run();
    return (result.meta?.changes ?? 0) ? this.getSource(projectId, sourceId) : undefined;
  }
  async getAnalyticsSummary(
    projectId: string,
    sourceId: string,
    window: '24h' | '7d' | '30d',
    now = new Date()
  ): Promise<AnalyticsSummary | undefined> {
    const source = await this.db
      .prepare('SELECT id FROM sources WHERE id = ? AND project_id = ?')
      .bind(sourceId, projectId)
      .first();
    if (!source) return undefined;
    const hours = window === '24h' ? 24 : window === '7d' ? 168 : 720;
    const endUtc = now.toISOString();
    const startUtc = new Date(now.getTime() - hours * 3600000).toISOString();
    const row = await this.db
      .prepare(
        'SELECT COALESCE(SUM(page_view_count), 0) AS pageViews FROM dashboard_hourly_page_views WHERE project_id = ? AND source_id = ? AND hour_utc >= ? AND hour_utc < ?'
      )
      .bind(projectId, sourceId, startUtc, endUtc)
      .first<{ pageViews: number }>();
    const visitors = await this.db
      .prepare(
        'SELECT COUNT(DISTINCT visitor_digest) AS uniqueUsers FROM dashboard_hourly_visitors WHERE project_id = ? AND source_id = ? AND hour_utc >= ? AND hour_utc < ?'
      )
      .bind(projectId, sourceId, startUtc, endUtc)
      .first<{ uniqueUsers: number }>();
    return {
      projectId,
      sourceId,
      window,
      startUtc,
      endUtc,
      pageViews: row?.pageViews ?? 0,
      uniqueUsers: visitors?.uniqueUsers ?? 0,
      availability: 'complete'
    };
  }
  async getAnalyticsOverview(
    projectId: string,
    sourceId: string | undefined,
    startUtc: string,
    endUtc: string
  ): Promise<AnalyticsOverview | undefined> {
    const project = await this.findProject(projectId);
    if (!project) return undefined;
    const source = sourceId ? await this.getSource(projectId, sourceId) : undefined;
    if (sourceId && (!source || source.status === 'deleted')) return undefined;
    const duration = new Date(endUtc).getTime() - new Date(startUtc).getTime();
    const interval: 'hour' | 'day' = duration <= 24 * 60 * 60 * 1000 ? 'hour' : 'day';
    const scopeSql = sourceId
      ? 'AND source_id = ?'
      : "AND source_id IN (SELECT id FROM sources WHERE project_id = ? AND status != 'deleted')";
    const rangeValues = () => [projectId, startUtc, endUtc, sourceId ?? projectId];
    const bucket =
      interval === 'hour'
        ? "substr(minute_utc, 1, 13) || ':00:00.000Z'"
        : "substr(minute_utc, 1, 10) || 'T00:00:00.000Z'";
    const inRange = `project_id = ? AND minute_utc >= ? AND minute_utc < ? ${scopeSql}`;
    const rangeQuery = (sql: string, ...extra: unknown[]) =>
      this.db.prepare(sql).bind(...rangeValues(), ...extra);
    // Ranking limits keep responses bounded: real countries number about 250, while pages and
    // referrers are open-ended, so those are capped and the remainder is folded into `otherCount`.
    const dimensions: Array<[AnalyticsDimensionKind, number]> = [
      ['page_path', RANKING_LIMIT],
      ['country', COUNTRY_RANKING_LIMIT],
      ['user_agent', RANKING_LIMIT],
      ['referrer', RANKING_LIMIT],
      ['os', 0],
      ['browser', 0],
      ['device', 0],
      ['traffic', 0]
    ];

    // Every read goes out in one round trip, and D1 runs a batch as one transaction, so the
    // numbers on a dashboard also come from one consistent snapshot.
    const [
      totalRows,
      uniqueRows,
      pageTrendRows,
      visitorTrendRows,
      watermarkRows,
      versionRows,
      identityRows,
      ...dimensionResults
    ] = await this.readAll([
      rangeQuery(
        `SELECT COALESCE(SUM(page_view_count), 0) AS pageViews FROM dashboard_minute_totals WHERE ${inRange}`
      ),
      rangeQuery(
        `SELECT COUNT(DISTINCT visitor_digest) AS uniqueUsers FROM dashboard_minute_visitors WHERE ${inRange}`
      ),
      rangeQuery(
        `SELECT ${bucket} AS startUtc, SUM(page_view_count) AS pageViews
         FROM dashboard_minute_totals WHERE ${inRange} GROUP BY startUtc ORDER BY startUtc`
      ),
      rangeQuery(
        `SELECT ${bucket} AS startUtc, COUNT(DISTINCT visitor_digest) AS uniqueUsers
         FROM dashboard_minute_visitors WHERE ${inRange} GROUP BY startUtc ORDER BY startUtc`
      ),
      this.db
        .prepare(
          `SELECT MAX(expanded_from_utc) AS availableFromUtc, MAX(last_completed_at) AS lastCompletedAt
           FROM dashboard_aggregate_watermarks WHERE project_id = ?${sourceId ? ' AND source_id = ?' : ''}`
        )
        .bind(...(sourceId ? [projectId, sourceId] : [projectId])),
      rangeQuery(
        `SELECT DISTINCT taxonomy_version AS version FROM dashboard_minute_dimensions WHERE ${inRange} ORDER BY version`
      ),
      rangeQuery(
        `SELECT DISTINCT identity_kind AS kind FROM dashboard_minute_visitors WHERE ${inRange}`
      ),
      ...dimensions.map(([kind]) =>
        // Across all websites, the same path on two websites is two different pages, so page
        // paths are ranked per website and carry that website's name.
        kind === 'page_path' && !sourceId
          ? rangeQuery(
              `SELECT dimension_value AS label, SUM(event_count) AS count,
                 (SELECT name FROM sources WHERE sources.id = dashboard_minute_dimensions.source_id) AS website
               FROM dashboard_minute_dimensions WHERE ${inRange} AND dimension_kind = ?
               GROUP BY source_id, dimension_value ORDER BY count DESC, label ASC, website ASC`,
              kind
            )
          : rangeQuery(
              `SELECT dimension_value AS label, SUM(event_count) AS count
               FROM dashboard_minute_dimensions WHERE ${inRange} AND dimension_kind = ?
               GROUP BY dimension_value ORDER BY count DESC, label ASC`,
              kind
            )
      )
    ]);

    const total = totalRows?.[0] as { pageViews: number } | undefined;
    const unique = uniqueRows?.[0] as { uniqueUsers: number } | undefined;
    const watermark = watermarkRows?.[0] as
      { availableFromUtc?: string; lastCompletedAt?: string } | undefined;
    const trendMap = new Map<
      string,
      { startUtc: string; pageViews: number; uniqueUsers: number }
    >();
    for (const row of (pageTrendRows ?? []) as Array<{ startUtc: string; pageViews: number }>)
      trendMap.set(row.startUtc, {
        startUtc: row.startUtc,
        pageViews: Number(row.pageViews),
        uniqueUsers: 0
      });
    for (const row of (visitorTrendRows ?? []) as Array<{
      startUtc: string;
      uniqueUsers: number;
    }>) {
      const current = trendMap.get(row.startUtc) ?? {
        startUtc: row.startUtc,
        pageViews: 0,
        uniqueUsers: 0
      };
      current.uniqueUsers = Number(row.uniqueUsers);
      trendMap.set(row.startUtc, current);
    }

    const counted = (index: number) =>
      (
        (dimensionResults[index] ?? []) as Array<{ label: string; count: number; website?: string }>
      ).map((row) => ({
        label: row.label,
        count: Number(row.count),
        ...(row.website ? { website: row.website } : {})
      }));
    const sum = (rows: Array<{ count: number }>) => rows.reduce((all, row) => all + row.count, 0);
    const ranked = (index: number): RankedResult => {
      const rows = counted(index);
      const limit = dimensions[index]![1];
      return {
        items: rows.slice(0, limit),
        otherCount: sum(rows.slice(limit)),
        total: sum(rows)
      };
    };
    const distribution = (index: number): DistributionResult => {
      const rows = counted(index);
      const items = rows.slice(0, 11);
      const remainder = sum(rows.slice(11));
      if (remainder) items.push({ label: 'Other', count: remainder });
      return { items, total: sum(rows) };
    };
    const [pagePaths, countries, userAgents, referrers] = [0, 1, 2, 3].map(ranked) as [
      RankedResult,
      RankedResult,
      RankedResult,
      RankedResult
    ];
    const [operatingSystems, browsers, devices, traffic] = [4, 5, 6, 7].map(distribution) as [
      DistributionResult,
      DistributionResult,
      DistributionResult,
      DistributionResult
    ];
    const identityKinds = new Set(
      ((identityRows ?? []) as Array<{ kind: string }>).map((row) => row.kind)
    );
    const identityMode =
      identityKinds.size > 1
        ? 'mixed'
        : identityKinds.has('project-supplied')
          ? 'project-supplied'
          : 'source-local';
    const incomplete = !!watermark?.availableFromUtc && startUtc < watermark.availableFromUtc;
    return {
      scope: {
        projectId,
        sourceId: sourceId ?? null,
        label: source?.name ?? 'All websites',
        identityMode
      },
      range: { startUtc, endUtc, interval, timezone: 'UTC' },
      totals: {
        pageViews: Number(total?.pageViews ?? 0),
        uniqueUsers: Number(unique?.uniqueUsers ?? 0)
      },
      trend: [...trendMap.values()].sort((a, b) => a.startUtc.localeCompare(b.startUtc)),
      rankings: { pagePaths, countries, userAgents, referrers },
      distributions: { operatingSystems, browsers, devices, traffic },
      availability: {
        state: incomplete ? 'incomplete' : 'complete',
        ...(watermark?.lastCompletedAt ? { lastCompletedAt: watermark.lastCompletedAt } : {}),
        ...(incomplete && watermark?.availableFromUtc
          ? { availableFromUtc: watermark.availableFromUtc }
          : {}),
        taxonomyVersions: ((versionRows ?? []) as Array<{ version: number }>).map((row) =>
          Number(row.version)
        )
      }
    };
  }

  async getActionsReport(
    projectId: string,
    sourceId: string | undefined,
    startUtc: string,
    endUtc: string,
    filters: ActionsFilters = {}
  ): Promise<ActionsReport | undefined> {
    const project = await this.findProject(projectId);
    if (!project) return undefined;
    const source = sourceId ? await this.getSource(projectId, sourceId) : undefined;
    if (sourceId && (!source || source.status === 'deleted')) return undefined;
    const { statements, shape } = actionsReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      filters,
      scope: {
        projectId,
        sourceId: sourceId ?? null,
        label: source?.name ?? 'All websites',
        identityMode: 'source-local'
      }
    });
    return shape(await this.readAll(statements));
  }

  async getCustomEventsReport(
    projectId: string,
    sourceId: string | undefined,
    startUtc: string,
    endUtc: string,
    filters: CustomEventsFilters = {}
  ): Promise<CustomEventsReport | undefined> {
    const project = await this.findProject(projectId);
    if (!project) return undefined;
    const source = sourceId ? await this.getSource(projectId, sourceId) : undefined;
    if (sourceId && (!source || source.status === 'deleted')) return undefined;
    const { statements, shape } = customEventsReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      filters,
      scope: {
        projectId,
        sourceId: sourceId ?? null,
        label: source?.name ?? 'All websites',
        identityMode: 'source-local'
      }
    });
    return shape(await this.readAll(statements));
  }

  /** One upsert per dropped batch: a count per website and UTC day, never the address. */
  async recordExcludedHits(input: {
    projectId: string;
    sourceId: string;
    eventCount: number;
    now: Date;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO dashboard_excluded_hits (project_id, source_id, day_utc, hit_count) VALUES (?, ?, ?, ?)
         ON CONFLICT(project_id, source_id, day_utc) DO UPDATE SET hit_count = hit_count + excluded.hit_count`
      )
      .bind(input.projectId, input.sourceId, input.now.toISOString().slice(0, 10), input.eventCount)
      .run();
  }

  async getExcludedHits(
    projectId: string,
    sourceId: string,
    windowDays: number,
    now = new Date()
  ): Promise<ExcludedHitsReport | undefined> {
    const source = await this.getSource(projectId, sourceId);
    if (!source || source.status === 'deleted') return undefined;
    // Today counts as the last day of the window.
    const since = new Date(now.getTime() - (windowDays - 1) * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const { results } = await this.db
      .prepare(
        `SELECT day_utc AS day, hit_count AS count FROM dashboard_excluded_hits
         WHERE project_id = ? AND source_id = ? AND day_utc >= ? AND hit_count > 0
         ORDER BY day_utc DESC`
      )
      .bind(projectId, sourceId, since)
      .all<{ day: string; count: number }>();
    const days = results.map((row) => ({ day: row.day, count: Number(row.count) }));
    return { total: days.reduce((sum, row) => sum + row.count, 0), days, windowDays };
  }

  async getCampaignsReport(
    projectId: string,
    sourceId: string | undefined,
    startUtc: string,
    endUtc: string,
    filters: CampaignsFilters = {}
  ): Promise<CampaignsReport | undefined> {
    const project = await this.findProject(projectId);
    if (!project) return undefined;
    const source = sourceId ? await this.getSource(projectId, sourceId) : undefined;
    if (sourceId && (!source || source.status === 'deleted')) return undefined;
    const { statements, shape } = campaignsReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      filters,
      scope: {
        projectId,
        sourceId: sourceId ?? null,
        label: source?.name ?? 'All websites',
        identityMode: 'source-local'
      }
    });
    return shape(await this.readAll(statements));
  }

  async getRageClicksReport(
    projectId: string,
    sourceId: string | undefined,
    startUtc: string,
    endUtc: string,
    filters: ActionsFilters = {}
  ): Promise<RageClicksReport | undefined> {
    const project = await this.findProject(projectId);
    if (!project) return undefined;
    const source = sourceId ? await this.getSource(projectId, sourceId) : undefined;
    if (sourceId && (!source || source.status === 'deleted')) return undefined;
    const { statements, shape } = rageReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      filters,
      scope: {
        projectId,
        sourceId: sourceId ?? null,
        label: source?.name ?? 'All websites',
        identityMode: 'source-local'
      }
    });
    return shape(await this.readAll(statements));
  }

  async listGoals(projectId: string, sourceId: string): Promise<Goal[]> {
    const { results } = await this.db
      .prepare(
        "SELECT id, project_id, source_id, name, kind, target, created_at FROM goals WHERE project_id = ? AND source_id = ? AND status = 'active' ORDER BY created_at ASC, rowid ASC"
      )
      .bind(projectId, sourceId)
      .all<{
        id: string;
        project_id: string;
        source_id: string;
        name: string;
        kind: Goal['kind'];
        target: string;
        created_at: string;
      }>();
    return results.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      sourceId: row.source_id,
      name: row.name,
      kind: row.kind,
      target: row.target,
      createdAt: row.created_at
    }));
  }

  /**
   * Adds a goal only while the website has fewer than `maxGoals` active ones. The check and the
   * insert are one statement, so concurrent requests cannot pass the limit together. Returns
   * whether the goal was added.
   */
  async createGoal(goal: Goal, maxGoals: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO goals (id, project_id, source_id, name, kind, target, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM goals WHERE project_id = ? AND source_id = ? AND status = 'active') < ?`
      )
      .bind(
        goal.id,
        goal.projectId,
        goal.sourceId,
        goal.name,
        goal.kind,
        goal.target,
        goal.createdAt,
        goal.projectId,
        goal.sourceId,
        maxGoals
      )
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async deleteGoal(projectId: string, sourceId: string, goalId: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        "UPDATE goals SET status = 'deleted' WHERE id = ? AND project_id = ? AND source_id = ? AND status = 'active'"
      )
      .bind(goalId, projectId, sourceId)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async getGoalsReport(
    projectId: string,
    sourceId: string,
    startUtc: string,
    endUtc: string
  ): Promise<GoalsReport | undefined> {
    const source = await this.getSource(projectId, sourceId);
    if (!source || source.status === 'deleted') return undefined;
    const goals = await this.listGoals(projectId, sourceId);
    const { statements, shape } = goalsReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      goals,
      scope: {
        projectId,
        sourceId,
        label: source.name,
        identityMode: 'source-local'
      }
    });
    return shape(await this.readAll(statements));
  }

  async getFunnelsReport(
    projectId: string,
    sourceId: string,
    startUtc: string,
    endUtc: string
  ): Promise<FunnelsReport | undefined> {
    const source = await this.getSource(projectId, sourceId);
    if (!source || source.status === 'deleted') return undefined;
    const definitions = await loadFunnels(this.db, projectId, sourceId);
    const { statements, shape } = funnelsReportQueries(this.db, {
      projectId,
      sourceId,
      startUtc,
      endUtc,
      definitions,
      scope: { projectId, sourceId, label: source.name, identityMode: 'source-local' }
    });
    return shape(await this.readAll(statements));
  }

  /** Finished days' tokens become counts and are deleted; old counts expire. Tolerates schema < 15. */
  async rollUpFunnels(todayUtc: string, expireBeforeDay: string): Promise<void> {
    try {
      await rollUpFinishedDays(this.db, todayUtc);
      await deleteExpiredFunnelCounts(this.db, expireBeforeDay);
    } catch (error) {
      if (!isMissingSchema(error)) throw error;
    }
  }

  async listPageLabels(projectId: string, sourceId: string): Promise<PageLabel[]> {
    const { results } = await this.db
      .prepare(
        'SELECT page_key, name, group_name FROM page_labels WHERE project_id = ? AND source_id = ? ORDER BY page_key ASC'
      )
      .bind(projectId, sourceId)
      .all<{ page_key: string; name: string; group_name: string }>();
    return results.map((row) => ({ key: row.page_key, name: row.name, group: row.group_name }));
  }

  /** Replaces the labels of a website in one transaction (a D1 batch), or one by one without batching. */
  async replacePageLabels(
    projectId: string,
    sourceId: string,
    labels: PageLabel[],
    updatedAt: string
  ): Promise<void> {
    const statements = [
      this.db
        .prepare('DELETE FROM page_labels WHERE project_id = ? AND source_id = ?')
        .bind(projectId, sourceId),
      ...labels.map((label) =>
        this.db
          .prepare(
            'INSERT INTO page_labels (project_id, source_id, page_key, name, group_name, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .bind(projectId, sourceId, label.key, label.name, label.group, updatedAt)
      )
    ];
    await this.runBatch(statements);
  }

  async getSiteSpec(projectId: string, sourceId: string): Promise<StoredSiteSpec | undefined> {
    const row = await this.db
      .prepare(
        'SELECT version, content_hash, spec_json, rendered_md, applied_at, applied_by FROM site_specs WHERE project_id = ? AND source_id = ?'
      )
      .bind(projectId, sourceId)
      .first<{
        version: number;
        content_hash: string;
        spec_json: string;
        rendered_md: string;
        applied_at: string;
        applied_by: string;
      }>();
    return row
      ? {
          version: row.version,
          contentHash: row.content_hash,
          specJson: row.spec_json,
          renderedMd: row.rendered_md,
          appliedAt: row.applied_at,
          appliedBy: row.applied_by
        }
      : undefined;
  }

  /** One statement, so two writers cannot both succeed from the same base version. */
  async putSiteSpec(
    projectId: string,
    sourceId: string,
    spec: Omit<StoredSiteSpec, 'version'>,
    baseVersion: number
  ): Promise<number | undefined> {
    const next = baseVersion + 1;
    const result =
      baseVersion === 0
        ? await this.db
            .prepare(
              'INSERT OR IGNORE INTO site_specs (project_id, source_id, version, content_hash, spec_json, rendered_md, applied_at, applied_by) VALUES (?, ?, 1, ?, ?, ?, ?, ?)'
            )
            .bind(
              projectId,
              sourceId,
              spec.contentHash,
              spec.specJson,
              spec.renderedMd,
              spec.appliedAt,
              spec.appliedBy
            )
            .run()
        : await this.db
            .prepare(
              'UPDATE site_specs SET version = ?, content_hash = ?, spec_json = ?, rendered_md = ?, applied_at = ?, applied_by = ? WHERE project_id = ? AND source_id = ? AND version = ?'
            )
            .bind(
              next,
              spec.contentHash,
              spec.specJson,
              spec.renderedMd,
              spec.appliedAt,
              spec.appliedBy,
              projectId,
              sourceId,
              baseVersion
            )
            .run();
    return (result.meta?.changes ?? 0) === 1 ? next : undefined;
  }

  async getSetupInventory(
    projectId: string,
    sourceId: string,
    startUtc: string,
    endUtc: string
  ): Promise<SetupInventory | undefined> {
    const source = await this.getSource(projectId, sourceId);
    if (!source || source.status === 'deleted') return undefined;
    const range = 'project_id = ? AND source_id = ? AND minute_utc >= ? AND minute_utc < ?';
    const values = [projectId, sourceId, startUtc, endUtc];
    const q = (sql: string) => this.db.prepare(sql).bind(...values);
    const page = "dimension_kind = 'page_path'";
    const results = await this.readAll([
      q(
        `SELECT dimension_value AS key, SUM(event_count) AS n FROM dashboard_minute_dimensions WHERE ${range} AND ${page} GROUP BY dimension_value ORDER BY n DESC, dimension_value ASC LIMIT ${INVENTORY_PAGES}`
      ),
      q(
        `SELECT COUNT(DISTINCT dimension_value) AS n FROM dashboard_minute_dimensions WHERE ${range} AND ${page}`
      ),
      q(
        `SELECT action_name AS name, action_kind AS kind, SUM(event_count) AS n FROM dashboard_minute_actions WHERE ${range} GROUP BY action_name, action_kind ORDER BY n DESC, action_name ASC LIMIT ${INVENTORY_OTHERS}`
      ),
      q(
        `SELECT COUNT(*) AS n FROM (SELECT 1 FROM dashboard_minute_actions WHERE ${range} GROUP BY action_name, action_kind)`
      ),
      q(
        `SELECT event_name AS name, SUM(event_count) AS n FROM dashboard_minute_custom_events WHERE ${range} GROUP BY event_name ORDER BY n DESC, event_name ASC LIMIT ${INVENTORY_OTHERS}`
      ),
      q(
        `SELECT COUNT(DISTINCT event_name) AS n FROM dashboard_minute_custom_events WHERE ${range}`
      ),
      q(
        `SELECT dimension_value AS name, SUM(event_count) AS n FROM dashboard_minute_dimensions WHERE ${range} AND dimension_kind = 'referrer' GROUP BY dimension_value ORDER BY n DESC, dimension_value ASC LIMIT 20`
      )
    ]);
    const rows = (index: number) =>
      (results[index] ?? []) as Array<{ key?: string; name?: string; kind?: string; n: number }>;
    const count = (index: number) => Number(rows(index)[0]?.n ?? 0);
    let labels: PageLabel[] = [];
    try {
      labels = await this.listPageLabels(projectId, sourceId);
    } catch (error) {
      if (!isMissingSchema(error)) throw error;
    }
    return {
      scope: {
        projectId,
        sourceId,
        label: source.name,
        identityMode: 'source-local'
      },
      range: {
        startUtc,
        endUtc,
        interval: 'day',
        timezone: 'UTC'
      },
      pages: rows(0).map((row) => ({ key: String(row.key), views: Number(row.n) })),
      actions: rows(2).map((row) => ({
        name: String(row.name),
        kind: String(row.kind),
        count: Number(row.n)
      })),
      events: rows(4).map((row) => ({ name: String(row.name), count: Number(row.n) })),
      referrers: rows(6).map((row) => ({ name: String(row.name), views: Number(row.n) })),
      totals: { pages: count(1), actions: count(3), events: count(5) },
      groupingRules: source.groupingRules ?? [],
      goals: await this.listGoals(projectId, sourceId),
      labels
    };
  }

  /**
   * A path already counted is always admitted. A new one is admitted only while the website has
   * fewer than `maxPaths`. The check and the insert are one statement, so concurrent hits cannot
   * pass the cap together. A path unseen for the retention period is deleted by the retention job,
   * which frees its slot; a hit refreshes `last_seen_at` at most once a day. A database without the
   * table has no cap; one without `last_seen_at` (schema 9) keeps the first-come cap.
   */
  async admitPixelPath(input: {
    projectId: string;
    sourceId: string;
    path: string;
    maxPaths: number;
    now: Date;
  }): Promise<boolean> {
    const now = input.now.toISOString();
    try {
      try {
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO pixel_paths (project_id, source_id, path, first_seen_at, last_seen_at)
             SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM pixel_paths WHERE source_id = ?) < ?`
          )
          .bind(
            input.projectId,
            input.sourceId,
            input.path,
            now,
            now,
            input.sourceId,
            input.maxPaths
          )
          .run();
        const dayAgo = new Date(input.now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        await this.db
          .prepare(
            'UPDATE pixel_paths SET last_seen_at = ? WHERE source_id = ? AND path = ? AND (last_seen_at IS NULL OR last_seen_at < ?)'
          )
          .bind(now, input.sourceId, input.path, dayAgo)
          .run();
      } catch (error) {
        if (!/no such column|has no column named/i.test(String(error))) throw error;
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO pixel_paths (project_id, source_id, path, first_seen_at)
             SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM pixel_paths WHERE source_id = ?) < ?`
          )
          .bind(input.projectId, input.sourceId, input.path, now, input.sourceId, input.maxPaths)
          .run();
      }
      const known = await this.db
        .prepare('SELECT 1 AS known FROM pixel_paths WHERE source_id = ? AND path = ?')
        .bind(input.sourceId, input.path)
        .first();
      return !!known;
    } catch (error) {
      if (isMissingSchema(error)) return true;
      throw error;
    }
  }

  async getPixelPathUsage(sourceId: string): Promise<{ count: number }> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM pixel_paths WHERE source_id = ?')
      .bind(sourceId)
      .first<{ n: number }>();
    return { count: Number(row?.n ?? 0) };
  }

  /** Today's visitor salt, created on first use; the same value for every caller that day. */
  async dailyVisitorSalt(dayUtc: string): Promise<string | undefined> {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const fresh = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    await this.db
      .prepare(
        'INSERT OR IGNORE INTO daily_visitor_salts (day_utc, salt, created_at) VALUES (?, ?, ?)'
      )
      .bind(dayUtc, fresh, new Date().toISOString())
      .run();
    const row = await this.db
      .prepare('SELECT salt FROM daily_visitor_salts WHERE day_utc = ?')
      .bind(dayUtc)
      .first<{ salt: string }>();
    return row?.salt;
  }

  /** Deletes every salt for a day before `dayUtc`, which makes those days' visitor ids unlinkable. */
  async deleteVisitorSaltsBefore(dayUtc: string): Promise<void> {
    await this.db.prepare('DELETE FROM daily_visitor_salts WHERE day_utc < ?').bind(dayUtc).run();
  }

  async deleteExpiredDashboardData(beforeUtc: string): Promise<void> {
    let pending: Array<[string, string]> = [
      ['dashboard_minute_totals', 'minute_utc'],
      ['dashboard_minute_dimensions', 'minute_utc'],
      ['dashboard_minute_visitors', 'minute_utc'],
      ['dashboard_minute_actions', 'minute_utc'],
      ['dashboard_minute_action_visitors', 'minute_utc'],
      ['dashboard_minute_custom_events', 'minute_utc'],
      ['dashboard_minute_custom_event_visitors', 'minute_utc'],
      ['dashboard_minute_custom_event_properties', 'minute_utc'],
      ['dashboard_minute_campaigns', 'minute_utc'],
      ['dashboard_minute_campaign_visitors', 'minute_utc'],
      ['dashboard_minute_rage_clicks', 'minute_utc'],
      ['dashboard_excluded_hits', 'day_utc'],
      // Frees the slots of pixel paths unseen for the retention period.
      ['pixel_paths', 'last_seen_at'],
      ['dashboard_seen_events', 'received_at'],
      // Operational tables share the aggregate boundary so no table grows without bound.
      ['ingestion_decisions', 'received_at'],
      ['quota_windows', 'window_start']
    ];
    // A single bounded batch cannot keep pace with steady traffic, so repeat while any table
    // still returned a full batch, up to a per-run cap that keeps the Cron invocation short.
    // Tables that came back short are drained and dropped from later passes, so they are not
    // rescanned (some have no index on the retention column).
    for (let pass = 0; pass < RETENTION_MAX_PASSES && pending.length > 0; pass += 1) {
      const statements = pending.map(([table, column]) =>
        this.db
          .prepare(
            `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${column} < ? LIMIT ${RETENTION_BATCH_ROWS})`
          )
          .bind(beforeUtc)
      );
      let results: Array<{ meta?: { changes?: number } }>;
      try {
        results = await this.runBatch(statements);
      } catch (error) {
        if (!isMissingSchema(error)) throw error;
        // A Worker newer than its database has no table for the newest reports yet. One missing
        // table must not stop the others from expiring (or the daily salt deletion after this),
        // so run them one by one and treat a missing table as drained.
        results = [];
        for (const statement of statements) {
          try {
            results.push(await statement.run());
          } catch (single) {
            if (!isMissingSchema(single)) throw single;
            results.push({ meta: { changes: 0 } });
          }
        }
      }
      pending = pending.filter(
        (_entry, index) => (results[index]?.meta?.changes ?? 0) >= RETENTION_BATCH_ROWS
      );
    }
  }
  async listPurgeTargets(): Promise<PurgeTargets> {
    const projects = await this.db.prepare(DELETED_PROJECTS).all<{ id: string }>();
    const sources = await this.db
      .prepare(
        `SELECT id, project_id FROM sources WHERE status = 'deleted' AND project_id NOT IN (${DELETED_PROJECTS})`
      )
      .all<{ id: string; project_id: string }>();
    return {
      projectIds: projects.results.map((row) => row.id),
      sources: sources.results.map((row) => ({ projectId: row.project_id, sourceId: row.id }))
    };
  }

  /** Rows a purge would remove, per table. */
  async countPurgeRows(): Promise<Record<string, number>> {
    const rows: Record<string, number> = {};
    for (const { table, where } of PURGE_TABLES) {
      try {
        const result = await this.db
          .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)
          .first<{ n: number }>();
        rows[table] = Number(result?.n ?? 0);
      } catch (error) {
        // A table a database update has not created yet has nothing to purge.
        if (!isMissingSchema(error)) throw error;
        rows[table] = 0;
      }
    }
    return rows;
  }

  /**
   * Deletes purgeable rows in bounded batches, dependents first so the website and project rows
   * that identify them are removed last. Stops when `budget.remaining` statements are spent;
   * `complete` is false then, and rerunning resumes where it stopped.
   */
  async purgeDeletedRows(budget: { remaining: number }): Promise<PurgeRowResult> {
    const rows: Record<string, number> = {};
    for (const { table, where } of PURGE_TABLES) {
      rows[table] = 0;
      for (;;) {
        if (budget.remaining < 1) return { rows, complete: false };
        budget.remaining -= 1;
        let result: { meta?: { changes?: number } };
        try {
          result = await this.db
            .prepare(
              `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${where} LIMIT ${RETENTION_BATCH_ROWS})`
            )
            .run();
        } catch (error) {
          if (!isMissingSchema(error)) throw error;
          break;
        }
        const changes = result.meta?.changes ?? 0;
        rows[table] += changes;
        if (changes < RETENTION_BATCH_ROWS) break;
      }
    }
    return { rows, complete: true };
  }
  async saveAdminAudit(entry: AdminAuditEntry): Promise<void> {
    const occurredAt = new Date().toISOString();
    try {
      await this.db
        .prepare(
          'INSERT INTO administrative_audit (occurred_at, operation, outcome, project_id, source_id, reason_code, actor) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          occurredAt,
          entry.operation,
          entry.outcome,
          entry.projectId ?? null,
          entry.sourceId ?? null,
          entry.reasonCode,
          entry.actor ?? null
        )
        .run();
    } catch (error) {
      // A database not yet updated to schema 2 (0002_access_keys.sql) has no `actor` column; audit
      // it the way this release's predecessors did rather than fail the request over a missing
      // column that only matters once the operator updates.
      if (!(error instanceof Error) || !/no column named actor/i.test(error.message)) throw error;
      await this.db
        .prepare(
          'INSERT INTO administrative_audit (occurred_at, operation, outcome, project_id, source_id, reason_code) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(
          occurredAt,
          entry.operation,
          entry.outcome,
          entry.projectId ?? null,
          entry.sourceId ?? null,
          entry.reasonCode
        )
        .run();
    }
  }

  private accessKeyRow(row: AccessKeyRow): AccessKeyRecord {
    return {
      id: row.id,
      label: row.label,
      role: row.role,
      secretHash: row.secret_hash,
      scope: { projectId: row.project_id, sourceId: row.source_id },
      createdAt: row.created_at,
      revokedAt: row.revoked_at
    };
  }

  /** False the first time this method is called against a database that predates schema 2. */
  async hasAccessKeysTable(): Promise<boolean> {
    const row = await this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'access_keys'")
      .first();
    return row !== null;
  }

  async createAccessKey(input: {
    id: string;
    label: string;
    role: AccessKeyRole;
    secretHash: string;
    scope: AccessKeyScope;
  }): Promise<AccessKeySummary> {
    const createdAt = new Date().toISOString();
    await this.db
      .prepare(
        'INSERT INTO access_keys (id, label, role, secret_hash, project_id, source_id, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)'
      )
      .bind(
        input.id,
        input.label,
        input.role,
        input.secretHash,
        input.scope.projectId,
        input.scope.sourceId,
        createdAt
      )
      .run();
    return {
      id: input.id,
      label: input.label,
      role: input.role,
      scope: input.scope,
      createdAt,
      revokedAt: null
    };
  }

  async listAccessKeys(): Promise<AccessKeySummary[]> {
    const result = await this.db
      .prepare(
        'SELECT id, label, role, project_id, source_id, created_at, revoked_at FROM access_keys ORDER BY created_at DESC'
      )
      .all<Omit<AccessKeyRow, 'secret_hash'>>();
    return result.results.map((row) => ({
      id: row.id,
      label: row.label,
      role: row.role,
      scope: { projectId: row.project_id, sourceId: row.source_id },
      createdAt: row.created_at,
      revokedAt: row.revoked_at
    }));
  }

  async findAccessKeyById(id: string): Promise<AccessKeyRecord | undefined> {
    const row = await this.db
      .prepare('SELECT * FROM access_keys WHERE id = ?')
      .bind(id)
      .first<AccessKeyRow>();
    return row ? this.accessKeyRow(row) : undefined;
  }

  /** Idempotent: revoking an already-revoked or unknown key still returns whether one exists. */
  async revokeAccessKey(id: string): Promise<boolean> {
    const existing = await this.db
      .prepare('SELECT id FROM access_keys WHERE id = ?')
      .bind(id)
      .first();
    if (!existing) return false;
    await this.db
      .prepare('UPDATE access_keys SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?')
      .bind(new Date().toISOString(), id)
      .run();
    return true;
  }

  /** Only an active key changes; a revoked or unknown one returns undefined and nothing is written. */
  async updateAccessKey(
    id: string,
    changes: { label?: string; secretHash?: string }
  ): Promise<AccessKeySummary | undefined> {
    const existing = await this.findAccessKeyById(id);
    if (!existing || existing.revokedAt !== null) return undefined;
    const label = changes.label ?? existing.label;
    const secretHash = changes.secretHash ?? existing.secretHash;
    await this.db
      .prepare(
        'UPDATE access_keys SET label = ?, secret_hash = ? WHERE id = ? AND revoked_at IS NULL'
      )
      .bind(label, secretHash, id)
      .run();
    return {
      id,
      label,
      role: existing.role,
      scope: existing.scope,
      createdAt: existing.createdAt,
      revokedAt: null
    };
  }

  async countActiveAccessKeys(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM access_keys WHERE revoked_at IS NULL')
      .first<{ n: number }>();
    return Number(row?.n ?? 0);
  }
}

type AccessKeyRow = {
  id: string;
  label: string;
  role: AccessKeyRole;
  secret_hash: string;
  project_id: string | null;
  source_id: string | null;
  created_at: string;
  revoked_at: string | null;
};
