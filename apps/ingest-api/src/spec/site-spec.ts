/**
 * The site spec: what an AI-driven crawl found out about a website (what it does, its pages, its
 * calls to action, and suggested funnels). A person reviews it; approved funnel steps become goals.
 * Everything here is deterministic: validation, privacy checks, rendering, and goal derivation.
 */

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

export type PageKind = (typeof PAGE_KINDS)[number];
export type CtaType = (typeof CTA_TYPES)[number];
export type CtaIntent = (typeof CTA_INTENTS)[number];
export type StepKind = (typeof STEP_KINDS)[number];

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
  };
  pages: SpecPage[];
  ctas: SpecCta[];
  funnels: SpecFunnel[];
  questions: string[];
};

export type ParsedSpec =
  { ok: true; spec: SiteSpec; warnings: string[] } | { ok: false; errors: string[] };

export const LIMITS = { pages: 200, ctas: 150, funnels: 10, steps: 8, questions: 10, notes: 50 };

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
      funnel.steps.push({ label, kind, target, ...(cta !== undefined ? { cta } : {}) });
    }
    spec.funnels.push(funnel);
  }

  for (const [i, q] of list(c, 'questions', file.questions, LIMITS.questions).entries())
    spec.questions.push(text(c, `questions #${i + 1}`, q, 300));

  return c.errors.length > 0
    ? { ok: false, errors: c.errors }
    : { ok: true, spec, warnings: c.warnings };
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
