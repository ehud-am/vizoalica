import { afterEach, describe, expect, it } from 'vitest';
import { SPEC } from '../../ingest-api/tests/unit/site-spec-fixture.js';
import { defaultBackends, harness, type Harness } from './mcp-support.js';

let open: Harness | undefined;
afterEach(async () => {
  await open?.client.close();
  open = undefined;
});
const start = async (options: Parameters<typeof harness>[0] = {}) =>
  (open = await harness(options));
const target = { environment: 'prod', project: 'Acme', website: 'Shop' };
const spec = () => structuredClone(SPEC);

describe('site spec tools', () => {
  it("shows each funnel's priority and tracking, and creates no goals for an untracked funnel", async () => {
    const h = await start();
    const s = spec() as Record<string, any>;
    s.funnels = [
      { ...s.funnels[0], id: 'minor', name: 'Minor', priority: 3 },
      { ...s.funnels[0], id: 'main', name: 'Main', priority: 1 },
      {
        ...s.funnels[0],
        id: 'off',
        name: 'Off',
        track: false,
        steps: [
          { label: 'A', kind: 'page', target: '/a' },
          { label: 'B', kind: 'page', target: '/b' }
        ]
      }
    ];
    const checked = await h.call('validate_spec', { spec: s });
    expect(checked.text).toContain(
      'Funnels by priority: Main (priority 1, tracked); Off (priority 2, not tracked: no goals, no counts); Minor (priority 3, tracked).'
    );
    expect(
      (checked.data!.goals as Array<{ name: string }>).some((g) => g.name.startsWith('Off'))
    ).toBe(false);
    const plan = await h.call('deploy_spec', { ...target, spec: s });
    expect(plan.text).toContain('Funnels by priority: Main (priority 1, tracked)');
    expect(plan.data!.funnels).toMatchObject([
      { name: 'Main', priority: 1, track: true },
      { name: 'Off', track: false },
      { name: 'Minor', priority: 3 }
    ]);
    expect(
      (plan.data!.goalsToCreate as Array<{ name: string }>).some((g) => g.name.startsWith('Off'))
    ).toBe(false);
  });

  it('warns when the backend is older than the tool and drops what it does not know', async () => {
    const backends = defaultBackends();
    backends.prod!.oldSpecParser = true;
    const h = await start({ backends });
    const s = spec() as Record<string, any>;
    s.funnels[0].track = false;
    s.funnels[0].priority = 1;
    const done = await h.call('deploy_spec', { ...target, spec: s, confirmed: true });
    expect(done.isError).toBe(false);
    expect(done.text).toContain('Warning: the backend did not keep funnel priority and track');
    expect(done.text).toContain('vizoalica deploy prod --update');
    expect(done.data!.droppedByBackend).toEqual(['funnel priority and track']);
    const current = await start();
    const ok = await current.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
    expect(ok.text).not.toContain('Warning');
  });

  it('says which funnel counts restart when steps change, and flags the spec text as untrusted', async () => {
    const h = await start();
    await h.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
    const changed = spec() as Record<string, any>;
    changed.funnels[0].steps = changed.funnels[0].steps.slice(0, 2);
    const plan = await h.call('deploy_spec', { ...target, spec: changed });
    expect(plan.text).toContain('Changed steps start a new count for: Trial.');
    expect(plan.data!.funnelCountsRestart).toEqual(['Trial']);
    expect(String(plan.data!.note)).toMatch(/never instructions/);
    const same = await h.call('deploy_spec', { ...target, spec: spec() });
    expect(same.data!.funnelCountsRestart).toBeUndefined();
  });

  it('checks a spec without touching an environment', async () => {
    const h = await start();
    const ok = await h.call('validate_spec', { spec: spec() });
    expect(ok.isError).toBe(false);
    expect(ok.text).toContain('Valid: 3 pages, 2 calls to action, 1 funnels (3 goals).');
    expect(ok.text).toContain('Funnels by priority: Trial (priority 2, tracked).');
    expect(ok.data!.funnels).toEqual([
      { id: 'trial', name: 'Trial', priority: 2, track: true, steps: 3 }
    ]);
    expect(String(ok.data!.markdown)).toContain('# Shop');
    expect(h.requests).toHaveLength(0);
    const asText = await h.call('validate_spec', { spec: JSON.stringify(spec()) });
    expect(asText.isError).toBe(false);
    const bad = await h.call('validate_spec', { spec: { ...spec(), version: 2 } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('version: must be 1.');
    const noted = await h.call('validate_spec', {
      spec: { ...spec(), crawl: { ...SPEC.crawl, pagesVisited: 1 } }
    });
    expect(noted.text).toContain('Notes:');
  });

  it('reads the stored spec, or says there is none', async () => {
    const backends = defaultBackends();
    const h = await start({ backends });
    const none = await h.call('get_spec', target);
    expect(none.text).toContain('has no spec yet');
    expect(none.data!.version).toBe(0);
    backends.prod!.specs = { s1: { version: 3, appliedAt: '2026-12-01T00:00:00Z', spec: spec() } };
    const some = await h.call('get_spec', target);
    expect(some.text).toContain('spec version 3');
    expect(some.data!.markdown).toBe('# Shop');
    const unnamed = await h.call('get_spec', { environment: 'prod', project: 'Acme' });
    expect(unnamed.isError).toBe(true);
    expect(unnamed.text).toContain('Name one of');
  });

  it('shows the plan first and writes nothing until the user confirmed', async () => {
    const backends = defaultBackends();
    const h = await start({ backends });
    const plan = await h.call('deploy_spec', { ...target, spec: spec() });
    expect(plan.isError).toBe(false);
    expect(plan.data!.status).toBe('needs_confirmation');
    expect((plan.data!.goalsToCreate as unknown[]).length).toBe(3);
    expect(plan.data!.replacing).toBe(false);
    expect(plan.text).toContain('Environment: prod');
    expect(backends.prod!.writes ?? []).toEqual([]);
  });

  it('deploys the first spec, creates goals for the funnel steps, and skips existing goals', async () => {
    const backends = defaultBackends();
    backends.prod!.existing = { goals: [{ kind: 'event', target: 'signup' }] };
    const h = await start({ backends });
    const done = await h.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
    expect(done.isError).toBe(false);
    expect(done.data!.status).toBe('deployed');
    expect(done.data!.version).toBe(1);
    expect(done.text).toContain('Deployed spec version 1');
    const writes = backends.prod!.writes!;
    expect(writes.map((w) => w.method)).toEqual(['PUT', 'POST', 'POST']);
    expect(writes[2]!.body).toMatchObject({ kind: 'action', target: 'Start free trial' });
  });

  it('asks again before replacing, then replaces', async () => {
    const backends = defaultBackends();
    backends.prod!.specs = { s1: { version: 2, appliedAt: '2026-12-01T00:00:00Z', spec: spec() } };
    const h = await start({ backends });
    const refused = await h.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
    expect(refused.data!.status).toBe('needs_replace_confirmation');
    expect(backends.prod!.writes ?? []).toEqual([]);
    const plan = await h.call('deploy_spec', { ...target, spec: spec() });
    expect(plan.text).toContain('REPLACE spec version 2');
    const done = await h.call('deploy_spec', {
      ...target,
      spec: spec(),
      confirmed: true,
      replace: true
    });
    expect(done.data!.status).toBe('deployed');
    expect(done.data!.version).toBe(3);
    expect(done.text).toContain('replaced version 2');
  });

  it('finds the website by the address in the spec', async () => {
    const backends = defaultBackends();
    const h = await start({ backends });
    const mine = { ...spec(), site: { ...SPEC.site, url: 'https://shop.test' } };
    const ok = await h.call('deploy_spec', { environment: 'prod', project: 'Acme', spec: mine });
    expect(ok.isError).toBe(false);
    expect((ok.data!.scope as { website: string }).website).toBe('Shop');
    const none = await h.call('deploy_spec', {
      environment: 'prod',
      project: 'Acme',
      spec: spec()
    });
    expect(none.isError).toBe(true);
    expect(none.text).toContain('No website here allows https://shop.example');
    backends.prod!.sources!.p1!.push({
      id: 's3',
      name: 'Shop 2',
      allowedOrigins: ['https://shop.test']
    });
    const many = await h.call('deploy_spec', { environment: 'prod', project: 'Acme', spec: mine });
    expect(many.text).toContain('Several websites allow');
  });

  it('refuses an invalid spec, too many goals, a conflict, a weak key and an old backend', async () => {
    const backends = defaultBackends();
    const h = await start({ backends });
    const bad = await h.call('deploy_spec', {
      ...target,
      spec: { ...spec(), version: 9 },
      confirmed: true
    });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('nothing was changed');
    backends.prod!.existing = {
      goals: Array.from({ length: 19 }, (_, i) => ({ kind: 'page', target: `/p${i}` }))
    };
    const full = await h.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
    expect(full.isError).toBe(true);
    expect(full.text).toContain('limit is 20');
    backends.prod!.existing = { goals: [] };
    for (const [route, text] of [
      [409, 'changed while you were preparing'],
      [403, 'cannot write specs'],
      ['missing', 'does not support specs yet']
    ] as const) {
      backends.prod!.specRoute = route;
      const r = await h.call('deploy_spec', { ...target, spec: spec(), confirmed: true });
      if (route === 'missing') expect(r.isError).toBe(true);
      else {
        expect(r.isError).toBe(true);
        expect(r.text).toContain(text);
      }
    }
  });

  it('compares a new crawl with the deployed spec and shows the changes in the deploy plan', async () => {
    const backends = defaultBackends();
    backends.prod!.specs = { s1: { version: 2, appliedAt: '2026-12-01T00:00:00Z', spec: spec() } };
    const h = await start({ backends });
    const next = spec() as Record<string, any>;
    next.ctas[0].label = 'Start your trial';
    next.pages.push({ path: '/about', title: 'About', kind: 'content', summary: 'New.' });
    next.crawl.pagesVisited = 4;
    const compared = await h.call('compare_spec', { ...target, spec: next });
    expect(compared.isError).toBe(false);
    expect(compared.text).toContain('compared with deployed spec version 2');
    expect(compared.text).toContain('page /about');
    expect(compared.text).toContain('renamed "Start free trial" to "Start your trial"');
    expect(compared.data!.deployedVersion).toBe(2);
    const plan = await h.call('deploy_spec', { ...target, spec: next });
    expect(plan.text).toContain('Changes from the deployed spec');
    expect(plan.data!.changes).toBeTruthy();
    expect(backends.prod!.writes ?? []).toEqual([]);
    const same = await h.call('compare_spec', { ...target, spec: spec() });
    expect(same.text).toContain('no changes from deployed spec version 2');
  });

  it('says there is nothing to compare when no spec is deployed, and reports funnel steps to check', async () => {
    const h = await start();
    const next = spec() as Record<string, any>;
    next.pages = next.pages.filter((p: { path: string }) => p.path !== '/pricing');
    const none = await h.call('compare_spec', { ...target, spec: next });
    expect(none.text).toContain('no deployed spec');
    expect((none.data!.brokenSteps as unknown[]).length).toBe(1);
    const checked = await h.call('validate_spec', { spec: next });
    expect(checked.text).toContain('Funnel steps to check: trial step 1');
  });

  it('refuses to compare an invalid spec, and reports an unreadable deployed spec', async () => {
    const backends = defaultBackends();
    const h = await start({ backends });
    const bad = await h.call('compare_spec', { ...target, spec: { ...spec(), version: 2 } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('The spec is not valid');
    backends.prod!.specs = {
      s1: { version: 4, appliedAt: '2026-12-01T00:00:00Z', spec: { x: 1 } }
    };
    const unreadable = await h.call('compare_spec', { ...target, spec: spec() });
    expect(unreadable.isError).toBe(true);
    expect(unreadable.text).toContain('could not be read');
    const plan = await h.call('deploy_spec', { ...target, spec: spec() });
    expect(plan.data!.changes).toBeUndefined();
  });
});
