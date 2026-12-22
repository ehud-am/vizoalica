/**
 * The site spec: what an AI-driven crawl found out about a website (what it does, its pages, its
 * calls to action, and suggested funnels). A person reviews it; approved funnel steps become goals.
 * Everything here is deterministic: validation, privacy checks, rendering, and goal derivation.
 */

import { isForbiddenPropertyName } from '@vizoalica/privacy';

export const SPEC_FILE = 'spec.json';
export const SPEC_MD_FILE = 'SPEC.md';
export const MAX_GOALS = 20;

export const PAGE_KINDS = [
  'home',
  'landing',
  'product',
  'pricing',
  'content',
  'docs',
  'signup',
  'contact',
  'checkout',
  'legal',
  'other'
] as const;
export const CTA_TYPES = ['link', 'button', 'form'] as const;
export const CTA_INTENTS = [
  'signup',
  'purchase',
  'contact',
  'download',
  'demo',
  'subscribe',
  'login',
  'share',
  'learn_more',
  'other'
] as const;
export const STEP_KINDS = ['page', 'click', 'event'] as const;
export const FLOW_ACTIONS = ['visit', 'enter', 'click', 'submit'] as const;
export const EVENT_PROPERTY_TYPES = ['text', 'number', 'boolean'] as const;

export type PageKind = (typeof PAGE_KINDS)[number];
export type CtaType = (typeof CTA_TYPES)[number];
export type CtaIntent = (typeof CTA_INTENTS)[number];
export type StepKind = (typeof STEP_KINDS)[number];

export type FlowAction = (typeof FLOW_ACTIONS)[number];
export type EventPropertyType = (typeof EVENT_PROPERTY_TYPES)[number];

/** What a crawl was allowed to cover. Recorded so a later crawl can repeat it. */
export type CrawlScope = {
  maxPages: number;
  maxDepth: number;
  /** Path patterns to cover; empty means the whole site. `*` matches any characters. */
  include: string[];
  /** Path patterns to leave out. They win over `include`. */
  exclude: string[];
  /** robots.txt was read and its disallow rules followed. */
  robots: boolean;
  /** sitemap.xml was read to find and rank pages. */
  sitemap: boolean;
};

/** A custom event the site should send for something a crawl cannot observe. */
export type SuggestedEvent = {
  id: string;
  /** Lowercase letters, digits and underscores, 2 to 64 characters, starting with a letter. */
  name: string;
  description: string;
  /** The funnel step this event would measure. */
  funnel: string;
  /** 1-based position of that step. */
  step: number;
  properties: Array<{ name: string; type: EventPropertyType; description: string }>;
  /** Where in the site's code or page the track() call belongs. */
  placement: string;
};

/**
 * An update flow (sign-up, checkout, a settings change) exercised on a test site the person named, with
 * test data only. `approved` is true only after the person approved this flow, and the crawl ran it.
 */
export type SpecFlow = {
  id: string;
  name: string;
  /** The test site the flow ran on (never production unless the person said so). */
  testSite: string;
  approved: boolean;
  /** The funnel this flow feeds, if any. */
  funnel?: string;
  steps: Array<{
    label: string;
    action: FlowAction;
    /** A path for `visit`, the control's visible label otherwise. */
    target: string;
    /** `synthetic` when the step typed made-up test data; the values themselves are never stored. */
    data: 'none' | 'synthetic';
  }>;
  success: { kind: StepKind; target: string; label: string };
  failures: Array<{ label: string; kind: StepKind; target: string }>;
  /** How to remove what the flow created on the test site. */
  cleanup: string;
};

export type SpecPage = { path: string; title: string; kind: PageKind; summary: string };
export type SpecCta = {
  id: string;
  label: string;
  type: CtaType;
  /** The page the control was seen on. */
  page: string;
  /** Where a link goes, as a path on this site; null for a button or form with no visible target. */
  target: string | null;
  intent: CtaIntent;
  /** 1 is a key conversion, 3 is minor. */
  priority: 1 | 2 | 3;
  reason: string;
};
export type FunnelStep = { label: string; kind: StepKind; target: string; cta?: string };
export type SpecFunnel = {
  id: string;
  name: string;
  rationale: string;
  /** 1 is the most important funnel, 3 the least. Orders reports and the written spec; default 2. */
  priority: 1 | 2 | 3;
  /** False keeps the funnel in the spec but does not count it or create goals for it. Default true. */
  track: boolean;
  steps: FunnelStep[];
};

export type SiteSpec = {
  version: 1;
  site: { url: string; name: string; summary: string; audience: string; siteType: string };
  crawl: {
    startedAt: string;
    startUrl: string;
    pagesVisited: number;
    limit: number;
    complete: boolean;
    blocked: Array<{ path: string; reason: string }>;
    skipped: Array<{ path: string; reason: string }>;
    scope?: CrawlScope;
  };
  pages: SpecPage[];
  ctas: SpecCta[];
  funnels: SpecFunnel[];
  events?: SuggestedEvent[];
  flows?: SpecFlow[];
  questions: string[];
};

export type ParsedSpec =
  { ok: true; spec: SiteSpec; warnings: string[] } | { ok: false; errors: string[] };

export const LIMITS = {
  pages: 200,
  ctas: 150,
  funnels: 10,
  steps: 8,
  questions: 10,
  notes: 50,
  patterns: 20,
  events: 20,
  eventProperties: 5,
  flows: 5,
  flowSteps: 12,
  flowFailures: 5
};
const EVENT_NAME = /^[a-z][a-z0-9_]{1,63}$/;
const PROPERTY_NAME = /^[a-z][a-z0-9_]{0,39}$/;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const DIGIT_RUN = /\+?\d[\d\s().-]{7,}\d/g;
const SECRET_LIKE = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A person's contact details or secrets must never be written into a spec. */
export function looksPrivate(text: string): boolean {
  const phoneLike = (text.match(DIGIT_RUN) ?? []).some(
    (run) => run.replace(/\D/g, '').length >= 9 && !/^\d{4}-\d{2}-\d{2}/.test(run)
  );
  return EMAIL.test(text) || phoneLike || SECRET_LIKE.test(text);
}

class Collector {
  readonly errors: string[] = [];
  readonly warnings: string[] = [];
}

function text(
  c: Collector,
  where: string,
  value: unknown,
  max: number,
  options: { optional?: boolean } = {}
): string {
  if (value === undefined || value === null || value === '') {
    if (!options.optional) c.errors.push(`${where}: needed.`);
    return '';
  }
  if (typeof value !== 'string') {
    c.errors.push(`${where}: must be text.`);
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length > max) c.errors.push(`${where}: at most ${max} characters.`);
  else if (CONTROL.test(trimmed)) c.errors.push(`${where}: has control characters.`);
  else if (looksPrivate(trimmed))
    c.errors.push(
      `${where}: looks like an email address, phone number, or secret; remove it (a spec never holds personal data).`
    );
  return trimmed;
}

/** A path on the site: starts with "/", no query, fragment, or address. */
export function isSitePath(value: string): boolean {
  return (
    /^\/[^\s?#]*$/.test(value) &&
    !value.startsWith('//') &&
    value.length <= 200 &&
    !CONTROL.test(value)
  );
}

/** A path segment Vizoalica replaces with `:id` when it stores a page key. */
const ID_LIKE_SEGMENT =
  /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;

function path(c: Collector, where: string, value: unknown): string {
  if (typeof value !== 'string' || !isSitePath(value.trim())) {
    c.errors.push(
      `${where}: must be a path on the site that starts with "/" and has no query string or fragment.`
    );
    return '';
  }
  const trimmed = value.trim();
  if (looksPrivate(trimmed)) c.errors.push(`${where}: looks like personal data or a secret.`);
  return trimmed;
}

function oneOf<T extends string>(
  c: Collector,
  where: string,
  value: unknown,
  allowed: readonly T[]
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value))
    return value as T;
  c.errors.push(`${where}: must be one of ${allowed.join(', ')}.`);
  return allowed[allowed.length - 1]!;
}

function list(c: Collector, where: string, value: unknown, max: number): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    c.errors.push(`${where}: must be a list.`);
    return [];
  }
  if (value.length > max) c.errors.push(`${where}: at most ${max}.`);
  return value.slice(0, max);
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function siteUrl(c: Collector, where: string, value: unknown): string {
  try {
    if (typeof value !== 'string') throw new Error('not text');
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('scheme');
    if (url.username || url.password || url.search || url.hash)
      throw new Error('has credentials, a query, or a fragment');
    return url.origin + (url.pathname === '/' ? '' : url.pathname);
  } catch {
    c.errors.push(
      `${where}: must be the site address (https://example.com) without credentials, query, or fragment.`
    );
    return '';
  }
}

/** A path pattern: starts with "/", `*` matches any characters, no query or fragment. */
export function isPathPattern(value: string): boolean {
  return /^\/[^\s?#]*$/.test(value) && !value.startsWith('//') && value.length <= 120;
}

/** Without `*` a pattern covers that path and everything beneath it (`/blog` covers `/blog/post`). */
export function matchesPattern(pattern: string, sitePath: string): boolean {
  if (!pattern.includes('*')) {
    const base = pattern.replace(/\/+$/, '');
    return base === '' || sitePath === base || sitePath.startsWith(`${base}/`);
  }
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`).test(sitePath);
}

/** Whether the scope lets a crawl cover this path. Exclusions win; no `include` means everything. */
export function inScope(scope: Pick<CrawlScope, 'include' | 'exclude'>, sitePath: string): boolean {
  if (scope.exclude.some((pattern) => matchesPattern(pattern, sitePath))) return false;
  return scope.include.length === 0 || scope.include.some((p) => matchesPattern(p, sitePath));
}

function patterns(c: Collector, where: string, value: unknown): string[] {
  const out: string[] = [];
  for (const [i, item] of list(c, where, value, LIMITS.patterns).entries()) {
    if (typeof item !== 'string' || !isPathPattern(item.trim()) || looksPrivate(item))
      c.errors.push(
        `${where} #${i + 1}: must be a path pattern that starts with "/" (use * as a wildcard), with no query string or fragment.`
      );
    else out.push(item.trim());
  }
  return out;
}

function parseScope(c: Collector, value: unknown): CrawlScope | undefined {
  if (value === undefined) return undefined;
  const raw = record(value);
  const whole = (key: 'maxPages' | 'maxDepth', min: number, max: number): number => {
    const n = raw[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
      c.errors.push(`crawl.scope.${key}: a whole number from ${min} to ${max}.`);
      return min;
    }
    return n;
  };
  for (const key of ['robots', 'sitemap'] as const)
    if (typeof raw[key] !== 'boolean') c.errors.push(`crawl.scope.${key}: true or false.`);
  return {
    maxPages: whole('maxPages', 1, 200),
    maxDepth: whole('maxDepth', 0, 10),
    include: patterns(c, 'crawl.scope.include', raw.include),
    exclude: patterns(c, 'crawl.scope.exclude', raw.exclude),
    robots: raw.robots === true,
    sitemap: raw.sitemap === true
  };
}

function parseEvents(
  c: Collector,
  value: unknown,
  funnels: readonly SpecFunnel[]
): SuggestedEvent[] {
  const out: SuggestedEvent[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const [i, item] of list(c, 'events', value, LIMITS.events).entries()) {
    const entry = record(item);
    const where = `events #${i + 1}`;
    const id = typeof entry.id === 'string' && ID.test(entry.id) ? entry.id : '';
    if (!id) c.errors.push(`${where} id: lowercase letters, digits and dashes, up to 40.`);
    if (ids.has(id)) c.errors.push(`${where}: id ${id} is used twice.`);
    ids.add(id);
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!EVENT_NAME.test(name))
      c.errors.push(
        `${where} name: lowercase letters, digits and underscores, starting with a letter, 2 to 64 characters.`
      );
    if (names.has(name)) c.errors.push(`${where}: event name ${name} is used twice.`);
    names.add(name);
    const funnel = typeof entry.funnel === 'string' ? entry.funnel : '';
    const target = funnels.find((f) => f.id === funnel);
    if (!target) c.errors.push(`${where} funnel: ${funnel || 'needed'} is not in funnels.`);
    const step = entry.step;
    if (typeof step !== 'number' || !Number.isInteger(step) || step < 1)
      c.errors.push(`${where} step: the 1-based number of the funnel step it measures.`);
    else if (target && step > target.steps.length)
      c.errors.push(`${where} step: funnel ${funnel} has ${target.steps.length} steps.`);
    else if (target) {
      const linked = target.steps[step - 1]!;
      if (linked.kind !== 'event' || linked.target !== name)
        c.warnings.push(
          `${where}: funnel ${funnel} step ${step} is not the event ${name}; add an event step so it is counted.`
        );
    }
    const properties: SuggestedEvent['properties'] = [];
    for (const [j, propItem] of list(
      c,
      `${where} properties`,
      entry.properties,
      LIMITS.eventProperties
    ).entries()) {
      const prop = record(propItem);
      const at = `${where} property ${j + 1}`;
      const propName = typeof prop.name === 'string' ? prop.name.trim() : '';
      if (!PROPERTY_NAME.test(propName))
        c.errors.push(`${at} name: lowercase letters, digits and underscores, up to 40.`);
      else if (isForbiddenPropertyName(propName))
        c.errors.push(
          `${at} name: ${propName} looks like personal data or a secret and would be rejected; leave it out.`
        );
      properties.push({
        name: propName,
        type: oneOf(c, `${at} type`, prop.type, EVENT_PROPERTY_TYPES),
        description: text(c, `${at} description`, prop.description, 120)
      });
    }
    out.push({
      id,
      name,
      description: text(c, `${where} description`, entry.description, 200),
      funnel,
      step: typeof step === 'number' ? step : 0,
      properties,
      placement: text(c, `${where} placement`, entry.placement, 200)
    });
  }
  return out;
}

function flowTarget(c: Collector, where: string, kind: StepKind, value: unknown): string {
  return kind === 'page' ? path(c, where, value) : text(c, where, value, 80);
}

function parseFlows(c: Collector, value: unknown, funnels: readonly SpecFunnel[]): SpecFlow[] {
  const out: SpecFlow[] = [];
  const ids = new Set<string>();
  for (const [i, item] of list(c, 'flows', value, LIMITS.flows).entries()) {
    const entry = record(item);
    const where = `flows #${i + 1}`;
    const id = typeof entry.id === 'string' && ID.test(entry.id) ? entry.id : '';
    if (!id) c.errors.push(`${where} id: lowercase letters, digits and dashes, up to 40.`);
    if (ids.has(id)) c.errors.push(`${where}: id ${id} is used twice.`);
    ids.add(id);
    if (typeof entry.approved !== 'boolean') c.errors.push(`${where} approved: true or false.`);
    const funnel = typeof entry.funnel === 'string' ? entry.funnel : undefined;
    if (funnel !== undefined && !funnels.some((f) => f.id === funnel))
      c.errors.push(`${where} funnel: ${funnel} is not in funnels.`);
    const steps: SpecFlow['steps'] = [];
    const rawSteps = list(c, `${where} steps`, entry.steps, LIMITS.flowSteps);
    if (rawSteps.length < 1) c.errors.push(`${where} steps: at least 1.`);
    for (const [j, stepItem] of rawSteps.entries()) {
      const step = record(stepItem);
      const at = `${where} step ${j + 1}`;
      const action = oneOf(c, `${at} action`, step.action, FLOW_ACTIONS);
      const data = oneOf(c, `${at} data`, step.data, ['none', 'synthetic'] as const);
      if (data === 'synthetic' && action !== 'enter')
        c.errors.push(`${at}: only an "enter" step types data.`);
      steps.push({
        label: text(c, `${at} label`, step.label, 60),
        action,
        target: flowTarget(c, `${at} target`, action === 'visit' ? 'page' : 'click', step.target),
        data
      });
    }
    const success = record(entry.success);
    const successKind = oneOf(c, `${where} success kind`, success.kind, STEP_KINDS);
    const failures: SpecFlow['failures'] = [];
    for (const [j, failItem] of list(
      c,
      `${where} failures`,
      entry.failures,
      LIMITS.flowFailures
    ).entries()) {
      const fail = record(failItem);
      const at = `${where} failure ${j + 1}`;
      const kind = oneOf(c, `${at} kind`, fail.kind, STEP_KINDS);
      failures.push({
        label: text(c, `${at} label`, fail.label, 60),
        kind,
        target: flowTarget(c, `${at} target`, kind, fail.target)
      });
    }
    const testSite = siteUrl(c, `${where} testSite`, entry.testSite);
    out.push({
      id,
      name: text(c, `${where} name`, entry.name, 60),
      testSite,
      approved: entry.approved === true,
      ...(funnel !== undefined ? { funnel } : {}),
      steps,
      success: {
        kind: successKind,
        target: flowTarget(c, `${where} success target`, successKind, success.target),
        label: text(c, `${where} success label`, success.label, 60)
      },
      failures,
      cleanup: text(c, `${where} cleanup`, entry.cleanup, 300)
    });
  }
  return out;
}

/** Parses and checks a spec file. Reports every problem at once. */
export function parseSiteSpec(source: string): ParsedSpec {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return { ok: false, errors: ['The file is not valid JSON.'] };
  }
  const file = record(raw);
  const c = new Collector();
  if (file.version !== 1) c.errors.push('version: must be 1.');

  const site = record(file.site);
  const crawl = record(file.crawl);
  const spec: SiteSpec = {
    version: 1,
    site: {
      url: siteUrl(c, 'site.url', site.url),
      name: text(c, 'site.name', site.name, 80),
      summary: text(c, 'site.summary', site.summary, 600),
      audience: text(c, 'site.audience', site.audience, 300, { optional: true }),
      siteType: text(c, 'site.siteType', site.siteType, 60)
    },
    crawl: {
      startedAt: typeof crawl.startedAt === 'string' ? crawl.startedAt.trim().slice(0, 40) : '',
      startUrl: siteUrl(c, 'crawl.startUrl', crawl.startUrl),
      pagesVisited: 0,
      limit: 0,
      complete: crawl.complete === true,
      blocked: [],
      skipped: []
    },
    pages: [],
    ctas: [],
    funnels: [],
    questions: []
  };
  if (!spec.crawl.startedAt || !Number.isFinite(Date.parse(spec.crawl.startedAt)))
    c.errors.push('crawl.startedAt: must be a date and time.');
  for (const key of ['pagesVisited', 'limit'] as const) {
    const n = crawl[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 10000)
      c.errors.push(`crawl.${key}: must be a whole number.`);
    else spec.crawl[key] = n;
  }
  for (const key of ['blocked', 'skipped'] as const) {
    for (const [i, item] of list(c, `crawl.${key}`, crawl[key], LIMITS.pages).entries()) {
      const entry = record(item);
      spec.crawl[key].push({
        path: path(c, `crawl.${key} #${i + 1} path`, entry.path),
        reason: text(c, `crawl.${key} #${i + 1} reason`, entry.reason, 200)
      });
    }
  }

  const scope = parseScope(c, crawl.scope);
  if (scope) spec.crawl.scope = scope;

  const paths = new Set<string>();
  for (const [i, item] of list(c, 'pages', file.pages, LIMITS.pages).entries()) {
    const entry = record(item);
    const where = `pages #${i + 1}`;
    const page: SpecPage = {
      path: path(c, `${where} path`, entry.path),
      title: text(c, `${where} title`, entry.title, 120),
      kind: oneOf(c, `${where} kind`, entry.kind, PAGE_KINDS),
      summary: text(c, `${where} summary`, entry.summary, 300)
    };
    if (paths.has(page.path)) c.errors.push(`${where}: path ${page.path} is listed twice.`);
    paths.add(page.path);
    spec.pages.push(page);
  }
  if (spec.pages.length === 0) c.errors.push('pages: list at least the home page.');
  if (spec.crawl.pagesVisited < spec.pages.length)
    c.warnings.push('crawl.pagesVisited is lower than the number of pages listed.');
  if (scope) {
    if (spec.pages.length > scope.maxPages)
      c.warnings.push(`${spec.pages.length} pages are listed; the scope allows ${scope.maxPages}.`);
    if (spec.crawl.limit !== scope.maxPages)
      c.warnings.push('crawl.limit differs from crawl.scope.maxPages; they should match.');
    const outside = spec.pages.filter((page) => !inScope(scope, page.path)).map((p) => p.path);
    if (outside.length)
      c.warnings.push(`Pages outside the scope: ${outside.slice(0, 5).join(', ')}.`);
  }

  const ctaIds = new Set<string>();
  for (const [i, item] of list(c, 'ctas', file.ctas, LIMITS.ctas).entries()) {
    const entry = record(item);
    const where = `ctas #${i + 1}`;
    const id = typeof entry.id === 'string' && ID.test(entry.id) ? entry.id : '';
    if (!id) c.errors.push(`${where} id: lowercase letters, digits and dashes, up to 40.`);
    if (ctaIds.has(id)) c.errors.push(`${where}: id ${id} is used twice.`);
    ctaIds.add(id);
    const priority = entry.priority;
    if (priority !== 1 && priority !== 2 && priority !== 3)
      c.errors.push(`${where} priority: 1, 2, or 3.`);
    const target =
      entry.target === null || entry.target === undefined
        ? null
        : path(c, `${where} target`, entry.target);
    const cta: SpecCta = {
      id,
      label: text(c, `${where} label`, entry.label, 80),
      type: oneOf(c, `${where} type`, entry.type, CTA_TYPES),
      page: path(c, `${where} page`, entry.page),
      target,
      intent: oneOf(c, `${where} intent`, entry.intent, CTA_INTENTS),
      priority: priority === 1 || priority === 2 || priority === 3 ? priority : 3,
      reason: text(c, `${where} reason`, entry.reason, 200)
    };
    if (cta.page && !paths.has(cta.page))
      c.warnings.push(`${where}: page ${cta.page} is not in the pages list.`);
    spec.ctas.push(cta);
  }

  const funnelIds = new Set<string>();
  for (const [i, item] of list(c, 'funnels', file.funnels, LIMITS.funnels).entries()) {
    const entry = record(item);
    const where = `funnels #${i + 1}`;
    const id = typeof entry.id === 'string' && ID.test(entry.id) ? entry.id : '';
    if (!id) c.errors.push(`${where} id: lowercase letters, digits and dashes, up to 40.`);
    if (funnelIds.has(id)) c.errors.push(`${where}: id ${id} is used twice.`);
    funnelIds.add(id);
    if (entry.priority !== undefined && ![1, 2, 3].includes(entry.priority as number))
      c.errors.push(`${where} priority: 1, 2, or 3.`);
    if (entry.track !== undefined && typeof entry.track !== 'boolean')
      c.errors.push(`${where} track: true or false.`);
    const funnel: SpecFunnel = {
      id,
      name: text(c, `${where} name`, entry.name, 60),
      rationale: text(c, `${where} rationale`, entry.rationale, 300),
      priority: entry.priority === 1 || entry.priority === 3 ? entry.priority : 2,
      track: entry.track !== false,
      steps: []
    };
    const steps = list(c, `${where} steps`, entry.steps, LIMITS.steps);
    if (steps.length < 2) c.errors.push(`${where} steps: at least 2.`);
    for (const [j, stepItem] of steps.entries()) {
      const step = record(stepItem);
      const at = `${where} step ${j + 1}`;
      const kind = oneOf(c, `${at} kind`, step.kind, STEP_KINDS);
      const label = text(c, `${at} label`, step.label, 60);
      let target = '';
      if (kind === 'page') target = path(c, `${at} target`, step.target);
      else target = text(c, `${at} target`, step.target, 80);
      const cta = typeof step.cta === 'string' ? step.cta : undefined;
      if (cta !== undefined && !ctaIds.has(cta)) c.errors.push(`${at}: cta ${cta} is not in ctas.`);
      const previous = funnel.steps[funnel.steps.length - 1];
      if (previous && previous.kind === kind && previous.target === target)
        c.errors.push(
          `${at}: the same ${kind} as step ${j}; a visitor would pass both on one view.`
        );
      if (kind === 'page') {
        if (target.length > 1 && target.endsWith('/'))
          c.warnings.push(
            `${at}: ${target} ends with "/"; page keys are stored without it, so this step would never match.`
          );
        if (target.split('/').some((segment) => ID_LIKE_SEGMENT.test(segment)))
          c.warnings.push(
            `${at}: ${target} has an id-like segment; Vizoalica stores such pages as /:id (for example /products/:id), so use that page key.`
          );
      }
      funnel.steps.push({ label, kind, target, ...(cta !== undefined ? { cta } : {}) });
    }
    spec.funnels.push(funnel);
  }

  const events = parseEvents(c, file.events, spec.funnels);
  if (events.length) spec.events = events;
  const flows = parseFlows(c, file.flows, spec.funnels);
  if (flows.length) spec.flows = flows;
  // Update flows submit forms, so they must never run against the site itself, whatever the scheme or
  // a leading "www." (checked by host, not by text).
  const hostOf = (url: string): string => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return url;
    }
  };
  for (const flow of flows)
    if (flow.testSite && hostOf(flow.testSite) === hostOf(spec.site.url))
      c.errors.push(
        `flows ${flow.id}: the test site is the site itself (${flow.testSite}); update flows belong on a staging or test site.`
      );

  for (const [i, q] of list(c, 'questions', file.questions, LIMITS.questions).entries())
    spec.questions.push(text(c, `questions #${i + 1}`, q, 300));

  return c.errors.length > 0
    ? { ok: false, errors: c.errors }
    : { ok: true, spec, warnings: c.warnings };
}

/** The `track()` call for a suggested event: names and value types only, never values. */
export function eventSnippet(event: SuggestedEvent): string {
  const props = event.properties.map((p) => {
    const sample = p.type === 'number' ? '0' : p.type === 'boolean' ? 'true' : `'<${p.name}>'`;
    return `${p.name}: ${sample}`;
  });
  return `window.vizoalica?.track('${event.name}'${props.length ? `, { properties: { ${props.join(', ')} } }` : ''});`;
}

function renderEvent(event: SuggestedEvent, funnels: readonly SpecFunnel[]): string[] {
  const funnel = funnels.find((f) => f.id === event.funnel);
  const step = funnel?.steps[event.step - 1];
  return [
    `### \`${event.name}\``,
    '',
    event.description,
    '',
    `- Measures: ${funnel ? `${funnel.name}, step ${event.step}${step ? ` (${step.label})` : ''}` : event.funnel}`,
    `- Place it: ${event.placement}`,
    ...(event.properties.length
      ? [
          '- Properties:',
          ...event.properties.map((p) => `  - \`${p.name}\` (${p.type}): ${p.description}`)
        ]
      : []),
    '',
    '```js',
    eventSnippet(event),
    '```',
    ''
  ];
}

function renderFlow(flow: SpecFlow): string[] {
  return [
    `### ${flow.name} (\`${flow.id}\`)`,
    '',
    `Test site: ${flow.testSite}. ${flow.approved ? 'Approved and exercised.' : 'Not approved: described only, never submitted.'}${flow.funnel ? ` Feeds funnel \`${flow.funnel}\`.` : ''}`,
    '',
    ...flow.steps.map(
      (step, index) =>
        `${index + 1}. ${step.label}: ${step.action} \`${step.target}\`${step.data === 'synthetic' ? ' (synthetic test data)' : ''}`
    ),
    '',
    `- Success: ${flow.success.label}, ${flow.success.kind} \`${flow.success.target}\``,
    ...flow.failures.map((f) => `- Failure: ${f.label}, ${f.kind} \`${f.target}\``),
    `- Cleanup: ${flow.cleanup}`,
    ''
  ];
}

const escapeCell = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ');

/** The spec in plain words, for review. Generated; never edit it by hand. */
export function renderSpecMarkdown(spec: SiteSpec): string {
  const out: string[] = [];
  out.push(
    `# ${spec.site.name}`,
    '',
    '<!-- Generated by `vizoalica crawl render` from site.json. Edit site.json, not this file. -->',
    '',
    `${spec.site.summary}`,
    '',
    `- Address: ${spec.site.url}`,
    `- Type: ${spec.site.siteType}`
  );
  if (spec.site.audience) out.push(`- Audience: ${spec.site.audience}`);
  out.push(
    `- Crawl: ${spec.crawl.pagesVisited} pages visited of at most ${spec.crawl.limit}, ${spec.crawl.complete ? 'complete' : 'not complete'}, started ${spec.crawl.startedAt}`,
    ''
  );
  const scope = spec.crawl.scope;
  if (scope)
    out.push(
      `- Scope: up to ${scope.maxPages} pages, depth ${scope.maxDepth}; include ${scope.include.length ? scope.include.map((p) => `\`${p}\``).join(', ') : 'everything'}; exclude ${scope.exclude.length ? scope.exclude.map((p) => `\`${p}\``).join(', ') : 'nothing'}; robots.txt ${scope.robots ? 'followed' : 'not read'}; sitemap ${scope.sitemap ? 'used' : 'not used'}`,
      ''
    );
  out.push('## Funnels to model', '');
  if (spec.funnels.length === 0) out.push('None suggested.', '');
  for (const funnel of [...spec.funnels].sort((a, b) => a.priority - b.priority)) {
    out.push(
      `### ${funnel.name} (\`${funnel.id}\`)`,
      '',
      `Priority ${funnel.priority}${funnel.track ? '' : ', not tracked'}. ${funnel.rationale}`,
      ''
    );
    funnel.steps.forEach((step, index) =>
      out.push(`${index + 1}. ${step.label}: ${step.kind} \`${step.target}\``)
    );
    out.push('');
  }
  if (spec.events?.length) {
    out.push(
      '## Suggested custom events',
      '',
      'The site does not send these yet. Each measures a funnel step a crawl cannot see.',
      ''
    );
    for (const event of spec.events) out.push(...renderEvent(event, spec.funnels));
  }
  if (spec.flows?.length) {
    out.push('## Update flows', '');
    for (const flow of spec.flows) out.push(...renderFlow(flow));
  }
  out.push('## Calls to action', '');
  if (spec.ctas.length === 0) out.push('None found.', '');
  else {
    out.push(
      '| Priority | Label | Type | Intent | Seen on | Goes to |',
      '| --- | --- | --- | --- | --- | --- |'
    );
    for (const cta of [...spec.ctas].sort((a, b) => a.priority - b.priority))
      out.push(
        `| ${cta.priority} | ${escapeCell(cta.label)} | ${cta.type} | ${cta.intent} | \`${cta.page}\` | ${cta.target ? `\`${cta.target}\`` : ''} |`
      );
    out.push('');
  }
  out.push('## Pages', '', '| Path | Kind | Title | What it is |', '| --- | --- | --- | --- |');
  for (const page of spec.pages)
    out.push(
      `| \`${page.path}\` | ${page.kind} | ${escapeCell(page.title)} | ${escapeCell(page.summary)} |`
    );
  out.push('');
  if (spec.crawl.blocked.length || spec.crawl.skipped.length) {
    out.push('## Not crawled', '');
    for (const item of spec.crawl.blocked) out.push(`- \`${item.path}\` blocked: ${item.reason}`);
    for (const item of spec.crawl.skipped) out.push(`- \`${item.path}\` skipped: ${item.reason}`);
    out.push('');
  }
  if (spec.questions.length) {
    out.push('## Questions for you', '');
    for (const q of spec.questions) out.push(`- ${q}`);
    out.push('');
  }
  return out.join('\n');
}

export type GoalDraft = { name: string; kind: 'page' | 'action' | 'event'; target: string };

/** One goal per funnel step, named "<funnel>: <step>" (80 characters at most). */
export function funnelGoals(funnels: readonly SpecFunnel[]): GoalDraft[] {
  const goals: GoalDraft[] = [];
  for (const funnel of funnels)
    for (const step of funnel.track === false ? [] : funnel.steps) {
      const name = `${funnel.name}: ${step.label}`.slice(0, 80);
      goals.push({
        name,
        kind: step.kind === 'click' ? 'action' : step.kind,
        target: step.target
      });
    }
  return goals;
}

export type GoalPlan = { add: GoalDraft[]; existing: GoalDraft[]; problems: string[] };

/** Which of the drafted goals the website lacks. Same kind and target counts as already there. */
export function planGoals(
  current: ReadonlyArray<{ kind: string; target: string }>,
  drafts: readonly GoalDraft[]
): GoalPlan {
  const plan: GoalPlan = { add: [], existing: [], problems: [] };
  const seen = new Set(current.map((goal) => `${goal.kind}\u0000${goal.target}`));
  for (const draft of drafts) {
    const key = `${draft.kind}\u0000${draft.target}`;
    if (seen.has(key)) plan.existing.push(draft);
    else {
      seen.add(key);
      plan.add.push(draft);
    }
  }
  if (current.length + plan.add.length > MAX_GOALS)
    plan.problems.push(
      `The website would have ${current.length + plan.add.length} goals; the limit is ${MAX_GOALS}. Choose fewer funnels with --funnel.`
    );
  return plan;
}

export type BrokenStep = { funnel: string; step: number; label: string; reason: string };

/**
 * Funnel steps whose target a crawl did not find: a page step whose path is not among the pages, or a
 * click step whose label matches no call to action. A path the crawl skipped or was blocked from is
 * reported as not checked, not as missing. Event steps cannot be seen by a crawl and are never flagged.
 */
export function findBrokenSteps(spec: SiteSpec): BrokenStep[] {
  const pages = new Set(spec.pages.map((page) => page.path));
  const unchecked = new Set(
    [...spec.crawl.skipped, ...spec.crawl.blocked].map((item) => item.path)
  );
  const labels = new Set(spec.ctas.map((cta) => cta.label.trim().toLowerCase()));
  const broken: BrokenStep[] = [];
  for (const funnel of spec.funnels)
    funnel.steps.forEach((step, index) => {
      const at = { funnel: funnel.id, step: index + 1, label: step.label };
      if (step.kind === 'page' && !pages.has(step.target))
        broken.push({
          ...at,
          reason: unchecked.has(step.target)
            ? `${step.target} was not crawled, so it is not checked`
            : `page ${step.target} was not found`
        });
      else if (step.kind === 'click' && !labels.has(step.target.trim().toLowerCase()))
        broken.push({ ...at, reason: `no call to action is labelled "${step.target}"` });
    });
  return broken;
}

export type Change = { kind: 'added' | 'removed' | 'changed'; what: string; detail?: string };
export type SpecDiff = { changes: Change[]; broken: BrokenStep[]; same: boolean };

/** Compares a new crawl (`after`) with a spec already deployed (`before`). Order does not matter. */
export function diffSpecs(before: SiteSpec, after: SiteSpec): SpecDiff {
  const changes: Change[] = [];
  const afterUnchecked = new Set(
    [...after.crawl.skipped, ...after.crawl.blocked].map((item) => item.path)
  );
  const mapBy = <T>(items: readonly T[], key: (item: T) => string) =>
    new Map(items.map((item) => [key(item), item]));

  const oldPages = mapBy(before.pages, (p) => p.path);
  const newPages = mapBy(after.pages, (p) => p.path);
  const addedPages = after.pages.filter((p) => !oldPages.has(p.path));
  const removedPages = before.pages.filter((p) => !newPages.has(p.path));
  const moved = new Set<string>();
  for (const gone of removedPages) {
    const same = addedPages.find((p) => p.title === gone.title && !moved.has(p.path));
    if (same) {
      moved.add(same.path);
      changes.push({
        kind: 'changed',
        what: `page ${gone.title}`,
        detail: `moved ${gone.path} to ${same.path}`
      });
    } else if (afterUnchecked.has(gone.path))
      changes.push({
        kind: 'changed',
        what: `page ${gone.path}`,
        detail: 'not re-checked (skipped or blocked this time)'
      });
    else changes.push({ kind: 'removed', what: `page ${gone.path}`, detail: gone.title });
  }
  for (const page of addedPages)
    if (!moved.has(page.path))
      changes.push({ kind: 'added', what: `page ${page.path}`, detail: page.title });
  for (const page of after.pages) {
    const old = oldPages.get(page.path);
    if (old && (old.title !== page.title || old.kind !== page.kind))
      changes.push({
        kind: 'changed',
        what: `page ${page.path}`,
        detail: `${old.title} (${old.kind}) is now ${page.title} (${page.kind})`
      });
  }

  const oldCtas = mapBy(before.ctas, (c) => c.id);
  const newCtas = mapBy(after.ctas, (c) => c.id);
  for (const cta of before.ctas)
    if (!newCtas.has(cta.id))
      changes.push({
        kind: 'removed',
        what: `call to action "${cta.label}"`,
        detail: `on ${cta.page}`
      });
  for (const cta of after.ctas) {
    const old = oldCtas.get(cta.id);
    if (!old)
      changes.push({
        kind: 'added',
        what: `call to action "${cta.label}"`,
        detail: `on ${cta.page}`
      });
    else {
      const parts: string[] = [];
      if (old.label !== cta.label) parts.push(`renamed "${old.label}" to "${cta.label}"`);
      if (old.page !== cta.page) parts.push(`moved from ${old.page} to ${cta.page}`);
      if (old.target !== cta.target)
        parts.push(
          `now goes to ${cta.target ?? 'no visible target'} (was ${old.target ?? 'none'})`
        );
      if (old.priority !== cta.priority) parts.push(`priority ${old.priority} to ${cta.priority}`);
      if (parts.length)
        changes.push({
          kind: 'changed',
          what: `call to action "${cta.label}"`,
          detail: parts.join('; ')
        });
    }
  }

  const oldFunnels = mapBy(before.funnels, (f) => f.id);
  const newFunnels = mapBy(after.funnels, (f) => f.id);
  for (const funnel of before.funnels)
    if (!newFunnels.has(funnel.id))
      changes.push({ kind: 'removed', what: `funnel ${funnel.name}` });
  for (const funnel of after.funnels) {
    const old = oldFunnels.get(funnel.id);
    if (!old) {
      changes.push({
        kind: 'added',
        what: `funnel ${funnel.name}`,
        detail: `${funnel.steps.length} steps`
      });
      continue;
    }
    const parts: string[] = [];
    if (old.name !== funnel.name) parts.push(`renamed from ${old.name}`);
    if (old.priority !== funnel.priority)
      parts.push(`priority ${old.priority} to ${funnel.priority}`);
    if (old.track !== funnel.track) parts.push(funnel.track ? 'now tracked' : 'no longer tracked');
    const step = (s: FunnelStep) => `${s.kind}:${s.target}`;
    const oldSteps = old.steps.map(step);
    const newSteps = funnel.steps.map(step);
    for (const s of old.steps)
      if (!newSteps.includes(step(s))) parts.push(`step removed: ${s.label}`);
    for (const s of funnel.steps)
      if (!oldSteps.includes(step(s))) parts.push(`step added: ${s.label}`);
    if (!parts.some((x) => x.startsWith('step ')) && oldSteps.join('|') !== newSteps.join('|'))
      parts.push('steps reordered');
    if (parts.length)
      changes.push({ kind: 'changed', what: `funnel ${funnel.name}`, detail: parts.join('; ') });
  }

  const oldEvents = new Set((before.events ?? []).map((e) => e.name));
  const newEvents = new Set((after.events ?? []).map((e) => e.name));
  for (const name of oldEvents)
    if (!newEvents.has(name)) changes.push({ kind: 'removed', what: `suggested event ${name}` });
  for (const name of newEvents)
    if (!oldEvents.has(name)) changes.push({ kind: 'added', what: `suggested event ${name}` });

  const a = before.crawl.scope;
  const b = after.crawl.scope;
  if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null))
    changes.push({
      kind: 'changed',
      what: 'crawl scope',
      detail: a ? 'the scope differs from the last crawl' : 'a scope is now recorded'
    });

  const broken = findBrokenSteps(after);
  return { changes, broken, same: changes.length === 0 && broken.length === 0 };
}

/** The diff in plain words, for the person to review before anything is replaced. */
export function renderDiffMarkdown(diff: SpecDiff): string {
  if (diff.same) return 'No changes: the new crawl matches the deployed spec.';
  const out: string[] = [];
  for (const kind of ['added', 'removed', 'changed'] as const) {
    const items = diff.changes.filter((c) => c.kind === kind);
    if (!items.length) continue;
    out.push(`### ${kind[0]!.toUpperCase()}${kind.slice(1)}`, '');
    for (const c of items) out.push(`- ${c.what}${c.detail ? `: ${c.detail}` : ''}`);
    out.push('');
  }
  if (diff.broken.length) {
    out.push('### Funnel steps to check', '');
    for (const b of diff.broken) out.push(`- ${b.funnel} step ${b.step} (${b.label}): ${b.reason}`);
    out.push('');
  }
  return out.join('\n');
}
