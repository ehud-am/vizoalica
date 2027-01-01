export type Project = {
  id: string;
  name: string;
  websiteCount?: number;
  status?: 'active' | 'deleted';
};
export type Website = {
  id: string;
  projectId: string;
  name: string;
  publicSourceKey: string;
  allowedOrigins: string[];
  status: 'active' | 'disabled' | 'deleted';
  /** False for a static website (one script tag); absent from an older backend, meaning true. */
  tokenRequired?: boolean;
  /** Addresses and ranges this website drops. Only the admin and owners receive them. */
  excludedAddresses?: string[];
  /** How many there are; absent from an older backend. */
  excludedAddressCount?: number;
  /** Rules that rename page keys as events arrive; absent from an older backend. */
  groupingRules?: GroupingRule[];
  /** Whether the no-JavaScript pixel counts views for this website; absent from an older backend. */
  pixelEnabled?: boolean;
  regionsEnabled?: boolean;
};
export type ExcludedHits = {
  /** Events dropped in the window. */
  total: number;
  /** Only days with hits, newest first. */
  days: Array<{ day: string; count: number }>;
  windowDays: number;
};
export type DynamicConfigV1 = {
  version: 1;
  src: string;
  'data-endpoint': string;
  'data-source': string;
  'data-project'?: string;
  'data-token-url'?: string;
  'data-consent'?: 'analytics-granted' | 'analytics-denied' | 'unknown';
};
export type StaticInstallation = {
  id: 'static';
  /** The recommended embed: what is unique to the website; the rest is defaulted. */
  snippet: string;
  /** The same embed with every default written out. Absent from an older local API. */
  customize?: string;
  /** The defaults the short embed leaves out. Absent from an older local API. */
  defaults?: Record<string, string>;
};
export type CloudflareGuidance = {
  workflowUrl: string;
  repoVariables: Record<string, string>;
  /** The same settings as separate variables. Absent from an older local API. */
  expandedRepoVariables?: Record<string, string>;
  /** Optional variables left out because they have a default. */
  defaults?: Record<string, string>;
  /** How many values are added in total. */
  summary?: { publicValues: number; secrets: number };
  /** One command that prints the Cloudflare account ID and Pages projects. */
  accountLookupCommand?: string;
  accountSpecificVariables: string[];
  repoSecretNames: string[];
  workflowDownloadCommand: string;
  setupCommands: string[];
  warnings: string[];
};
export type DynamicInstallation = {
  id: 'dynamic';
  snippet: string;
  configUrl: '/vizoalica/config.json';
  config: DynamicConfigV1;
  cloudflare: CloudflareGuidance;
};
export type Integration = {
  projectId: string;
  sourceId: string;
  publicSourceKey: string;
  allowedOrigins: string[];
  modes: [StaticInstallation, DynamicInstallation];
  /** Absent from an older local API; treat as true. */
  tokenRequired?: boolean;
  /** The one-tag install for a static website; absent from an older local API. */
  scriptTag?: { snippet: string; sdkUrl: string };
  privateSetup: { tokenIssuer: 'website-owned'; tokenSecretRequired: true };
  /** Transitional compatibility alias; identical to modes[0].snippet. */
  html?: string;
};
export type InstallCode =
  | 'ok'
  | 'site-unreachable'
  | 'site-redirects'
  | 'sdk-file-missing'
  | 'token-endpoint-missing'
  | 'token-endpoint-rejecting'
  | 'origin-not-allowed'
  | 'config-file-missing'
  | 'tag-missing';
export type Reachability = {
  configEndpointReachable: boolean;
  configEndpointCheckedAt: string;
  configEndpointError: string | null;
  /** The install probes' answer, when the request said which path is being checked. */
  install?: { code: InstallCode; nextAction: string };
};
export type Status = {
  collection: 'healthy' | 'disabled';
  aggregation: 'available' | 'processing' | 'unavailable';
  configuration?: 'healthy' | 'attention';
  dataAccess: 'available' | 'unavailable';
  /** Distinct pixel paths against the cap; only for a website with the pixel on. */
  pixelPaths?: { count: number; max: number; capReached: boolean };
};
export type CountItem = {
  label: string;
  count: number;
  /** Website name, set on page paths when the scope is all websites of a project. */
  website?: string;
};
export type RankedResult = { items: CountItem[]; otherCount: number; total: number };
export type DistributionResult = { items: CountItem[]; total: number };
export type AnalyticsOverview = {
  scope: {
    projectId: string;
    sourceId: string | null;
    label: string;
    identityMode: 'source-local' | 'project-supplied' | 'mixed';
  };
  range: { startUtc: string; endUtc: string; interval: 'hour' | 'day'; timezone: 'UTC' };
  totals: { pageViews: number; uniqueUsers: number };
  trend: Array<{ startUtc: string; pageViews: number; uniqueUsers: number }>;
  rankings: {
    pagePaths: RankedResult;
    countries: RankedResult;
    userAgents: RankedResult;
    referrers: RankedResult;
  };
  distributions: {
    operatingSystems: DistributionResult;
    browsers: DistributionResult;
    devices: DistributionResult;
    traffic: DistributionResult;
  };
  availability: {
    state: 'complete' | 'incomplete' | 'processing' | 'unavailable';
    lastCompletedAt?: string;
    availableFromUtc?: string;
    taxonomyVersions: number[];
  };
};

export type ActionKind = 'button' | 'link' | 'other';
export type ActionReportRow = {
  page: string;
  action: string;
  kind: ActionKind;
  /** Links only: origin plus path. */
  destination?: string;
  count: number;
  visitors: number;
  /** Views of `page` in the same range; 0 when the page has none. */
  pageViews: number;
};
export type ActionTotal = {
  action: string;
  kind: ActionKind;
  count: number;
  visitors: number;
  pages: number;
};
export type ActionsFilters = { page?: string; action?: string };
export type ActionsReport = {
  scope: AnalyticsOverview['scope'];
  range: AnalyticsOverview['range'];
  totals: { actions: number; uniqueUsers: number };
  rows: ActionReportRow[];
  /** What lies beyond `rows`; keeps the totals exact. */
  other: { rows: number; count: number };
  actions: ActionTotal[];
  selection?: { page?: { path: string; views: number; actions: number } };
  availability: AnalyticsOverview['availability'];
};

export type CustomEventsFilters = { event?: string; page?: string };
export type CustomEventsReport = {
  scope: AnalyticsOverview['scope'];
  range: AnalyticsOverview['range'];
  totals: { events: number; uniqueUsers: number };
  events: Array<{ event: string; count: number; visitors: number; pages: number }>;
  /** What lies beyond `events`; keeps the totals exact. */
  other: { events: number; count: number };
  trend: Array<{ startUtc: string; count: number }>;
  pages: Array<{ page: string; count: number; visitors: number }>;
  /** Events of the selection sent without a page, such as by an older SDK. */
  withoutPage: number;
  /** Only when one event is selected. */
  properties: Array<{ key: string; values: Array<{ value: string; count: number }> }>;
  availability: AnalyticsOverview['availability'];
};

export type CampaignsFilters = { source?: string; medium?: string; campaign?: string };
export type CampaignRanking = {
  /** An empty label means the link did not set it. */
  items: Array<{ label: string; count: number; visitors: number }>;
  /** Page views beyond `items`; keeps the totals exact. */
  otherCount: number;
};
export type CampaignsReport = {
  scope: AnalyticsOverview['scope'];
  range: AnalyticsOverview['range'];
  totals: { pageViews: number; uniqueUsers: number; allPageViews: number };
  trend: Array<{ startUtc: string; pageViews: number }>;
  sources: CampaignRanking;
  mediums: CampaignRanking;
  campaigns: CampaignRanking;
  rows: Array<{
    source: string;
    medium: string;
    campaign: string;
    count: number;
    visitors: number;
  }>;
  other: { rows: number; count: number };
  availability: AnalyticsOverview['availability'];
};

export type GroupingRule = { pattern: string; key: string };
export type GoalKind = 'page' | 'action' | 'event';
export type Goal = {
  id: string;
  name: string;
  kind: GoalKind;
  target: string;
  createdAt: string;
};
export type GoalResult = {
  goal: Goal;
  conversions: number;
  /** Null for a page goal: page views are not kept per visitor. */
  visitors: number | null;
  rate: number | null;
  rateBasis: 'visitors' | 'page_views';
  trend: Array<{ startUtc: string; conversions: number }>;
};
export type GoalsReport = {
  scope: { projectId: string; sourceId: string | null; label: string };
  range: { startUtc: string; endUtc: string; interval: 'hour' | 'day' };
  totals: { pageViews: number; visitors: number };
  goals: GoalResult[];
  availability: { state: string; lastCompletedAt?: string };
};

export type FunnelsReport = {
  scope: { projectId: string; sourceId: string | null; label: string };
  range: { startUtc: string; endUtc: string; interval: 'hour' | 'day' };
  hasFunnels: boolean;
  switchedOff: number;
  funnels: Array<{
    id: string;
    name: string;
    priority: 1 | 2 | 3;
    steps: Array<{
      label: string;
      kind: 'page' | 'click' | 'event';
      target: string;
      reached: number;
    }>;
    entered: number;
    completed: number;
    rate: number | null;
    channels: Array<{ channel: string; reached: number[] }>;
  }>;
  availability: { state: string; lastCompletedAt?: string };
};

export type RageClicksReport = {
  scope: AnalyticsOverview['scope'];
  range: AnalyticsOverview['range'];
  /** `clicks` is every click in the range, bursts excluded. */
  totals: { bursts: number; clicks: number };
  trend: Array<{ startUtc: string; bursts: number }>;
  rows: Array<{
    page: string;
    action: string;
    kind: 'button' | 'link' | 'other';
    destination?: string;
    count: number;
    clicks: number;
  }>;
  /** What lies beyond `rows`; keeps the totals exact. */
  other: { rows: number; count: number };
  availability: AnalyticsOverview['availability'];
};

/** What the service said was wrong with one field: its position in a list and why, never its text. */
export type ApiErrorDetail = { field?: string; reason?: string; index?: number };

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly recovery?: string,
    public readonly detail?: ApiErrorDetail
  ) {
    super(
      code === 'access_revoked' || code === 'session_expired'
        ? 'Access expired'
        : code === 'remote_unavailable'
          ? 'Service unavailable'
          : 'Request could not be completed'
    );
  }
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: { accept: 'application/json', ...init?.headers }
  });
  if (!response.ok) {
    const details = (await response.json().catch(() => ({}))) as {
      error?: string;
      recovery?: string;
    } & ApiErrorDetail;
    throw new ApiError(
      details.error ?? 'request_failed',
      response.status,
      details.recovery,
      details.field === undefined
        ? undefined
        : {
            field: details.field,
            ...(details.reason !== undefined ? { reason: details.reason } : {}),
            ...(details.index !== undefined ? { index: details.index } : {})
          }
    );
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
});
export const bootstrapSession = () => request<void>('/api/session', { method: 'POST' });
export const listProjects = () => request<Project[]>('/api/projects');
export const createProject = (name: string) =>
  request<Project>('/api/projects', json('POST', { name }));
export const deleteProject = (projectId: string) =>
  request<{ status: 'deleted'; audit: 'recorded' }>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    json('DELETE')
  );
export const listWebsites = (projectId: string) =>
  request<Website[]>(`/api/projects/${encodeURIComponent(projectId)}/websites`);
export const createWebsite = (
  projectId: string,
  input: {
    name: string;
    allowedOrigins: string[];
    tokenRequired?: boolean;
    excludedAddresses?: string[];
    groupingRules?: GroupingRule[];
  }
) =>
  request<Website>(`/api/projects/${encodeURIComponent(projectId)}/websites`, json('POST', input));
export const updateWebsite = (
  projectId: string,
  websiteId: string,
  input: Partial<
    Pick<
      Website,
      'name' | 'allowedOrigins' | 'status' | 'tokenRequired' | 'pixelEnabled' | 'regionsEnabled'
    >
  > & {
    excludedAddresses?: string[];
    groupingRules?: GroupingRule[];
  }
) =>
  request<Website>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}`,
    json('PATCH', input)
  );
export const deleteWebsite = (projectId: string, websiteId: string) =>
  request<{ status: 'deleted'; audit: 'recorded' }>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}`,
    json('DELETE')
  );
export const getSnippet = (projectId: string, websiteId: string) =>
  request<Integration>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/snippet`
  );
export const getStatus = (projectId: string, websiteId: string) =>
  request<Status>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/status`
  );
export const getExcludedHits = (projectId: string, websiteId: string) =>
  request<ExcludedHits>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/excluded-hits`
  );
export const getReachability = (
  projectId: string,
  websiteId: string,
  installPath?: 'github' | 'snippet' | 'script-tag'
) =>
  request<Reachability>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/reachability${
      installPath ? `?path=${installPath}` : ''
    }`
  );
export const getAnalyticsOverview = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  return request<AnalyticsOverview>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

export const getAnalyticsActions = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: ActionsFilters = {},
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  if (filters.page) query.set('page', filters.page);
  if (filters.action) query.set('action', filters.action);
  return request<ActionsReport>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics/actions?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

export const getAnalyticsCustomEvents = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: CustomEventsFilters = {},
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  if (filters.event) query.set('event', filters.event);
  if (filters.page) query.set('page', filters.page);
  return request<CustomEventsReport>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics/custom-events?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

export interface RawEvent {
  projectId: string;
  sourceId: string;
  trustLevel: string;
  consentState: string;
  receivedAt: string;
  /** The stored CloudEvent, exactly as the website sent it. */
  event: {
    id: string;
    type: string;
    time: string;
    source?: string;
    data?: Record<string, any>;
    [key: string]: unknown;
  };
}

export interface RawEventsResponse {
  events: RawEvent[];
  hasMore: boolean;
  partial: boolean;
}

export type RawEventsFilters = Partial<
  Record<
    | 'type'
    | 'page'
    | 'name'
    | 'referrer'
    | 'source'
    | 'medium'
    | 'campaign'
    | 'rage'
    | 'country'
    | 'region'
    | 'browser'
    | 'os'
    | 'device'
    | 'traffic'
    | 'userAgent'
    | 'id',
    string
  >
>;

/** The events behind a report count, newest first; see the Worker's raw-events route. */
export const getAnalyticsRawEvents = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: RawEventsFilters = {},
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  return request<RawEventsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics/raw-events?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

export const getAnalyticsCampaigns = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  filters: CampaignsFilters = {},
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  if (filters.source) query.set('source', filters.source);
  if (filters.medium) query.set('medium', filters.medium);
  if (filters.campaign) query.set('campaign', filters.campaign);
  return request<CampaignsReport>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics/campaigns?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

export const getAnalyticsRageClicks = (
  projectId: string,
  sourceId: string | undefined,
  startUtc: string,
  endUtc: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  if (sourceId) query.set('source_id', sourceId);
  return request<RageClicksReport>(
    `/api/projects/${encodeURIComponent(projectId)}/analytics/rage-clicks?${query.toString()}`,
    signal ? { signal } : undefined
  );
};

const goalsPath = (projectId: string, websiteId: string) =>
  `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/goals`;
export const getGoalsReport = (
  projectId: string,
  websiteId: string,
  startUtc: string,
  endUtc: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  return request<GoalsReport>(
    `${goalsPath(projectId, websiteId)}/report?${query.toString()}`,
    signal ? { signal } : undefined
  );
};
export interface RegionsReport {
  startUtc: string;
  endUtc: string;
  enabled: boolean;
  topPlaces: number;
  countries: Array<{
    country: string;
    views: number;
    regions: Array<{ region: string; views: number }>;
  }>;
}
export const getRegionsReport = (
  projectId: string,
  websiteId: string,
  startUtc: string,
  endUtc: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  return request<RegionsReport>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/regions/report?${query.toString()}`,
    signal ? { signal } : undefined
  );
};
export const getFunnelsReport = (
  projectId: string,
  websiteId: string,
  startUtc: string,
  endUtc: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ start: startUtc, end: endUtc });
  return request<FunnelsReport>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/funnels/report?${query.toString()}`,
    signal ? { signal } : undefined
  );
};
export const getGoalsList = (projectId: string, websiteId: string) =>
  request<Goal[]>(goalsPath(projectId, websiteId));
export const createGoal = (
  projectId: string,
  websiteId: string,
  input: { name: string; kind: GoalKind; target: string }
) => request<Goal>(goalsPath(projectId, websiteId), json('POST', input));
export const deleteGoal = (projectId: string, websiteId: string, goalId: string) =>
  request<{ status: string }>(
    `${goalsPath(projectId, websiteId)}/${encodeURIComponent(goalId)}`,
    json('DELETE')
  );

export type PageLabel = { key: string; name: string; group: string };
export const getPageLabels = (projectId: string, websiteId: string, signal?: AbortSignal) =>
  request<PageLabel[]>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/labels`,
    signal ? { signal } : undefined
  );

export type Theme = 'light' | 'dark';
export type ThemePreferenceResult = { theme: Theme | null; updatedAt?: string };
export const getThemePreference = () => request<ThemePreferenceResult>('/api/preferences/theme');
export const putThemePreference = (theme: Theme) =>
  request<{ theme: Theme; updatedAt: string }>('/api/preferences/theme', json('PUT', { theme }));

export type ViewRole = 'admin' | 'owner' | 'analyst';
export type ConnectionStatus = 'connected' | 'unreachable' | 'revoked' | 'incompatible';
export type StageId = 'console' | 'backend' | 'website' | 'data';
export type NextAction = { id: string; label: string; href?: string };
export type Stage = {
  id: StageId;
  label: string;
  status: 'done' | 'current' | 'todo' | 'blocked';
  next?: NextAction;
};
export type VersionStatus = {
  status: 'current' | 'update-available' | 'console-older' | 'unknown' | 'unsupported';
  message: string;
  update: 'backend' | 'console' | null;
};
export type SetupState = {
  version: string;
  /** The selected environment. */
  environment: string;
  connection: {
    status: ConnectionStatus;
    workerHost?: string;
    /** The Worker's address, for instructions that name it. */
    workerUrl?: string;
  };
  principal?: {
    role: ViewRole;
    scope: { projectId: string | null; sourceId: string | null };
    keyLabel: string | null;
    features: { accessKeys: boolean; versions: boolean };
  };
  backend?: {
    workerVersion: string | null;
    schema: { applied: number | null; expected: number | null };
    worker: VersionStatus;
    schemaStatus: VersionStatus;
    message: string;
  };
  stages: Stage[];
};
export const getSetupState = () => request<SetupState>('/api/setup/state');

export type EnvironmentProblem = { code: string; message: string };
/** What the console knows about one environment; it never includes a secret. */
export type EnvironmentState = {
  name: string;
  url?: string;
  role?: ViewRole;
  secretSource?: 'file' | 'onecli';
  cloudflare: 'none' | 'file' | 'onecli';
  usable: boolean;
  problems: EnvironmentProblem[];
};
export type EnvironmentsList = {
  file: { status: 'ok' | 'broken'; path: string; reason?: string };
  environments: EnvironmentState[];
  selected: string | null;
};
export const listEnvironments = () => request<EnvironmentsList>('/api/environments');
export const recheckEnvironments = () =>
  request<EnvironmentsList>('/api/environments/recheck', json('POST'));
export const selectEnvironment = (name: string) =>
  request<SetupState>(`/api/environments/${encodeURIComponent(name)}/select`, json('POST'));

export type AccessKeyRole = 'analyst' | 'owner';
export type AccessKeySummary = {
  id: string;
  label: string;
  role: AccessKeyRole;
  scope: { projectId: string | null; sourceId: string | null };
  createdAt: string;
  revokedAt: string | null;
};
export type IssuedAccessKey = AccessKeySummary & { key: string };
export const listAccessKeys = () => request<AccessKeySummary[]>('/api/access-keys');
export const issueAccessKey = (input: {
  label: string;
  role: AccessKeyRole;
  projectId?: string;
  sourceId?: string;
}) => request<IssuedAccessKey>('/api/access-keys', json('POST', input));
export const revokeAccessKey = (id: string) =>
  request<{ status: 'revoked' }>(`/api/access-keys/${encodeURIComponent(id)}`, json('DELETE'));
export const renameAccessKey = (id: string, label: string) =>
  request<AccessKeySummary>(`/api/access-keys/${encodeURIComponent(id)}`, json('PATCH', { label }));
/** A new secret for the same key; the old one stops working at once. The new one is shown once. */
export const rotateAccessKey = (id: string) =>
  request<IssuedAccessKey>(`/api/access-keys/${encodeURIComponent(id)}/rotate`, json('POST'));

export type BackendState = {
  workerVersion: string | null;
  consoleVersion: string;
  schema: { applied: number | null; expected: number | null; appliedNames: string[] };
  worker: VersionStatus;
  schemaStatus: VersionStatus;
  health: { database: 'ok' | 'unavailable'; storage: 'ok' | 'unavailable' } | null;
  featuresAccessKeys: boolean;
};
export const getBackendState = () => request<BackendState>('/api/backend');

export type SiteSpecView = {
  version: number;
  appliedAt?: string;
  appliedBy?: string;
  renderedMd?: string;
};
export const getSiteSpec = (projectId: string, websiteId: string, signal?: AbortSignal) =>
  request<SiteSpecView>(
    `/api/projects/${encodeURIComponent(projectId)}/websites/${encodeURIComponent(websiteId)}/spec`,
    signal ? { signal } : undefined
  );
