import type { AdminRepository } from '../../../ingest-api/src/storage/repositories.js';
import type {
  AccessKeyRole,
  AccessKeyScope,
  ActionsFilters,
  CampaignsFilters,
  CustomEventsFilters,
  Principal,
  Project,
  QuotaPolicy,
  Source,
  GoalKind,
  GroupingRule
} from '../../../ingest-api/src/domain/types.js';
import { parseAddressList } from '../../../ingest-api/src/ingestion/address-match.js';
import {
  parseGroupingRules,
  MAX_GROUPING_RULES
} from '../../../ingest-api/src/ingestion/grouping-rules.js';
import { isStorablePageKey } from '../../../ingest-api/src/ingestion/page-key.js';
import { parsePageLabels } from '../../../ingest-api/src/ingestion/page-labels.js';
import { parseSiteSpec, renderSpecMarkdown } from '../../../ingest-api/src/spec/site-spec.js';
import { DEFAULT_MAX_PIXEL_PATHS } from '../../../ingest-api/src/ingestion/pixel.js';
import { MAX_GOALS_PER_WEBSITE } from '../storage/goal-reports.js';
import { isMissingSchema } from '../storage/missing-schema.js';
import type { PurgeSummary } from '../storage/purge-deleted.js';
import { resolvePrincipal } from '../auth/principal.js';
import { generateAccessKey } from '../auth/access-keys.js';
import { shouldAuditDenial, type DenialAuditGate } from './denial-audit.js';
import type { RawEventFilter, RawEventsResult } from '../storage/raw-events.js';
import {
  AnalyticsRangeError,
  parseAnalyticsRange
} from '../../../ingest-api/src/analytics/range.js';

export type BackendInfo = {
  workerVersion: string | null;
  schema: {
    applied: number | null;
    expected: number;
    appliedNames: string[];
    status: 'current' | 'behind' | 'ahead' | 'unknown';
  };
  health: { database: 'ok' | 'unavailable'; storage: 'ok' | 'unavailable' };
};

export type RawEventsReader = (options: {
  projectId: string;
  sourceId?: string;
  startUtc: string;
  endUtc: string;
  filter: RawEventFilter;
  limit: number;
}) => Promise<RawEventsResult>;

type Dependencies = {
  readRawEvents?: RawEventsReader;
  repositories: AdminRepository;
  adminSecret: string;
  purgeDeleted?: (dryRun: boolean) => Promise<PurgeSummary>;
  backendInfo?: () => Promise<BackendInfo>;
  /** Decides whether this denied request is recorded; see denial-audit.ts. */
  auditDenial?: DenialAuditGate;
  /** Distinct pixel paths allowed per website; defaults to {@link DEFAULT_MAX_PIXEL_PATHS}. */
  pixelMaxPaths?: number;
};

const safePolicy = (id: string): QuotaPolicy => ({
  id,
  maxRequestBytes: 131072,
  maxEventsPerBatch: 25,
  maxEventsPerToken: 25,
  maxEventsPerSecond: 10,
  maxEventsPerDay: 100,
  maxPropertyCount: 20,
  maxPropertyValueLength: 256,
  retentionDays: 7
});
const unauthorized = () => Response.json({ error: 'unauthorized' }, { status: 401 });
const forbidden = () => Response.json({ error: 'forbidden' }, { status: 403 });
const notFound = () => Response.json({ error: 'not_found' }, { status: 404 });
const invalid = (field?: string) =>
  Response.json({ error: 'invalid_request', ...(field ? { field } : {}) }, { status: 400 });

/**
 * A website as the caller may see it. The excluded addresses are operator configuration: only the
 * admin and website owners get them; an analyst gets how many there are.
 */
function presentSource(source: Source, principal: Principal) {
  const { excludedAddresses = [], ...rest } = source;
  return {
    ...rest,
    excludedAddressCount: excludedAddresses.length,
    ...(principal.role === 'analyst' ? {} : { excludedAddresses })
  };
}

/**
 * Validates the `excludedAddresses` field of a request body. The refusal names the entry's position
 * and the reason, never its text, so addresses do not travel back in error messages.
 */
function excludedAddressesFrom(
  value: unknown
): { ok: true; entries: string[] } | { ok: false; response: Response } {
  const parsed = parseAddressList(value);
  if (parsed.ok) return { ok: true, entries: parsed.entries };
  return {
    ok: false,
    response: Response.json(
      {
        error: 'invalid_request',
        field: 'excludedAddresses',
        reason: parsed.reason,
        ...(parsed.index !== undefined ? { index: parsed.index } : {})
      },
      { status: 400 }
    )
  };
}

/** Validates the `groupingRules` field of a request body; the refusal names the rule's position. */
function groupingRulesFrom(
  value: unknown
): { ok: true; rules: GroupingRule[] } | { ok: false; response: Response } {
  const parsed = parseGroupingRules(value);
  if (parsed.ok) return { ok: true, rules: parsed.rules };
  return {
    ok: false,
    response: Response.json(
      {
        error: 'invalid_request',
        field: 'groupingRules',
        reason: parsed.reason,
        ...(parsed.index !== undefined ? { index: parsed.index } : {}),
        limit: MAX_GROUPING_RULES
      },
      { status: 400 }
    )
  };
}
/** How far back the excluded-hits figures reach. */
const EXCLUDED_HITS_WINDOW_DAYS = 30;

/**
 * A Worker newer than its database (an update that stopped between the migration and the deploy):
 * say what to do, instead of an unhandled error.
 */
const databaseUpdateNeeded = () =>
  Response.json(
    {
      error: 'database_update_needed',
      message: 'The database needs its latest update. Run vizoalica deploy <name> --update.'
    },
    { status: 503 }
  );

/** Runs a read or write that needs a newer schema; a missing table or column becomes a clean 503. */
async function needingSchema(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (isMissingSchema(error)) return databaseUpdateNeeded();
    throw error;
  }
}

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Exact-match filters of the actions report. Anything over the stored limits cannot match. */
function actionsFilters(url: URL): ActionsFilters | undefined {
  const filters: ActionsFilters = {};
  for (const [name, limit] of [
    ['page', 1024],
    ['action', 80]
  ] as const) {
    const value = url.searchParams.get(name);
    if (!value) continue;
    if (value.length > limit || CONTROL_CHARACTERS.test(value)) return undefined;
    filters[name] = value;
  }
  return filters;
}

/** Exact-match filters of the custom events report. */
function customEventsFilters(url: URL): CustomEventsFilters | undefined {
  const filters: CustomEventsFilters = {};
  for (const [name, limit] of [
    ['event', 64],
    ['page', 1024]
  ] as const) {
    const value = url.searchParams.get(name);
    if (!value) continue;
    if (value.length > limit || CONTROL_CHARACTERS.test(value)) return undefined;
    filters[name] = value;
  }
  return filters;
}

const RAW_EVENT_TYPES = ['page_view', 'custom_event', 'action'] as const;
const RAW_EVENT_LIMIT = 100;

/** Exact-match filters of a raw event drill-down; undefined when any value is malformed. */
function rawEventFilter(url: URL): RawEventFilter | undefined {
  const filter: RawEventFilter = {};
  for (const [name, limit] of [
    ['page', 1024],
    ['name', 80],
    ['referrer', 256],
    ['source', 64],
    ['medium', 64],
    ['campaign', 64],
    ['country', 8],
    ['region', 64],
    ['browser', 64],
    ['os', 64],
    ['device', 16],
    ['traffic', 16],
    ['userAgent', 128],
    ['id', 128]
  ] as const) {
    const value = url.searchParams.get(name);
    if (value === null) continue;
    if (!value || value.length > limit || CONTROL_CHARACTERS.test(value)) return undefined;
    filter[name] = value;
  }
  const type = url.searchParams.get('type');
  if (type !== null) {
    if (!(RAW_EVENT_TYPES as readonly string[]).includes(type)) return undefined;
    filter.type = type as RawEventFilter['type'] & string;
  }
  if (url.searchParams.get('rage') === '1') filter.rage = true;
  return filter;
}

/** Exact-match filters of the campaigns report: the cleaned labels are at most 64 characters. */
function campaignsFilters(url: URL): CampaignsFilters | undefined {
  const filters: CampaignsFilters = {};
  for (const name of ['source', 'medium', 'campaign'] as const) {
    const value = url.searchParams.get(name);
    if (value === null) continue;
    // An empty filter is a mistake, not "no filter"; a label that was not set cannot be selected.
    if (!value || [...value].length > 64 || CONTROL_CHARACTERS.test(value)) return undefined;
    filters[name] = value;
  }
  return filters;
}

function origins(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > 10) return undefined;
  const normalized = value.map((origin) => {
    if (typeof origin !== 'string') return undefined;
    try {
      const url = new URL(origin);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === origin
        ? url.origin
        : undefined;
    } catch {
      return undefined;
    }
  });
  return normalized.every(Boolean) && new Set(normalized).size === normalized.length
    ? (normalized as string[])
    : undefined;
}

/** A project id this scope may read or write; `null` for everything. */
function projectInScope(scope: AccessKeyScope, projectId: string): boolean {
  return scope.projectId === null || scope.projectId === projectId;
}
function sourceInScope(scope: AccessKeyScope, projectId: string, sourceId: string): boolean {
  return (
    projectInScope(scope, projectId) && (scope.sourceId === null || scope.sourceId === sourceId)
  );
}

/** Whether this write may proceed; `undefined` means yes. Admin always may. */
function guardProjectWrite(principal: Principal, projectId: string): Response | undefined {
  if (principal.role === 'admin') return undefined;
  if (principal.role === 'analyst') return forbidden();
  return projectInScope(principal.scope, projectId) ? undefined : notFound();
}
function guardSourceWrite(
  principal: Principal,
  projectId: string,
  sourceId: string
): Response | undefined {
  if (principal.role === 'admin') return undefined;
  if (principal.role === 'analyst') return forbidden();
  return sourceInScope(principal.scope, projectId, sourceId) ? undefined : notFound();
}

async function auditDenied(
  dependencies: Dependencies,
  operation: string,
  reasonCode: string,
  extra: { projectId?: string; sourceId?: string; actor?: string | undefined } = {}
) {
  if ((dependencies.auditDenial ?? shouldAuditDenial)())
    await dependencies.repositories.saveAdminAudit({
      operation,
      outcome: 'denied',
      reasonCode,
      ...(extra.projectId ? { projectId: extra.projectId } : {}),
      ...(extra.sourceId ? { sourceId: extra.sourceId } : {}),
      ...(extra.actor ? { actor: extra.actor } : {})
    });
}

function actorOf(principal: Principal): string | undefined {
  return principal.role === 'admin' ? undefined : principal.keyId;
}

export async function handleAdminRequest(
  request: Request,
  dependencies: Dependencies
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/v1/admin/')) return undefined;

  const resolved = await resolvePrincipal(
    request.headers.get('authorization'),
    dependencies.adminSecret,
    dependencies.repositories
  );
  if ('error' in resolved) {
    if (
      resolved.error === 'access_keys_unavailable' &&
      url.pathname.startsWith('/v1/admin/access-keys')
    )
      return Response.json({ error: 'access_keys_unavailable' }, { status: 501 });
    await auditDenied(dependencies, 'admin', 'unauthorized');
    return unauthorized();
  }
  const principal = resolved.principal;
  const actor = actorOf(principal);

  if (request.method === 'GET' && url.pathname === '/v1/admin/whoami') {
    const info = dependencies.backendInfo ? await dependencies.backendInfo() : undefined;
    return Response.json({
      role: principal.role,
      scope: principal.role === 'admin' ? { projectId: null, sourceId: null } : principal.scope,
      keyLabel: principal.role === 'admin' ? null : principal.keyLabel,
      workerVersion: info?.workerVersion ?? null,
      features: { accessKeys: true, versions: true }
    });
  }
  if (request.method === 'GET' && url.pathname === '/v1/admin/backend') {
    if (!dependencies.backendInfo) return notFound();
    return Response.json(await dependencies.backendInfo());
  }

  // Access key management: admin only, whatever the method.
  if (
    url.pathname === '/v1/admin/access-keys' ||
    url.pathname.startsWith('/v1/admin/access-keys/')
  ) {
    if (principal.role !== 'admin') {
      await auditDenied(dependencies, 'access_keys', 'forbidden', { actor });
      return forbidden();
    }
    if (!dependencies.repositories.createAccessKey || !dependencies.repositories.listAccessKeys)
      return Response.json({ error: 'access_keys_unavailable' }, { status: 501 });
    if (
      dependencies.repositories.hasAccessKeysTable &&
      !(await dependencies.repositories.hasAccessKeysTable())
    )
      return Response.json({ error: 'access_keys_unavailable' }, { status: 501 });
    if (request.method === 'GET' && url.pathname === '/v1/admin/access-keys')
      return Response.json(await dependencies.repositories.listAccessKeys());
    if (request.method === 'POST' && url.pathname === '/v1/admin/access-keys') {
      const body = (await request.json().catch(() => undefined)) as
        { label?: unknown; role?: unknown; projectId?: unknown; sourceId?: unknown } | undefined;
      const label = typeof body?.label === 'string' ? body.label.trim() : '';
      const role = body?.role;
      if (
        !label ||
        label.length > 64 ||
        CONTROL_CHARACTERS.test(label) ||
        (role !== 'analyst' && role !== 'owner')
      )
        return invalid();
      const projectId = body?.projectId;
      const sourceId = body?.sourceId;
      if (projectId !== undefined && typeof projectId !== 'string') return invalid('projectId');
      if (sourceId !== undefined && typeof sourceId !== 'string') return invalid('sourceId');
      if (sourceId !== undefined && projectId === undefined) return invalid('sourceId');
      if (projectId !== undefined) {
        const project = await dependencies.repositories
          .listProjects()
          .then((list) => list.find((item) => item.id === projectId && item.status === 'active'));
        if (!project) return notFound();
      }
      if (sourceId !== undefined) {
        const source = await dependencies.repositories.getSource(
          projectId as string,
          sourceId as string
        );
        if (!source || source.status === 'deleted') return notFound();
      }
      if (dependencies.repositories.countActiveAccessKeys) {
        const active = await dependencies.repositories.countActiveAccessKeys();
        if (active >= 200) return Response.json({ error: 'too_many_keys' }, { status: 409 });
      }
      const generated = await generateAccessKey();
      const summary = await dependencies.repositories.createAccessKey({
        id: generated.id,
        label,
        role: role as AccessKeyRole,
        secretHash: generated.secretHash,
        scope: {
          projectId: (projectId as string | undefined) ?? null,
          sourceId: (sourceId as string | undefined) ?? null
        }
      });
      await dependencies.repositories.saveAdminAudit({
        operation: 'issue_access_key',
        outcome: 'allowed',
        reasonCode: 'issued',
        actor: summary.id
      });
      return Response.json({ ...summary, key: generated.key }, { status: 201 });
    }
    const rotate = /^\/v1\/admin\/access-keys\/([^/]+)\/rotate$/.exec(url.pathname);
    if (rotate && request.method === 'POST') {
      const generated = await generateAccessKey(rotate[1]!);
      const summary = await dependencies.repositories.updateAccessKey?.(rotate[1]!, {
        secretHash: generated.secretHash
      });
      if (!summary) return notFound();
      await dependencies.repositories.saveAdminAudit({
        operation: 'rotate_access_key',
        outcome: 'allowed',
        reasonCode: 'rotated',
        actor: summary.id
      });
      return Response.json({ ...summary, key: generated.key });
    }
    const item = /^\/v1\/admin\/access-keys\/([^/]+)$/.exec(url.pathname);
    if (item && request.method === 'PATCH') {
      const body = (await request.json().catch(() => undefined)) as { label?: unknown } | undefined;
      const label = typeof body?.label === 'string' ? body.label.trim() : '';
      if (!label || label.length > 64 || CONTROL_CHARACTERS.test(label)) return invalid();
      const summary = await dependencies.repositories.updateAccessKey?.(item[1]!, { label });
      if (!summary) return notFound();
      await dependencies.repositories.saveAdminAudit({
        operation: 'rename_access_key',
        outcome: 'allowed',
        reasonCode: 'renamed',
        actor: summary.id
      });
      return Response.json(summary);
    }
    if (item && request.method === 'DELETE') {
      const revoked = dependencies.repositories.revokeAccessKey
        ? await dependencies.repositories.revokeAccessKey(item[1]!)
        : false;
      if (!revoked) return notFound();
      await dependencies.repositories.saveAdminAudit({
        operation: 'revoke_access_key',
        outcome: 'allowed',
        reasonCode: 'revoked',
        actor: item[1]!
      });
      return Response.json({ status: 'revoked' });
    }
    return notFound();
  }

  if (request.method === 'GET' && url.pathname === '/v1/admin/projects') {
    const projects = await dependencies.repositories.listProjects();
    const visible =
      principal.role === 'admin'
        ? projects
        : projects.filter((project) => projectInScope(principal.scope, project.id));
    return Response.json(visible);
  }
  if (request.method === 'POST' && url.pathname === '/v1/admin/projects') {
    if (principal.role === 'analyst') {
      await auditDenied(dependencies, 'create_project', 'forbidden', { actor });
      return forbidden();
    }
    if (
      principal.role === 'owner' &&
      (principal.scope.projectId !== null || principal.scope.sourceId !== null)
    ) {
      await auditDenied(dependencies, 'create_project', 'forbidden', { actor });
      return forbidden();
    }
    const body = (await request.json().catch(() => undefined)) as { name?: unknown } | undefined;
    if (
      !body ||
      typeof body.name !== 'string' ||
      body.name.trim().length < 1 ||
      body.name.length > 120
    )
      return invalid();
    const policy = safePolicy(crypto.randomUUID());
    const project: Project = {
      id: crypto.randomUUID(),
      name: body.name.trim(),
      mode: 'production',
      defaultRetentionDays: policy.retentionDays,
      quotaPolicyId: policy.id,
      status: 'active'
    };
    await dependencies.repositories.createQuotaPolicy(policy);
    await dependencies.repositories.createProject(project);
    await dependencies.repositories.saveAdminAudit({
      operation: 'create_project',
      outcome: 'allowed',
      reasonCode: 'created',
      projectId: project.id,
      ...(actor ? { actor } : {})
    });
    return Response.json(project, { status: 201 });
  }
  if (request.method === 'POST' && url.pathname === '/v1/admin/purge-deleted') {
    if (principal.role !== 'admin') {
      await auditDenied(dependencies, 'purge_deleted', 'forbidden', { actor });
      return forbidden();
    }
    if (!dependencies.purgeDeleted) return notFound();
    const body = (await request.json().catch(() => undefined)) as { dryRun?: unknown } | undefined;
    // Irreversible, so the caller must say which mode it wants rather than default into deleting.
    if (!body || typeof body.dryRun !== 'boolean') return invalid();
    const summary = await dependencies.purgeDeleted(body.dryRun);
    // Deliberately carries no project or website id: the purge must leave no trace of them.
    await dependencies.repositories.saveAdminAudit({
      operation: 'purge_deleted',
      outcome: 'allowed',
      reasonCode: summary.dryRun ? 'dry_run' : summary.complete ? 'purged' : 'partial'
    });
    return Response.json(summary);
  }
  const projectItem = /^\/v1\/admin\/projects\/([^/]+)$/.exec(url.pathname);
  if (projectItem && request.method === 'DELETE') {
    const guarded = guardProjectWrite(principal, projectItem[1]!);
    if (guarded) {
      await auditDenied(dependencies, 'delete_project', 'forbidden', {
        projectId: projectItem[1]!,
        actor
      });
      return guarded;
    }
    const deleted = await dependencies.repositories.setProjectStatus(projectItem[1]!, 'deleted');
    await dependencies.repositories.saveAdminAudit({
      operation: 'delete_project',
      outcome: deleted ? 'allowed' : 'denied',
      reasonCode: deleted ? 'deleted' : 'not_found',
      projectId: projectItem[1]!,
      ...(actor ? { actor } : {})
    });
    return deleted ? Response.json({ status: 'deleted' }) : notFound();
  }
  const overviewMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics$/.exec(url.pathname);
  if (overviewMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, overviewMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    // A website-scoped key can only ever see its own website, whatever source_id was asked for.
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const overview = await dependencies.repositories.getAnalyticsOverview?.(
      overviewMatch[1]!,
      sourceId,
      range.startUtc,
      range.endUtc
    );
    return overview
      ? Response.json(overview, { headers: { 'cache-control': 'no-store' } })
      : notFound();
  }
  const actionsMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics\/actions$/.exec(url.pathname);
  if (actionsMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, actionsMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    const filters = actionsFilters(url);
    if (!filters) return invalid();
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    const report = await dependencies.repositories.getActionsReport?.(
      actionsMatch[1]!,
      sourceId,
      range.startUtc,
      range.endUtc,
      filters
    );
    return report
      ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
      : notFound();
  }
  const customEventsMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics\/custom-events$/.exec(
    url.pathname
  );
  if (customEventsMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, customEventsMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    const filters = customEventsFilters(url);
    if (!filters) return invalid();
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    const report = await dependencies.repositories.getCustomEventsReport?.(
      customEventsMatch[1]!,
      sourceId,
      range.startUtc,
      range.endUtc,
      filters
    );
    return report
      ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
      : notFound();
  }
  const rawEventsMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics\/raw-events$/.exec(
    url.pathname
  );
  if (rawEventsMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, rawEventsMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    const filter = rawEventFilter(url);
    if (!filter) return invalid();
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    if (!dependencies.readRawEvents) return notFound();
    const result = await dependencies.readRawEvents({
      projectId: rawEventsMatch[1]!,
      ...(sourceId ? { sourceId } : {}),
      startUtc: range.startUtc,
      endUtc: range.endUtc,
      filter,
      limit: filter.id ? 1 : RAW_EVENT_LIMIT
    });
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  }
  const campaignsMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics\/campaigns$/.exec(
    url.pathname
  );
  if (campaignsMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, campaignsMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    const filters = campaignsFilters(url);
    if (!filters) return invalid();
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    return needingSchema(async () => {
      const report = await dependencies.repositories.getCampaignsReport?.(
        campaignsMatch[1]!,
        sourceId,
        range.startUtc,
        range.endUtc,
        filters
      );
      return report
        ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const rageMatch = /^\/v1\/admin\/projects\/([^/]+)\/analytics\/rage-clicks$/.exec(url.pathname);
  if (rageMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, rageMatch[1]!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    const filters = actionsFilters(url);
    if (!filters) return invalid();
    if (
      principal.role !== 'admin' &&
      principal.scope.sourceId !== null &&
      url.searchParams.get('source_id') &&
      url.searchParams.get('source_id') !== principal.scope.sourceId
    )
      return notFound();
    const sourceId =
      principal.role !== 'admin' && principal.scope.sourceId !== null
        ? principal.scope.sourceId
        : (url.searchParams.get('source_id') ?? undefined);
    return needingSchema(async () => {
      const report = await dependencies.repositories.getRageClicksReport?.(
        rageMatch[1]!,
        sourceId,
        range.startUtc,
        range.endUtc,
        filters
      );
      return report
        ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const sourceMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources$/.exec(url.pathname);
  if (sourceMatch && request.method === 'GET') {
    if (principal.role !== 'admin' && !projectInScope(principal.scope, sourceMatch[1]!))
      return notFound();
    const sources = await dependencies.repositories.listSources(sourceMatch[1]!);
    const visible =
      principal.role === 'admin' || principal.scope.sourceId === null
        ? sources
        : sources.filter((source) => source.id === principal.scope.sourceId);
    return Response.json(visible.map((source) => presentSource(source, principal)));
  }
  if (sourceMatch && request.method === 'POST') {
    const projectId = sourceMatch[1]!;
    if (principal.role === 'analyst') {
      await auditDenied(dependencies, 'create_source', 'forbidden', { projectId, actor });
      return forbidden();
    }
    if (
      principal.role === 'owner' &&
      (principal.scope.sourceId !== null || !projectInScope(principal.scope, projectId))
    ) {
      await auditDenied(dependencies, 'create_source', 'forbidden', { projectId, actor });
      return forbidden();
    }
    const body = (await request.json().catch(() => undefined)) as
      | {
          name?: unknown;
          allowedOrigins?: unknown;
          origins?: unknown;
          tokenRequired?: unknown;
          excludedAddresses?: unknown;
          pixelEnabled?: unknown;
          regionsEnabled?: unknown;
          groupingRules?: unknown;
        }
      | undefined;
    const excluded =
      body?.excludedAddresses === undefined
        ? undefined
        : excludedAddressesFrom(body.excludedAddresses);
    if (excluded && !excluded.ok) return excluded.response;
    const grouping =
      body?.groupingRules === undefined ? undefined : groupingRulesFrom(body.groupingRules);
    if (grouping && !grouping.ok) return grouping.response;
    const allowedOrigins = body && origins(body.allowedOrigins ?? body.origins);
    if (
      !allowedOrigins ||
      (body.tokenRequired !== undefined && typeof body.tokenRequired !== 'boolean') ||
      (body.pixelEnabled !== undefined && typeof body.pixelEnabled !== 'boolean') ||
      (body.regionsEnabled !== undefined && typeof body.regionsEnabled !== 'boolean') ||
      typeof body?.name !== 'string' ||
      body.name.trim().length < 1 ||
      body.name.length > 120 ||
      !(await dependencies.repositories.listProjects()).some((project) => project.id === projectId)
    )
      return invalid();
    const policy = safePolicy(crypto.randomUUID());
    const source: Source = {
      id: crypto.randomUUID(),
      projectId,
      name: body.name.trim(),
      publicSourceKey: crypto.randomUUID(),
      allowedOrigins,
      status: 'active',
      quotaPolicyId: policy.id,
      // A client that does not say keeps the earlier behaviour: tokens required.
      tokenRequired: body.tokenRequired !== false,
      ...(excluded?.ok && excluded.entries.length ? { excludedAddresses: excluded.entries } : {}),
      ...(body.pixelEnabled === true ? { pixelEnabled: true } : {}),
      ...(body.regionsEnabled === true ? { regionsEnabled: true } : {}),
      ...(grouping?.ok && grouping.rules.length ? { groupingRules: grouping.rules } : {})
    };
    await dependencies.repositories.createQuotaPolicy(policy);
    try {
      await dependencies.repositories.createSource(source);
    } catch (error) {
      if (
        (source.excludedAddresses?.length ||
          source.pixelEnabled ||
          source.regionsEnabled ||
          source.groupingRules?.length) &&
        isMissingSchema(error)
      )
        return databaseUpdateNeeded();
      throw error;
    }
    await dependencies.repositories.saveAdminAudit({
      operation: 'create_source',
      outcome: 'allowed',
      reasonCode: 'created',
      projectId,
      sourceId: source.id,
      ...(actor ? { actor } : {})
    });
    return Response.json(presentSource(source, principal), { status: 201 });
  }
  const disableMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+):disable$/.exec(
    url.pathname
  );
  if (disableMatch && request.method === 'POST') {
    const guarded = guardSourceWrite(principal, disableMatch[1]!, disableMatch[2]!);
    if (guarded) {
      await auditDenied(dependencies, 'disable_source', 'forbidden', {
        projectId: disableMatch[1]!,
        sourceId: disableMatch[2]!,
        actor
      });
      return guarded;
    }
    const disabled = await dependencies.repositories.setSourceStatus(
      disableMatch[1]!,
      disableMatch[2]!,
      'disabled'
    );
    await dependencies.repositories.saveAdminAudit({
      operation: 'disable_source',
      outcome: disabled ? 'allowed' : 'denied',
      reasonCode: disabled ? 'disabled' : 'not_found',
      projectId: disableMatch[1]!,
      sourceId: disableMatch[2]!,
      ...(actor ? { actor } : {})
    });
    return disabled ? Response.json({ status: 'disabled' }) : notFound();
  }
  const item = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)$/.exec(url.pathname);
  if (item && request.method === 'PATCH') {
    const guarded = guardSourceWrite(principal, item[1]!, item[2]!);
    if (guarded) {
      await auditDenied(dependencies, 'update_source', 'forbidden', {
        projectId: item[1]!,
        sourceId: item[2]!,
        actor
      });
      return guarded;
    }
    const body = (await request.json().catch(() => undefined)) as
      | {
          name?: unknown;
          allowedOrigins?: unknown;
          origins?: unknown;
          status?: unknown;
          tokenRequired?: unknown;
          excludedAddresses?: unknown;
          pixelEnabled?: unknown;
          regionsEnabled?: unknown;
          groupingRules?: unknown;
        }
      | undefined;
    const excluded =
      body?.excludedAddresses === undefined
        ? undefined
        : excludedAddressesFrom(body.excludedAddresses);
    if (excluded && !excluded.ok) return excluded.response;
    const grouping =
      body?.groupingRules === undefined ? undefined : groupingRulesFrom(body.groupingRules);
    if (grouping && !grouping.ok) return grouping.response;
    const allowedOrigins =
      body && body.allowedOrigins !== undefined
        ? origins(body.allowedOrigins)
        : body && body.origins !== undefined
          ? origins(body.origins)
          : undefined;
    const name = typeof body?.name === 'string' ? body.name.trim() : undefined;
    const status =
      body?.status === 'active' || body?.status === 'disabled' ? body.status : undefined;
    const tokenRequired = typeof body?.tokenRequired === 'boolean' ? body.tokenRequired : undefined;
    const pixelEnabled = typeof body?.pixelEnabled === 'boolean' ? body.pixelEnabled : undefined;
    const regionsEnabled =
      typeof body?.regionsEnabled === 'boolean' ? body.regionsEnabled : undefined;
    const valid =
      !!body &&
      (name !== undefined ||
        allowedOrigins !== undefined ||
        status !== undefined ||
        tokenRequired !== undefined ||
        pixelEnabled !== undefined ||
        regionsEnabled !== undefined ||
        grouping !== undefined ||
        excluded !== undefined) &&
      (body.tokenRequired === undefined || tokenRequired !== undefined) &&
      (body.pixelEnabled === undefined || pixelEnabled !== undefined) &&
      (body.regionsEnabled === undefined || regionsEnabled !== undefined) &&
      (body.name === undefined || (name !== undefined && name.length > 0 && name.length <= 120)) &&
      ((body.allowedOrigins === undefined && body.origins === undefined) ||
        allowedOrigins !== undefined) &&
      (body.status === undefined || status !== undefined);
    let source;
    try {
      source = valid
        ? await dependencies.repositories.updateSource(item[1]!, item[2]!, {
            ...(name !== undefined ? { name } : {}),
            ...(allowedOrigins !== undefined ? { allowedOrigins } : {}),
            ...(status !== undefined ? { status } : {}),
            ...(tokenRequired !== undefined ? { tokenRequired } : {}),
            ...(pixelEnabled !== undefined ? { pixelEnabled } : {}),
            ...(regionsEnabled !== undefined ? { regionsEnabled } : {}),
            ...(excluded?.ok ? { excludedAddresses: excluded.entries } : {}),
            ...(grouping?.ok ? { groupingRules: grouping.rules } : {})
          })
        : undefined;
    } catch (error) {
      // Only these fields can need a newer column, so only a request that carries one is told so.
      if (
        (excluded?.ok ||
          grouping?.ok ||
          pixelEnabled !== undefined ||
          regionsEnabled !== undefined) &&
        isMissingSchema(error)
      )
        return databaseUpdateNeeded();
      throw error;
    }
    if (!source) return invalid();
    await dependencies.repositories.saveAdminAudit({
      operation: 'update_source',
      outcome: 'allowed',
      reasonCode: 'updated',
      projectId: item[1]!,
      sourceId: item[2]!,
      ...(actor ? { actor } : {})
    });
    return Response.json(presentSource(source, principal));
  }
  if (item && request.method === 'DELETE') {
    const guarded = guardSourceWrite(principal, item[1]!, item[2]!);
    if (guarded) {
      await auditDenied(dependencies, 'delete_source', 'forbidden', {
        projectId: item[1]!,
        sourceId: item[2]!,
        actor
      });
      return guarded;
    }
    const deleted = await dependencies.repositories.setSourceStatus(item[1]!, item[2]!, 'deleted');
    await dependencies.repositories.saveAdminAudit({
      operation: 'delete_source',
      outcome: deleted ? 'allowed' : 'denied',
      reasonCode: deleted ? 'deleted' : 'not_found',
      projectId: item[1]!,
      sourceId: item[2]!,
      ...(actor ? { actor } : {})
    });
    return deleted ? Response.json({ status: 'deleted' }) : notFound();
  }
  const snippet = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/snippet$/.exec(url.pathname);
  if (snippet && request.method === 'GET') {
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, snippet[1]!, snippet[2]!))
      return notFound();
    const source = await dependencies.repositories.getSource(snippet[1]!, snippet[2]!);
    return source
      ? Response.json({
          publicSourceKey: source.publicSourceKey,
          allowedOrigins: source.allowedOrigins,
          tokenRequired: source.tokenRequired !== false,
          tokenIssuer: source.tokenRequired === false ? 'none' : 'website-owned'
        })
      : notFound();
  }
  const status = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/status$/.exec(url.pathname);
  if (status && request.method === 'GET') {
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, status[1]!, status[2]!))
      return notFound();
    const source = await dependencies.repositories.getSource(status[1]!, status[2]!);
    if (!source) return notFound();
    // A database that predates the counter (or one that is briefly unavailable) leaves the figure
    // out rather than failing the whole status.
    const excludedHits = await dependencies.repositories
      .getExcludedHits?.(status[1]!, status[2]!, EXCLUDED_HITS_WINDOW_DAYS)
      .catch(() => undefined);
    // The pixel's distinct paths against the cap, only for a website that has the pixel on.
    const pixelMax = dependencies.pixelMaxPaths ?? DEFAULT_MAX_PIXEL_PATHS;
    const pixelUsage = source.pixelEnabled
      ? await dependencies.repositories.getPixelPathUsage?.(source.id).catch(() => undefined)
      : undefined;
    return Response.json({
      sourceId: source.id,
      collection: source.status === 'active' ? 'healthy' : 'disabled',
      aggregation: 'available',
      configuration: source.allowedOrigins.length ? 'healthy' : 'attention',
      dataAccess: 'available',
      excludedAddressCount: source.excludedAddresses?.length ?? 0,
      ...(excludedHits ? { excludedHits30d: excludedHits.total } : {}),
      ...(pixelUsage
        ? {
            pixelPaths: {
              count: pixelUsage.count,
              max: pixelMax,
              capReached: pixelUsage.count >= pixelMax
            }
          }
        : {})
    });
  }
  const excludedHitsMatch =
    /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/excluded-hits$/.exec(url.pathname);
  if (excludedHitsMatch && request.method === 'GET') {
    if (
      principal.role !== 'admin' &&
      !sourceInScope(principal.scope, excludedHitsMatch[1]!, excludedHitsMatch[2]!)
    )
      return notFound();
    return needingSchema(async () => {
      const hits = await dependencies.repositories.getExcludedHits?.(
        excludedHitsMatch[1]!,
        excludedHitsMatch[2]!,
        EXCLUDED_HITS_WINDOW_DAYS
      );
      return hits ? Response.json(hits, { headers: { 'cache-control': 'no-store' } }) : notFound();
    });
  }
  const goalsReportMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/goals\/report$/.exec(
    url.pathname
  );
  if (goalsReportMatch && request.method === 'GET') {
    const [, projectId, sourceId] = goalsReportMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    return needingSchema(async () => {
      const report = await dependencies.repositories.getGoalsReport?.(
        projectId!,
        sourceId!,
        range.startUtc,
        range.endUtc
      );
      return report
        ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const funnelsReportMatch =
    /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/funnels\/report$/.exec(url.pathname);
  if (funnelsReportMatch && request.method === 'GET') {
    const [, projectId, sourceId] = funnelsReportMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    return needingSchema(async () => {
      const report = await dependencies.repositories.getFunnelsReport?.(
        projectId!,
        sourceId!,
        range.startUtc,
        range.endUtc
      );
      return report
        ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const regionsReportMatch =
    /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/regions\/report$/.exec(url.pathname);
  if (regionsReportMatch && request.method === 'GET') {
    const [, projectId, sourceId] = regionsReportMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    return needingSchema(async () => {
      const report = await dependencies.repositories.getRegionsReport?.(
        projectId!,
        sourceId!,
        range.startUtc,
        range.endUtc
      );
      return report
        ? Response.json(report, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const goalsMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/goals$/.exec(url.pathname);
  if (goalsMatch && request.method === 'GET') {
    if (
      principal.role !== 'admin' &&
      !sourceInScope(principal.scope, goalsMatch[1]!, goalsMatch[2]!)
    )
      return notFound();
    return needingSchema(async () => {
      const goals = await dependencies.repositories.listGoals?.(goalsMatch[1]!, goalsMatch[2]!);
      return goals
        ? Response.json(goals, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  if (goalsMatch && request.method === 'POST') {
    const [, projectId, sourceId] = goalsMatch;
    const guarded = guardSourceWrite(principal, projectId!, sourceId!);
    if (guarded) {
      await auditDenied(dependencies, 'create_goal', 'forbidden', {
        projectId: projectId!,
        sourceId: sourceId!,
        actor
      });
      return guarded;
    }
    const body = (await request.json().catch(() => undefined)) as
      { name?: unknown; kind?: unknown; target?: unknown } | undefined;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const target = typeof body?.target === 'string' ? body.target.trim() : '';
    const kind = body?.kind;
    if (
      !name ||
      name.length > 80 ||
      CONTROL_CHARACTERS.test(name) ||
      (kind !== 'page' && kind !== 'action' && kind !== 'event') ||
      !target ||
      target.length > (kind === 'page' ? 512 : 80) ||
      CONTROL_CHARACTERS.test(target) ||
      (kind === 'page' &&
        (!target.startsWith('/') || /[?]/.test(target) || !isStorablePageKey(target)))
    )
      return invalid();
    return needingSchema(async () => {
      const source = await dependencies.repositories.getSource(projectId!, sourceId!);
      if (!source || source.status === 'deleted' || !dependencies.repositories.createGoal)
        return notFound();
      const goal = {
        id: crypto.randomUUID(),
        projectId: projectId!,
        sourceId: sourceId!,
        name,
        kind: kind as GoalKind,
        target,
        createdAt: new Date().toISOString()
      };
      const added = await dependencies.repositories.createGoal(goal, MAX_GOALS_PER_WEBSITE);
      if (!added)
        return Response.json(
          {
            error: 'invalid_request',
            field: 'goals',
            reason: 'too_many',
            limit: MAX_GOALS_PER_WEBSITE
          },
          { status: 400 }
        );
      await dependencies.repositories.saveAdminAudit({
        operation: 'create_goal',
        outcome: 'allowed',
        reasonCode: 'created',
        projectId: projectId!,
        sourceId: sourceId!,
        ...(actor ? { actor } : {})
      });
      return Response.json(goal, { status: 201 });
    });
  }
  const goalMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/goals\/([^/]+)$/.exec(
    url.pathname
  );
  if (goalMatch && request.method === 'DELETE') {
    const [, projectId, sourceId, goalId] = goalMatch;
    const guarded = guardSourceWrite(principal, projectId!, sourceId!);
    if (guarded) {
      await auditDenied(dependencies, 'delete_goal', 'forbidden', {
        projectId: projectId!,
        sourceId: sourceId!,
        actor
      });
      return guarded;
    }
    return needingSchema(async () => {
      const deleted = await dependencies.repositories.deleteGoal?.(projectId!, sourceId!, goalId!);
      await dependencies.repositories.saveAdminAudit({
        operation: 'delete_goal',
        outcome: deleted ? 'allowed' : 'denied',
        reasonCode: deleted ? 'deleted' : 'not_found',
        projectId: projectId!,
        sourceId: sourceId!,
        ...(actor ? { actor } : {})
      });
      return deleted ? Response.json({ status: 'deleted' }) : notFound();
    });
  }
  const labelsMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/labels$/.exec(
    url.pathname
  );
  if (labelsMatch && request.method === 'GET') {
    const [, projectId, sourceId] = labelsMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    return needingSchema(async () => {
      const labels = await dependencies.repositories.listPageLabels?.(projectId!, sourceId!);
      return labels
        ? Response.json(labels, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  if (labelsMatch && request.method === 'PUT') {
    const [, projectId, sourceId] = labelsMatch;
    const guarded = guardSourceWrite(principal, projectId!, sourceId!);
    if (guarded) {
      await auditDenied(dependencies, 'update_labels', 'forbidden', {
        projectId: projectId!,
        sourceId: sourceId!,
        actor
      });
      return guarded;
    }
    const body = (await request.json().catch(() => undefined)) as { labels?: unknown } | undefined;
    const parsed = parsePageLabels(body?.labels);
    if (!parsed.ok) return invalid('labels');
    return needingSchema(async () => {
      const source = await dependencies.repositories.getSource(projectId!, sourceId!);
      if (!source || source.status === 'deleted' || !dependencies.repositories.replacePageLabels)
        return notFound();
      await dependencies.repositories.replacePageLabels(
        projectId!,
        sourceId!,
        parsed.labels,
        new Date().toISOString()
      );
      await dependencies.repositories.saveAdminAudit({
        operation: 'update_labels',
        outcome: 'allowed',
        reasonCode: 'updated',
        projectId: projectId!,
        sourceId: sourceId!,
        ...(actor ? { actor } : {})
      });
      return Response.json(parsed.labels);
    });
  }
  const specMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/spec$/.exec(url.pathname);
  if (specMatch && request.method === 'GET') {
    const [, projectId, sourceId] = specMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    return needingSchema(async () => {
      if (!dependencies.repositories.getSiteSpec) return notFound();
      const stored = await dependencies.repositories.getSiteSpec(projectId!, sourceId!);
      if (!stored)
        return Response.json({ version: 0 }, { headers: { 'cache-control': 'no-store' } });
      return Response.json(
        {
          version: stored.version,
          contentHash: stored.contentHash,
          spec: JSON.parse(stored.specJson),
          renderedMd: stored.renderedMd,
          appliedAt: stored.appliedAt,
          appliedBy: stored.appliedBy
        },
        { headers: { 'cache-control': 'no-store' } }
      );
    });
  }
  if (specMatch && request.method === 'PUT') {
    const [, projectId, sourceId] = specMatch;
    const guarded = guardSourceWrite(principal, projectId!, sourceId!);
    if (guarded) {
      await auditDenied(dependencies, 'update_spec', 'forbidden', {
        projectId: projectId!,
        sourceId: sourceId!,
        actor
      });
      return guarded;
    }
    const body = (await request.json().catch(() => undefined)) as
      { spec?: unknown; baseVersion?: unknown } | undefined;
    const baseVersion = body?.baseVersion;
    if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion) || baseVersion < 0)
      return invalid('baseVersion');
    const parsed = parseSiteSpec(JSON.stringify(body?.spec ?? null));
    if (!parsed.ok)
      return Response.json(
        { error: 'invalid_request', field: 'spec', errors: parsed.errors.slice(0, 50) },
        { status: 400 }
      );
    return needingSchema(async () => {
      const source = await dependencies.repositories.getSource(projectId!, sourceId!);
      if (!source || source.status === 'deleted' || !dependencies.repositories.putSiteSpec)
        return notFound();
      const specJson = JSON.stringify(parsed.spec);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(specJson));
      const contentHash = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      const version = await dependencies.repositories.putSiteSpec(
        projectId!,
        sourceId!,
        {
          contentHash,
          specJson,
          renderedMd: renderSpecMarkdown(parsed.spec),
          appliedAt: new Date().toISOString(),
          appliedBy: actor ?? ''
        },
        baseVersion
      );
      await dependencies.repositories.saveAdminAudit({
        operation: 'update_spec',
        outcome: version ? 'allowed' : 'denied',
        reasonCode: version ? 'updated' : 'version_conflict',
        projectId: projectId!,
        sourceId: sourceId!,
        ...(actor ? { actor } : {})
      });
      if (!version) {
        const current = await dependencies.repositories.getSiteSpec?.(projectId!, sourceId!);
        return Response.json(
          { error: 'version_conflict', currentVersion: current?.version ?? 0 },
          { status: 409 }
        );
      }
      return Response.json({ version, contentHash });
    });
  }
  const inventoryMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/inventory$/.exec(
    url.pathname
  );
  if (inventoryMatch && request.method === 'GET') {
    const [, projectId, sourceId] = inventoryMatch;
    if (principal.role !== 'admin' && !sourceInScope(principal.scope, projectId!, sourceId!))
      return notFound();
    let range;
    try {
      range = parseAnalyticsRange(url.searchParams.get('start'), url.searchParams.get('end'));
    } catch (error) {
      if (error instanceof AnalyticsRangeError)
        return Response.json(
          { error: error.code, field: error.field, message: error.message },
          { status: 400 }
        );
      return invalid();
    }
    return needingSchema(async () => {
      const inventory = await dependencies.repositories.getSetupInventory?.(
        projectId!,
        sourceId!,
        range.startUtc,
        range.endUtc
      );
      return inventory
        ? Response.json(inventory, { headers: { 'cache-control': 'no-store' } })
        : notFound();
    });
  }
  const analyticsMatch = /^\/v1\/admin\/projects\/([^/]+)\/sources\/([^/]+)\/analytics$/.exec(
    url.pathname
  );
  if (analyticsMatch && request.method === 'GET') {
    if (
      principal.role !== 'admin' &&
      !sourceInScope(principal.scope, analyticsMatch[1]!, analyticsMatch[2]!)
    )
      return notFound();
    const window = url.searchParams.get('window');
    if (window !== '24h' && window !== '7d' && window !== '30d') return invalid();
    const summary = await dependencies.repositories.getAnalyticsSummary?.(
      analyticsMatch[1]!,
      analyticsMatch[2]!,
      window
    );
    return summary ? Response.json(summary) : notFound();
  }
  return notFound();
}
