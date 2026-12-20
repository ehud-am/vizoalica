import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { deployCommand, type DeployDeps } from '../src/deploy-command.js';
import { defaultBackends, fakeWorkers, SECRETS, type FakeBackend } from './mcp-support.js';
import { tempHome, writePrivate } from './support.js';

function setup(backends: Record<string, FakeBackend> = defaultBackends()) {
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
  const deps: DeployDeps = {
    home,
    version: '9.9.0',
    assetDir: '/assets/dist',
    env: {},
    interactive: false,
    ask: async () => '',
    readStdin: async () => '',
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    vault: new Vault(vi.fn() as never),
    fetch: fetchMock as never
  };
  return { deps, text: () => out.join(''), errors: () => err.join('') };
}

describe('vizoalica deploy --status', () => {
  it('reports the backend version, schema and health', async () => {
    const t = setup();
    expect(await deployCommand(['prod', '--status'], t.deps)).toBe(0);
    expect(t.text()).toContain('Backend version: 9.9.0');
    expect(t.text()).toContain('Database schema: 12 of 12');
    expect(t.text()).toContain('Health: database ok, storage ok');
  });

  it('rejects wrong combinations and explains an unreachable backend', async () => {
    const t = setup();
    expect(await deployCommand(['prod', '--status', '--update'], t.deps)).toBe(1);
    expect(await deployCommand(['prod', '--duration', '3'], t.deps)).toBe(1);
    const down = setup({ prod: { fail: 'network' } });
    expect(await deployCommand(['prod', '--status'], down.deps)).toBe(1);
    expect(down.errors()).toContain('vizoalica env check prod');
  });
});
