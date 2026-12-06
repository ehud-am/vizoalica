import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Run } from '@vizoalica/ops-core';
import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import type { DeployDeps } from '../src/deploy-command.js';
import { rotateCommand } from '../src/rotate-command.js';
import { tempHome, writePrivate } from './support.js';

const ACCOUNT = 'a'.repeat(32);
const OLD = 'old-admin-secret-0123456789abcdefghijklmnop';
const prod = { url: 'https://prod-vizoalica-worker.acme.workers.dev', role: 'admin', secret: OLD };

function setup(
  options: { answers?: string[]; interactive?: boolean; bulkFails?: boolean; noList?: boolean } = {}
) {
  const home = tempHome();
  const out: string[] = [];
  const err: string[] = [];
  const asked: string[] = [];
  const answers = [...(options.answers ?? [])];
  const calls: Array<{ args: readonly string[]; env?: Record<string, string>; stdin?: string }> =
    [];
  const stored: Record<string, string> = {};
  const run: Run = async (args, runOptions = {}) => {
    calls.push({ args, ...runOptions });
    if (args[0] === 'whoami')
      return options.noList
        ? {
            code: 1,
            stdout: '',
            stderr: '✘ [ERROR] Failed to automatically retrieve account IDs for the logged in user.'
          }
        : { code: 0, stdout: `│ Acme │ ${ACCOUNT} │`, stderr: '' };
    if (args[0] === 'secret' && args[1] === 'bulk') {
      if (options.bulkFails)
        return {
          code: 1,
          stdout: '',
          stderr:
            'A request to the Cloudflare API failed.\n\n  No access to the specified resource.'
        };
      Object.assign(stored, JSON.parse(runOptions.stdin ?? '{}'));
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 1, stdout: '', stderr: `unexpected ${args.join(' ')}` };
  };
  const deps: DeployDeps = {
    home,
    version: '0.7.0',
    assetDir: '/assets/dist',
    env: { CLOUDFLARE_API_TOKEN: 'cf-token' },
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    interactive: options.interactive ?? true,
    ask: async (question) => {
      asked.push(question.split('\n').pop()!);
      return answers.shift() ?? '';
    },
    readStdin: async () => '',
    vault: new Vault(vi.fn() as never),
    run,
    fetch: vi.fn(async (input: URL | string, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const ok =
        new Headers(init?.headers).get('authorization') ===
        `Bearer ${stored.VIZOALICA_ADMIN_SECRET}`;
      if (!ok) return Response.json({ error: 'unauthorized' }, { status: 401 });
      if (path === '/v1/admin/whoami')
        return Response.json({ role: 'admin', scope: {}, workerVersion: '0.7.0', features: {} });
      return Response.json({ workerVersion: '0.7.0', schema: { applied: 1, status: 'current' } });
    })
  };
  writePrivate(home, 'environments.json', { version: 1, environments: { prod } });
  const environments = () =>
    (
      JSON.parse(readFileSync(join(home, '.config', 'vizoalica', 'environments.json'), 'utf8')) as {
        environments: Record<string, { secret: unknown }>;
      }
    ).environments;
  return {
    deps,
    calls,
    stored,
    asked,
    environments,
    home,
    text: () => out.join(''),
    errors: () => err.join('')
  };
}

describe('vizoalica rotate', () => {
  it('replaces the token secret on the Worker, shows it once, and waits until it is saved', async () => {
    const t = setup({ answers: ['rotate', 'saved'] });
    expect(await rotateCommand(['prod', 'token'], t.deps)).toBe(0);
    const bulk = t.calls.find((call) => call.args[1] === 'bulk')!;
    expect(bulk.args).toEqual(['secret', 'bulk', '--name', 'prod-vizoalica-worker']);
    expect(bulk.env).toEqual({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT });
    expect(Object.keys(t.stored)).toEqual(['VIZOALICA_TOKEN_SECRET']);
    const text = t.text();
    expect(text).toContain('VIZOALICA_TOKEN_SECRET GitHub secret of each website');
    expect(text).toContain(`VIZOALICA_TOKEN_SECRET\n    ${t.stored.VIZOALICA_TOKEN_SECRET}\n`);
    expect(t.asked).toEqual([
      'Type "rotate" to continue: ',
      'When you have saved it, type "saved": '
    ]);
    expect(t.environments().prod!.secret).toBe(OLD);
  });

  it('rotates the admin secret into the environment file without printing it, and verifies it', async () => {
    const t = setup({ answers: ['rotate'] });
    expect(await rotateCommand(['prod', 'admin'], t.deps)).toBe(0);
    const secret = t.stored.VIZOALICA_ADMIN_SECRET!;
    expect(t.environments().prod!.secret).toBe(secret);
    expect(t.text()).not.toContain(secret);
    expect(t.text()).toContain('"prod" works with it.');
  });

  it('with --show-admin also shows the new admin key, and only for admin', async () => {
    const t = setup({ answers: ['rotate', 'saved'] });
    expect(await rotateCommand(['prod', 'admin', '--show-admin'], t.deps)).toBe(0);
    const secret = t.stored.VIZOALICA_ADMIN_SECRET!;
    expect(t.environments().prod!.secret).toBe(secret);
    expect(t.text()).toContain(`VIZOALICA_ADMIN_SECRET\n    ${secret}\n`);
    const wrong = setup();
    expect(await rotateCommand(['prod', 'digest', '--show-admin'], wrong.deps)).toBe(1);
    expect(wrong.errors()).toContain('--show-admin goes with rotating the admin key');
  });

  it('changes nothing unless confirmed, or when storing fails', async () => {
    const no = setup({ answers: ['no'] });
    expect(await rotateCommand(['prod', 'all'], no.deps)).toBe(1);
    expect(no.errors()).toContain('Nothing was rotated');
    expect(no.calls.some((call) => call.args[1] === 'bulk')).toBe(false);
    const failing = setup({ answers: ['rotate'], bulkFails: true });
    expect(await rotateCommand(['prod', 'admin'], failing.deps)).toBe(1);
    expect(failing.errors()).toContain('nothing was rotated');
    expect(failing.environments().prod!.secret).toBe(OLD);
  });

  it('without a terminal needs --yes and a new --secrets-file for secrets it has to hand over', async () => {
    const t = setup({ interactive: false });
    expect(await rotateCommand(['prod', 'token', '--yes'], t.deps)).toBe(1);
    expect(t.errors()).toContain('--secrets-file');
    expect(await rotateCommand(['prod', 'admin'], t.deps)).toBe(1);
    expect(t.errors()).toContain('--yes');
    const file = join(t.home, 'new-secrets.env');
    expect(await rotateCommand(['prod', 'digest', '--yes', '--secrets-file', file], t.deps)).toBe(
      0
    );
    expect(readFileSync(file, 'utf8')).toBe(
      `VIZOALICA_ANALYTICS_DIGEST_SECRET=${t.stored.VIZOALICA_ANALYTICS_DIGEST_SECRET}\n`
    );
    expect(t.text()).not.toContain(t.stored.VIZOALICA_ANALYTICS_DIGEST_SECRET!);
  });

  it('refuses an unknown environment or secret, and a role that is not admin', async () => {
    const t = setup();
    expect(await rotateCommand(['nope', 'token'], t.deps)).toBe(1);
    expect(t.errors()).toContain('no environment named "nope"');
    expect(await rotateCommand(['prod', 'password'], t.deps)).toBe(1);
    expect(t.errors()).toContain('<admin|token|digest|all>');
    writePrivate(t.home, 'environments.json', {
      version: 1,
      environments: { prod: { ...prod, role: 'analyst' } }
    });
    expect(await rotateCommand(['prod', 'token'], t.deps)).toBe(1);
    expect(t.errors()).toContain('Only its administrator');
    expect(existsSync(join(t.home, 'new-secrets.env'))).toBe(false);
  });

  it('asks for the Worker name when the address is a custom domain', async () => {
    const t = setup();
    writePrivate(t.home, 'environments.json', {
      version: 1,
      environments: { prod: { ...prod, url: 'https://analytics.example.com' } }
    });
    expect(await rotateCommand(['prod', 'token'], t.deps)).toBe(1);
    expect(t.errors()).toContain('--worker <name>');
  });

  it('asks for the account when the token cannot list accounts, then remembers it', async () => {
    const t = setup({
      noList: true,
      answers: ['not-an-id', ACCOUNT.toUpperCase(), 'rotate', 'saved', 'saved']
    });
    expect(await rotateCommand(['prod', 'token'], t.deps)).toBe(0);
    expect(t.errors()).toContain('32 letters');
    expect(t.text()).not.toContain('did not recognize');
    const bulk = t.calls.find((call) => call.args[1] === 'bulk')!;
    expect(bulk.env).toEqual({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT });
    // The next run needs neither the lookup nor the question.
    const whoamis = t.calls.filter((call) => call.args[0] === 'whoami').length;
    t.asked.length = 0;
    expect(await rotateCommand(['prod', 'digest', '--yes'], t.deps)).toBe(0);
    expect(t.calls.filter((call) => call.args[0] === 'whoami')).toHaveLength(whoamis);
    expect(t.asked).toEqual(['When you have saved it, type "saved": ']);
  });

  it('uses --account or CLOUDFLARE_ACCOUNT_ID without looking accounts up, and needs one without a terminal', async () => {
    const t = setup({ noList: true, interactive: false });
    const file = (n: number) => join(t.home, `s${n}.env`);
    expect(await rotateCommand(['prod', 'token', '--yes', '--secrets-file', file(1)], t.deps)).toBe(
      1
    );
    expect(t.errors()).toContain('--account <id>');
    expect(
      await rotateCommand(
        ['prod', 'token', '--yes', '--secrets-file', file(2), '--account', ACCOUNT],
        t.deps
      )
    ).toBe(0);
    const other = setup({ noList: true, interactive: false });
    other.deps.env = { ...other.deps.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
    expect(await rotateCommand(['prod', 'admin', '--yes'], other.deps)).toBe(0);
    expect(other.calls.some((call) => call.args[0] === 'whoami')).toBe(false);
  });

  it('says what to check when Cloudflare refuses the change', async () => {
    const t = setup({ answers: ['rotate'], bulkFails: true });
    expect(await rotateCommand(['prod', 'token'], t.deps)).toBe(1);
    expect(t.errors()).toContain('the token lacks Workers Scripts: Edit');
    expect(t.errors()).toContain('--account <id>');
  });

  it('refuses a secrets file it could not write before changing anything', async () => {
    const t = setup({ interactive: false });
    const args = ['prod', 'token', '--yes', '--secrets-file'];
    expect(await rotateCommand([...args, join(t.home, 'missing', 's.env')], t.deps)).toBe(1);
    expect(t.errors()).toContain('does not exist or cannot be written to');
    expect(await rotateCommand([...args, t.home], t.deps)).toBe(1);
    expect(t.errors()).toContain('already exists');
    expect(t.calls.some((call) => call.args[1] === 'bulk')).toBe(false);
  });

  it.skipIf(process.getuid?.() === 0)(
    'shows the new administrator secret when the environment file cannot be updated',
    async () => {
      const t = setup({ answers: ['rotate', 'saved'] });
      const folder = join(t.home, '.config', 'vizoalica');
      chmodSync(folder, 0o500);
      try {
        expect(await rotateCommand(['prod', 'admin'], t.deps)).toBe(0);
      } finally {
        chmodSync(folder, 0o700);
      }
      const secret = t.stored.VIZOALICA_ADMIN_SECRET!;
      expect(t.errors()).toContain('could not be updated');
      expect(t.text()).toContain(`VIZOALICA_ADMIN_SECRET\n    ${secret}\n`);
      expect(t.environments().prod!.secret).toBe(OLD);
    }
  );
});
