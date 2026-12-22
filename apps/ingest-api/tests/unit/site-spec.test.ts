import { describe, expect, it } from 'vitest';
import {
  diffSpecs,
  eventSnippet,
  findBrokenSteps,
  funnelGoals,
  inScope,
  matchesPattern,
  renderDiffMarkdown,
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

  it('refuses a repeated step, and warns about steps that can never match a stored page key', () => {
    const dup = clone();
    dup.funnels[0].steps = [dup.funnels[0].steps[0], dup.funnels[0].steps[0]];
    expect(errorsOf(dup).join()).toContain('the same page as step 1');
    const p = clone();
    p.funnels[0].steps[0] = { label: 'Product', kind: 'page', target: '/products/8841' };
    p.funnels[0].steps[1] = { label: 'Pricing', kind: 'page', target: '/pricing/' };
    const result = parse(p);
    if (!result.ok) throw new Error(result.errors.join());
    expect(result.warnings.join(' ')).toContain('/products/:id');
    expect(result.warnings.join(' ')).toContain('ends with "/"');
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

  describe('scope (#129)', () => {
    const scope = {
      maxPages: 40,
      maxDepth: 3,
      include: ['/docs'],
      exclude: ['/docs/internal', '/*/print'],
      robots: true,
      sitemap: true
    };

    it('matches patterns by prefix or wildcard, and exclusions win', () => {
      expect(matchesPattern('/blog', '/blog')).toBe(true);
      expect(matchesPattern('/blog', '/blog/a')).toBe(true);
      expect(matchesPattern('/blog', '/blogger')).toBe(false);
      expect(matchesPattern('/*/print', '/docs/print')).toBe(true);
      expect(inScope(scope, '/docs/a')).toBe(true);
      expect(inScope(scope, '/docs/internal/x')).toBe(false);
      expect(inScope(scope, '/pricing')).toBe(false);
      expect(inScope({ include: [], exclude: [] }, '/anything')).toBe(true);
    });

    it('records the scope, renders it, and warns about pages outside it', () => {
      const p = clone();
      p.crawl.scope = scope;
      const result = parse(p);
      if (!result.ok) throw new Error(result.errors.join());
      expect(result.spec.crawl.scope).toEqual(scope);
      expect(renderSpecMarkdown(result.spec)).toContain('- Scope: up to 40 pages, depth 3');
      expect(result.warnings.join(' ')).toContain('Pages outside the scope: /, /pricing, /signup');
    });

    it('refuses a bad scope', () => {
      const p = clone();
      p.crawl.scope = { maxPages: 0, maxDepth: 3, include: ['docs?x=1'], exclude: [], robots: 1 };
      const errors = errorsOf(p).join('\n');
      expect(errors).toContain('crawl.scope.maxPages');
      expect(errors).toContain('crawl.scope.include #1');
      expect(errors).toContain('crawl.scope.robots');
      expect(errors).toContain('crawl.scope.sitemap');
    });
  });

  describe('suggested events (#130)', () => {
    const event = {
      id: 'signed-up',
      name: 'signup_completed',
      description: 'Sent once the account exists.',
      funnel: 'trial',
      step: 3,
      properties: [{ name: 'plan', type: 'text', description: 'The plan chosen.' }],
      placement: 'In the success handler of the sign-up form.'
    };

    it('renders the track() snippet and where to place it', () => {
      const p = clone();
      p.funnels[0].steps[2].target = 'signup_completed';
      p.events = [event];
      const result = parse(p);
      if (!result.ok) throw new Error(result.errors.join());
      const md = renderSpecMarkdown(result.spec);
      expect(md).toContain('## Suggested custom events');
      expect(md).toContain(
        "window.vizoalica?.track('signup_completed', { properties: { plan: '<plan>' } });"
      );
      expect(md).toContain('Place it: In the success handler');
      expect(eventSnippet(result.spec.events![0]!)).not.toContain('@');
    });

    it('warns when the funnel step is not that event', () => {
      const p = clone();
      p.events = [event];
      const result = parse(p);
      if (!result.ok) throw new Error(result.errors.join());
      expect(result.warnings.join(' ')).toContain(
        'funnel trial step 3 is not the event signup_completed'
      );
    });

    it('refuses bad names, personal-data properties and unknown steps', () => {
      const p = clone();
      p.events = [
        {
          ...event,
          name: 'Sign Up',
          step: 9,
          properties: [{ name: 'email', type: 'text', description: 'x' }]
        },
        { ...event, id: 'other', funnel: 'nope' }
      ];
      const errors = errorsOf(p).join('\n');
      expect(errors).toContain('events #1 name');
      expect(errors).toContain('looks like personal data');
      expect(errors).toContain('funnel trial has 3 steps');
      expect(errors).toContain('events #2 funnel: nope is not in funnels');
    });
  });

  describe('update flows (#127)', () => {
    const flow = {
      id: 'signup-flow',
      name: 'Sign up',
      testSite: 'https://staging.shop.example',
      approved: true,
      funnel: 'trial',
      steps: [
        { label: 'Open sign-up', action: 'visit', target: '/signup', data: 'none' },
        { label: 'Fill the form', action: 'enter', target: 'Create account', data: 'synthetic' },
        { label: 'Create account', action: 'submit', target: 'Create account', data: 'none' }
      ],
      success: { kind: 'page', target: '/welcome', label: 'Welcome page' },
      failures: [{ label: 'Email taken', kind: 'event', target: 'signup_failed' }],
      cleanup: 'Delete the test account in the staging admin.'
    };

    it('records steps, success, failures and cleanup, with no warning on a test site', () => {
      const p = clone();
      p.flows = [flow];
      const result = parse(p);
      if (!result.ok) throw new Error(result.errors.join());
      expect(result.warnings).toEqual([]);
      const md = renderSpecMarkdown(result.spec);
      expect(md).toContain('## Update flows');
      expect(md).toContain('Approved and exercised.');
      expect(md).toContain('(synthetic test data)');
      expect(md).toContain('Cleanup: Delete the test account');
    });

    it('refuses a flow on the site itself by host, and refuses stored test values', () => {
      for (const testSite of [
        'https://shop.example/',
        'https://www.shop.example',
        'http://shop.example/checkout'
      ]) {
        const p = clone();
        p.flows = [{ ...flow, testSite, approved: false }];
        expect(errorsOf(p).join()).toContain('belong on a staging or test site');
      }
      const staging = clone();
      staging.flows = [{ ...flow, testSite: 'https://staging.shop.example', approved: false }];
      const result = parse(staging);
      if (!result.ok) throw new Error(result.errors.join());
      expect(renderSpecMarkdown(result.spec)).toContain('Not approved: described only');
      const q = clone();
      q.flows = [
        {
          ...flow,
          steps: [
            { label: 'Type jo@example.com', action: 'enter', target: 'Email', data: 'synthetic' }
          ]
        }
      ];
      expect(errorsOf(q).join()).toContain('looks like an email address');
      const r = clone();
      r.flows = [
        { ...flow, steps: [{ label: 'x', action: 'click', target: 'Go', data: 'synthetic' }] }
      ];
      expect(errorsOf(r).join()).toContain('only an "enter" step types data');
    });
  });

  describe('change detection (#128)', () => {
    const parsed = (value: unknown) => {
      const r = parse(value);
      if (!r.ok) throw new Error(r.errors.join());
      return r.spec;
    };

    it('finds nothing when the specs match', () => {
      const diff = diffSpecs(parsed(SPEC), parsed(SPEC));
      expect(diff.same).toBe(true);
      expect(renderDiffMarkdown(diff)).toContain('No changes');
    });

    it('reports added, removed, renamed and moved items', () => {
      const next = clone();
      next.pages = [
        next.pages[0],
        { path: '/plans', title: 'Pricing', kind: 'pricing', summary: 'Moved.' },
        next.pages[2],
        { path: '/about', title: 'About', kind: 'content', summary: 'New.' }
      ];
      next.ctas[0].label = 'Start your trial';
      next.ctas[1].page = '/plans';
      next.funnels[0].steps = [
        { label: 'Plans', kind: 'page', target: '/plans' },
        next.funnels[0].steps[1],
        next.funnels[0].steps[2]
      ];
      const diff = diffSpecs(parsed(SPEC), parsed(next));
      const text = renderDiffMarkdown(diff);
      expect(text).toContain('page Pricing: moved /pricing to /plans');
      expect(text).toContain('page /about');
      expect(text).toContain('renamed "Start free trial" to "Start your trial"');
      expect(text).toContain('moved from / to /plans');
      expect(text).toContain('step removed: Pricing');
      expect(text).toContain('step added: Plans');
      // the click step still names the old label
      expect(text).toContain('no call to action is labelled "Start free trial"');
    });

    it('flags missing targets but not pages the crawl skipped', () => {
      const next = clone();
      next.pages = next.pages.filter((p: { path: string }) => p.path !== '/pricing');
      expect(findBrokenSteps(parsed(next)).map((b) => b.reason)).toEqual([
        'page /pricing was not found'
      ]);
      next.crawl.skipped.push({ path: '/pricing', reason: 'out of scope' });
      expect(findBrokenSteps(parsed(next))[0]!.reason).toContain('not crawled');
      const diff = diffSpecs(parsed(SPEC), parsed(next));
      expect(renderDiffMarkdown(diff)).toContain('not re-checked');
    });
  });

  describe('more branches', () => {
    const parsed = (value: unknown) => {
      const r = parse(value);
      if (!r.ok) throw new Error(r.errors.join());
      return r.spec;
    };

    it('reports every kind of change between two crawls', () => {
      const before = clone();
      before.events = [
        {
          id: 'old',
          name: 'old_event',
          description: 'x',
          funnel: 'trial',
          step: 1,
          properties: [],
          placement: 'y'
        }
      ];
      before.funnels.push({
        id: 'gone',
        name: 'Gone',
        rationale: 'x',
        steps: [
          { label: 'A', kind: 'page', target: '/' },
          { label: 'B', kind: 'page', target: '/pricing' }
        ]
      });
      before.crawl.scope = {
        maxPages: 10,
        maxDepth: 1,
        include: [],
        exclude: [],
        robots: false,
        sitemap: false
      };
      const after = clone();
      after.events = [
        {
          id: 'new',
          name: 'new_event',
          description: 'x',
          funnel: 'trial',
          step: 1,
          properties: [
            { name: 'n', type: 'number', description: 'a' },
            { name: 'b', type: 'boolean', description: 'b' }
          ],
          placement: 'y'
        }
      ];
      after.pages = [after.pages[0], { path: '/new', title: 'Fresh', kind: 'other', summary: 's' }];
      after.pages.push({ ...before.pages[1], title: 'Plans', kind: 'product' });
      after.ctas = [{ ...after.ctas[0], target: null, priority: 3 }];
      after.funnels[0] = {
        ...after.funnels[0],
        name: 'Trial 2',
        priority: 1,
        track: false,
        steps: [...after.funnels[0].steps].reverse()
      };
      after.funnels = [
        after.funnels[0],
        {
          id: 'fresh',
          name: 'Fresh',
          rationale: 'x',
          steps: [
            { label: 'A', kind: 'page', target: '/' },
            { label: 'B', kind: 'page', target: '/pricing' }
          ]
        }
      ];
      const text = renderDiffMarkdown(diffSpecs(parsed(before), parsed(after)));
      expect(text).toContain('page /signup: Sign up');
      expect(text).toContain('page /new: Fresh');
      expect(text).toContain('Pricing (pricing) is now Plans (product)');
      expect(text).toContain('call to action "See pricing"');
      expect(text).toContain('now goes to no visible target (was /signup)');
      expect(text).toContain('priority 1 to 3');
      expect(text).toContain('funnel Gone');
      expect(text).toContain('funnel Fresh: 2 steps');
      expect(text).toContain('renamed from Trial');
      expect(text).toContain('no longer tracked');
      expect(text).toContain('steps reordered');
      expect(text).toContain('suggested event old_event');
      expect(text).toContain('suggested event new_event');
      expect(text).toContain('the scope differs from the last crawl');
      const none = diffSpecs(parsed(after), parsed(before));
      expect(renderDiffMarkdown(none)).toContain('now tracked');
      expect(renderDiffMarkdown(none)).toContain('a scope is now recorded');
    });

    it('notes a path that is untracked when re-checking, and a page that was added back', () => {
      const before = clone();
      const after = clone();
      after.crawl.blocked = [{ path: '/signup', reason: 'login wall' }];
      after.pages = after.pages.slice(0, 2);
      const diff = diffSpecs(parsed(before), parsed(after));
      expect(renderDiffMarkdown(diff)).toContain('page /signup: not re-checked');
    });

    it('renders events and flows with every optional part missing', () => {
      const p = clone();
      p.funnels[0].steps[2].target = 'done_event';
      p.events = [
        {
          id: 'e',
          name: 'done_event',
          description: 'Done.',
          funnel: 'trial',
          step: 3,
          properties: [
            { name: 'amount', type: 'number', description: 'n' },
            { name: 'paid', type: 'boolean', description: 'b' }
          ],
          placement: 'After payment.'
        },
        {
          id: 'f',
          name: 'plain_event',
          description: 'Plain.',
          funnel: 'trial',
          step: 1,
          properties: [],
          placement: 'Anywhere.'
        }
      ];
      p.flows = [
        {
          id: 'f1',
          name: 'Flow',
          testSite: 'https://staging.shop.example',
          approved: false,
          steps: [{ label: 'Go', action: 'visit', target: '/', data: 'none' }],
          success: { kind: 'event', target: 'ok', label: 'OK' },
          failures: [],
          cleanup: 'None needed.'
        }
      ];
      const md = renderSpecMarkdown(parsed(p));
      expect(md).toContain('amount: 0, paid: true');
      expect(md).toContain("window.vizoalica?.track('plain_event');");
      expect(md).not.toContain('Feeds funnel');
    });

    it('reports malformed events, flows and scope entries', () => {
      const p = clone();
      p.crawl.scope = 5;
      p.events = [
        { id: 'BAD', name: 'a', funnel: 'trial', step: 'x', properties: [{ name: 'Bad Name' }] },
        { id: 'BAD', name: 'a', funnel: 'trial', step: 1 },
        'nope'
      ];
      p.flows = [
        { id: 'BAD', funnel: 'nope', steps: [], success: {}, failures: [{}] },
        { id: 'BAD', approved: true, testSite: 'x', steps: [{}], success: { kind: 'page' } }
      ];
      const errors = errorsOf(p).join('\n');
      expect(errors).toContain('events #1 id');
      expect(errors).toContain('event name a is used twice');
      expect(errors).toContain('events #1 step');
      expect(errors).toContain('events #1 property 1 name');
      expect(errors).toContain('flows #1 approved');
      expect(errors).toContain('flows #1 funnel: nope');
      expect(errors).toContain('flows #1 steps: at least 1');
      expect(errors).toContain('flows #2 id');
      expect(errors).toContain('flows #2 testSite');
    });

    it('treats a scope with a missing list and a limit mismatch as notes', () => {
      const p = clone();
      p.crawl.limit = 10;
      p.crawl.scope = { maxPages: 2, maxDepth: 1, robots: true, sitemap: false };
      const r = parse(p);
      if (!r.ok) throw new Error(r.errors.join());
      expect(r.warnings.join(' ')).toContain('crawl.limit differs');
      expect(r.warnings.join(' ')).toContain('the scope allows 2');
      expect(renderSpecMarkdown(r.spec)).toContain('include everything; exclude nothing');
      expect(renderSpecMarkdown(r.spec)).toContain('sitemap not used');
    });

    it('matches a root pattern and escapes regex characters', () => {
      expect(matchesPattern('/', '/anything')).toBe(true);
      expect(matchesPattern('/a.b*', '/a.bc')).toBe(true);
      expect(matchesPattern('/a.b*', '/axbc')).toBe(false);
    });
  });
});
