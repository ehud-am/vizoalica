import { describe, expect, it } from 'vitest';
import {
  funnelGoals,
  isSitePath,
  looksPrivate,
  parseSiteSpec,
  planGoals,
  renderSpecMarkdown
} from '../../src/spec/site-spec.js';
import { SPEC } from './site-spec-fixture.js';

const parse = (value: unknown) => parseSiteSpec(JSON.stringify(value));
const errorsOf = (value: unknown): string[] => {
  const result = parse(value);
  if (result.ok) throw new Error('expected errors');
  return result.errors;
};
const clone = () => structuredClone(SPEC) as Record<string, any>;

describe('site spec', () => {
  it('accepts a complete spec and renders it in words', () => {
    const result = parse(SPEC);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const md = renderSpecMarkdown(result.spec);
    expect(md).toContain('# Shop');
    expect(md).toContain('### Trial (`trial`)');
    expect(md).toContain('| 1 | Start free trial | button | signup | `/pricing` | `/signup` |');
    expect(md).toContain('`/account` blocked: login wall');
    expect(md).toContain('Is the blog part of the main offer?');
  });

  it('renders a spec with no funnels, calls to action or blocked pages', () => {
    const p = clone();
    p.funnels = [];
    p.ctas = [];
    p.questions = [];
    p.crawl.blocked = [];
    p.crawl.skipped = [];
    p.crawl.complete = false;
    delete p.site.audience;
    const result = parse(p);
    if (!result.ok) throw new Error(result.errors.join());
    const md = renderSpecMarkdown(result.spec);
    expect(md).toContain('None suggested.');
    expect(md).toContain('None found.');
    expect(md).toContain('not complete');
    expect(md).not.toContain('Not crawled');
  });

  it('refuses invalid JSON and the wrong version', () => {
    expect(parseSiteSpec('{')).toEqual({ ok: false, errors: ['The file is not valid JSON.'] });
    const p = clone();
    p.version = 2;
    expect(errorsOf(p)).toContain('version: must be 1.');
  });

  it('keeps personal data and secrets out', () => {
    expect(looksPrivate('write to jo@example.com')).toBe(true);
    expect(looksPrivate('call +1 (415) 555-0100 now')).toBe(true);
    expect(looksPrivate('abcDEF123abcDEF123abcDEF123abcDEF123')).toBe(true);
    expect(looksPrivate('a-long-readable-slug-with-no-digits-in-it-at-all')).toBe(false);
    const p = clone();
    p.pages[0].summary = 'Contact jo@example.com';
    p.ctas[0].target = '/x/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6';
    const errors = errorsOf(p);
    expect(errors.some((e) => e.startsWith('pages #1 summary') && e.includes('personal'))).toBe(
      true
    );
    expect(errors.some((e) => e.startsWith('ctas #1 target'))).toBe(true);
  });

  it('accepts only site paths and a clean address', () => {
    for (const bad of ['pricing', '/a?b=1', '/a#x', '//evil.test', '/a b', 'https://x.test/a'])
      expect(isSitePath(bad)).toBe(false);
    expect(isSitePath('/pricing/team')).toBe(true);
    const p = clone();
    p.site.url = 'https://user:pw@shop.example';
    p.crawl.startUrl = 'ftp://shop.example';
    p.pages[1].path = '/pricing?x=1';
    const errors = errorsOf(p);
    expect(errors.filter((e) => e.startsWith('site.url'))).toHaveLength(1);
    expect(errors.filter((e) => e.startsWith('crawl.startUrl'))).toHaveLength(1);
    expect(errors.some((e) => e.startsWith('pages #2 path'))).toBe(true);
    const q = clone();
    q.site.url = 42;
    expect(errorsOf(q).some((e) => e.startsWith('site.url'))).toBe(true);
    const r = clone();
    r.site.url = 'https://shop.example/docs/';
    const ok = parse(r);
    expect(ok.ok && ok.spec.site.url).toBe('https://shop.example/docs/');
  });

  it('checks types, enums, limits, and duplicates', () => {
    const p = clone();
    p.site.name = 7;
    p.site.summary = 'x'.repeat(601);
    p.site.siteType = '';
    p.site.audience = 'a\u0001b';
    p.crawl.startedAt = 'yesterday';
    p.crawl.pagesVisited = -1;
    p.crawl.limit = 'many';
    p.crawl.blocked = 'no';
    p.pages = [p.pages[0], { ...p.pages[0] }, { ...p.pages[1], kind: 'weird' }];
    p.ctas = [
      { ...p.ctas[0], id: 'Bad Id', priority: 9, type: 'x', intent: 'y' },
      { ...p.ctas[1], id: 'a' },
      { ...p.ctas[1], id: 'a', page: '/unlisted' }
    ];
    p.funnels = [
      { id: 'f', name: 'F', rationale: 'r', steps: [{ label: 'one', kind: 'page', target: '/' }] },
      {
        id: 'f',
        name: 'G',
        rationale: 'r',
        steps: [
          { label: 'one', kind: 'page', target: 'nopath' },
          { label: 'two', kind: 'click', target: 'Go', cta: 'missing' }
        ]
      }
    ];
    p.questions = 'what';
    const errors = errorsOf(p).join('\n');
    for (const expected of [
      'site.name: must be text.',
      'site.summary: at most 600',
      'site.siteType: needed.',
      'control characters',
      'crawl.startedAt: must be a date',
      'crawl.pagesVisited',
      'crawl.limit',
      'crawl.blocked: must be a list.',
      'path /: is listed twice'.replace('path /: ', 'path / '),
      'kind: must be one of',
      'ctas #1 id',
      'priority: 1, 2, or 3',
      'id a is used twice',
      'steps: at least 2',
      'id f is used twice',
      'cta missing is not in ctas',
      'questions: must be a list.'
    ])
      expect(errors, expected).toContain(expected);
  });

  it('warns about a listed page count that disagrees and unlisted pages', () => {
    const p = clone();
    p.crawl.pagesVisited = 1;
    p.ctas[0].page = '/unlisted';
    const result = parse(p);
    expect(result.ok && result.warnings).toHaveLength(2);
  });

  it('needs at least the home page and respects list limits', () => {
    const p = clone();
    p.pages = [];
    expect(errorsOf(p)).toContain('pages: list at least the home page.');
    const q = clone();
    q.funnels = Array.from({ length: 11 }, (_, i) => ({ ...q.funnels[0], id: `f${i}` }));
    expect(errorsOf(q)).toContain('funnels: at most 10.');
  });

  it('defaults funnel priority to 2 and tracking on, rejects bad values, and honors both', () => {
    const plain = parse(SPEC);
    if (!plain.ok) throw new Error('invalid');
    expect(plain.spec.funnels[0]).toMatchObject({ priority: 2, track: true });
    const p = clone();
    p.funnels = [
      { ...p.funnels[0], id: 'minor', priority: 3 },
      { ...p.funnels[0], id: 'main', name: 'Main', priority: 1 },
      { ...p.funnels[0], id: 'off', name: 'Off', track: false }
    ];
    const ok = parse(p);
    if (!ok.ok) throw new Error('invalid');
    const md = renderSpecMarkdown(ok.spec);
    expect(md.indexOf('(`main`)')).toBeLessThan(md.indexOf('(`minor`)'));
    expect(md).toContain('Priority 2, not tracked.');
    expect(funnelGoals(ok.spec.funnels).map((goal) => goal.name)).not.toContain('Off: Pricing');
    const bad = clone();
    bad.funnels[0].priority = 4;
    bad.funnels[0].track = 'yes';
    expect(errorsOf(bad)).toEqual(
      expect.arrayContaining([
        'funnels #1 priority: 1, 2, or 3.',
        'funnels #1 track: true or false.'
      ])
    );
  });

  it('turns funnel steps into goals and plans only the new ones', () => {
    const result = parse(SPEC);
    if (!result.ok) throw new Error('invalid');
    const drafts = funnelGoals(result.spec.funnels);
    expect(drafts).toEqual([
      { name: 'Trial: Pricing', kind: 'page', target: '/pricing' },
      { name: 'Trial: Start free trial', kind: 'action', target: 'Start free trial' },
      { name: 'Trial: Signed up', kind: 'event', target: 'signup' }
    ]);
    const plan = planGoals([{ kind: 'page', target: '/pricing' }], drafts);
    expect(plan.add).toHaveLength(2);
    expect(plan.existing).toEqual([drafts[0]]);
    expect(plan.problems).toEqual([]);
    const full = planGoals(
      Array.from({ length: 19 }, (_, i) => ({ kind: 'page', target: `/p${i}` })),
      drafts
    );
    expect(full.problems[0]).toContain('limit is 20');
    expect(
      funnelGoals([{ ...result.spec.funnels[0]!, name: 'N'.repeat(75) }])[0]!.name
    ).toHaveLength(80);
    expect(planGoals([], [drafts[0]!, drafts[0]!]).add).toHaveLength(1);
  });
});

describe('markdown cells', () => {
  it('escapes backslashes and pipes', () => {
    const p = structuredClone(SPEC) as Record<string, any>;
    p.pages[0].summary = 'a\\b | c';
    const result = parse(p);
    if (!result.ok) throw new Error(result.errors.join());
    expect(renderSpecMarkdown(result.spec)).toContain('a\\\\b \\| c');
  });
});
