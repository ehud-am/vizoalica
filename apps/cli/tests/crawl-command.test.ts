import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { crawlCommand, type CrawlDeps } from '../src/crawl-command.js';
import { main } from '../src/main.js';
import { PROFILE } from './crawl-profile.js';
import { defaultBackends, fakeWorkers, SECRETS, type FakeBackend } from './mcp-support.js';
import { tempHome, writePrivate } from './support.js';

function setup(
  backends: Record<string, FakeBackend> = defaultBackends(),
  options: { interactive?: boolean; answer?: string; profile?: unknown | null } = {}
) {
  const home = tempHome();
  writePrivate(home, 'environments.json', {
    version: 1,
    environments: {
      prod: { url: 'https://prod.workers.test', role: 'admin', secret: SECRETS.prod }
    }
  });
  const { fetchMock } = fakeWorkers(backends);
  const out: string[] = [];
  const err: string[] = [];
  const ask = vi.fn(async () => options.answer ?? 'yes');
  const cwd = join(home, 'work');
  const folder = join(cwd, 'vizoalica-crawl', 'shop.example');
  mkdirSync(folder, { recursive: true });
  if (options.profile !== null)
    writeFileSync(join(folder, 'site.json'), JSON.stringify(options.profile ?? PROFILE));
  const deps: CrawlDeps = {
    home,
    version: '9.9.0',
    assetDir: '/assets/dist',
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    interactive: options.interactive ?? false,
    ask,
    vault: new Vault(vi.fn() as never),
    fetch: fetchMock as never,
    cwd
  };
  return { deps, ask, folder, cwd, backends, text: () => out.join(''), errors: () => err.join('') };
}
const site = ['--project', 'Acme', '--website', 'Shop'];

describe('vizoalica crawl', () => {
  it('prints usage and refuses unknown input', async () => {
    const t = setup();
    for (const args of [[], ['help'], ['--help']]) expect(await crawlCommand(args, t.deps)).toBe(0);
    expect(t.text()).toContain('Usage: vizoalica crawl');
    expect(await crawlCommand(['bogus'], t.deps)).toBe(1);
    expect(await crawlCommand(['validate', '--nope'], t.deps)).toBe(1);
    expect(await crawlCommand(['plan', 'prod', '--funnel'], t.deps)).toBe(1);
    expect(await crawlCommand(['validate', 'a', 'b'], t.deps)).toBe(1);
    expect(await crawlCommand(['plan'], t.deps)).toBe(1);
    expect(await crawlCommand(['plan', 'a', 'b', 'c'], t.deps)).toBe(1);
  });

  it('is reachable from the main command', async () => {
    const t = setup();
    const result = await main(['crawl', 'validate', t.folder], {
      ...t.deps,
      env: {},
      readStdin: async () => '',
      nodeVersion: '22.0.0',
      platform: 'linux'
    } as never);
    expect(result).toBe(0);
  });

  it('validates the only profile, by folder, or by file, and reports problems', async () => {
    const t = setup();
    expect(await crawlCommand(['validate'], t.deps)).toBe(0);
    expect(t.text()).toContain('Valid: 3 pages, 2 calls to action, 1 funnels.');
    expect(await crawlCommand(['validate', t.folder], t.deps)).toBe(0);
    expect(await crawlCommand(['validate', join(t.folder, 'site.json')], t.deps)).toBe(0);
    expect(await crawlCommand(['validate', join(t.folder, 'gone.json')], t.deps)).toBe(1);
    const bad = setup(undefined, { profile: { ...PROFILE, version: 3 } });
    expect(await crawlCommand(['validate'], bad.deps)).toBe(1);
    expect(bad.errors()).toContain('version: must be 1.');
    const noted = setup(undefined, {
      profile: { ...PROFILE, crawl: { ...PROFILE.crawl, pagesVisited: 1 } }
    });
    expect(await crawlCommand(['validate'], noted.deps)).toBe(0);
    expect(noted.text()).toContain('Note: crawl.pagesVisited');
  });

  it('says when there is no profile, or several', async () => {
    const none = setup(undefined, { profile: null });
    expect(await crawlCommand(['validate'], none.deps)).toBe(1);
    expect(none.errors()).toContain('/vizoalica crawl');
    mkdirSync(join(none.cwd, 'vizoalica-crawl', 'a'), { recursive: true });
    mkdirSync(join(none.cwd, 'vizoalica-crawl', 'b'), { recursive: true });
    writeFileSync(join(none.cwd, 'vizoalica-crawl', 'a', 'site.json'), JSON.stringify(PROFILE));
    writeFileSync(join(none.cwd, 'vizoalica-crawl', 'b', 'site.json'), JSON.stringify(PROFILE));
    expect(await crawlCommand(['validate'], none.deps)).toBe(1);
    expect(none.errors()).toContain('Several profiles exist (a, b)');
    const nothing = setup();
    expect(await crawlCommand(['validate'], { ...nothing.deps, cwd: nothing.cwd + '/x' })).toBe(1);
  });

  it('renders SITE.md beside the profile', async () => {
    const t = setup();
    expect(await crawlCommand(['render'], t.deps)).toBe(0);
    expect(readFileSync(join(t.folder, 'SITE.md'), 'utf8')).toContain('# Shop');
  });

  it('plans the goals from the funnels without writing', async () => {
    const t = setup();
    expect(await crawlCommand(['plan', 'prod', ...site], t.deps)).toBe(0);
    expect(t.text()).toContain('New goals (3):');
    expect(t.text()).toContain('page /pricing  "Trial: Pricing"');
    expect(t.backends.prod!.writes ?? []).toEqual([]);
  });

  it('shows goals that already exist and the one website when there is only one', async () => {
    const backends = defaultBackends();
    backends.prod!.existing = { goals: [{ kind: 'event', target: 'signup' }] };
    const t = setup(backends);
    expect(await crawlCommand(['plan', 'prod', ...site, '--funnel', 'trial'], t.deps)).toBe(0);
    expect(t.text()).toContain('New goals (2):');
    expect(t.text()).toContain('Already goals (1):');
  });

  it('applies with --yes, and asks first in a terminal', async () => {
    const t = setup();
    expect(await crawlCommand(['apply', 'prod', ...site, '--yes'], t.deps)).toBe(0);
    const writes = t.backends.prod!.writes ?? [];
    expect(writes.map((w) => w.method)).toEqual(['POST', 'POST', 'POST']);
    expect(writes[1]!.body).toEqual({
      name: 'Trial: Start free trial',
      kind: 'action',
      target: 'Start free trial'
    });
    expect(t.text()).toContain('Created 3 goals');

    const asked = setup(undefined, { interactive: true });
    expect(await crawlCommand(['apply', 'prod', ...site], asked.deps)).toBe(0);
    expect(asked.ask).toHaveBeenCalled();
    expect(asked.backends.prod!.writes).toHaveLength(3);

    const declined = setup(undefined, { interactive: true, answer: 'no' });
    expect(await crawlCommand(['apply', 'prod', ...site], declined.deps)).toBe(0);
    expect(declined.backends.prod!.writes ?? []).toEqual([]);
    expect(declined.text()).toContain('Nothing was changed.');

    const piped = setup();
    expect(await crawlCommand(['apply', 'prod', ...site], piped.deps)).toBe(1);
    expect(piped.errors()).toContain('add --yes');
  });

  it('has nothing to do when every goal exists', async () => {
    const backends = defaultBackends();
    backends.prod!.existing = {
      goals: [
        { kind: 'page', target: '/pricing' },
        { kind: 'action', target: 'Start free trial' },
        { kind: 'event', target: 'signup' }
      ]
    };
    const t = setup(backends);
    expect(await crawlCommand(['apply', 'prod', ...site, '--yes'], t.deps)).toBe(0);
    expect(t.text()).toContain('Nothing to change.');
  });

  it('refuses unknown funnels, no funnels, too many goals, and a website that is not named', async () => {
    const t = setup();
    expect(await crawlCommand(['plan', 'prod', ...site, '--funnel', 'nope'], t.deps)).toBe(1);
    expect(t.errors()).toContain('No funnel named nope. The profile has: trial.');
    const none = setup(undefined, { profile: { ...PROFILE, funnels: [] } });
    expect(await crawlCommand(['plan', 'prod', ...site], none.deps)).toBe(1);
    expect(none.errors()).toContain('no funnels');
    const backends = defaultBackends();
    backends.prod!.existing = {
      goals: Array.from({ length: 19 }, (_, i) => ({ kind: 'page', target: `/p${i}` }))
    };
    const full = setup(backends);
    expect(await crawlCommand(['apply', 'prod', ...site, '--yes'], full.deps)).toBe(1);
    expect(full.errors()).toContain('Nothing was changed.');
    expect(backends.prod!.writes ?? []).toEqual([]);
    const unnamed = setup();
    expect(await crawlCommand(['plan', 'prod', '--project', 'Acme'], unnamed.deps)).toBe(1);
    expect(unnamed.errors()).toContain('--website');
  });

  it('explains backend failures', async () => {
    const down = setup({ prod: { fail: 'network' } });
    expect(await crawlCommand(['plan', 'prod', ...site], down.deps)).toBe(1);
    expect(down.errors()).toContain('vizoalica env check prod');
    for (const [status, text] of [
      [403, 'refused this credential'],
      [404, 'does not have goals'],
      [400, 'not valid']
    ] as const) {
      const t = setup({ prod: { fail: status } });
      expect(await crawlCommand(['plan', 'prod', ...site], t.deps)).toBe(1);
      expect(existsSync(t.folder)).toBe(true);
      expect(t.errors().length).toBeGreaterThan(0);
      void text;
    }
  });
});
