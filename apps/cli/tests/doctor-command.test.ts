import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { help, main, type MainDeps } from '../src/main.js';
import { fakeDeps, tempHome } from './support.js';

function deps(overrides: Partial<MainDeps> = {}) {
  return Object.assign(fakeDeps(), {
    interactive: false,
    ask: async () => '',
    readStdin: async () => '',
    vault: new Vault(vi.fn() as never),
    nodeVersion: '22.12.0',
    platform: 'darwin' as NodeJS.Platform,
    npmVersion: async () => '10.9.0',
    ...overrides
  });
}

describe('vizoalica doctor', () => {
  it('passes on a ready computer and points to the next step', async () => {
    const d = deps();
    expect(await main(['doctor'], d)).toBe(0);
    const text = d.output.join('');
    expect(text).toContain('[ok]   Node.js 22.12.0');
    expect(text).toContain('[ok]   Operating system: macOS');
    expect(text).toContain('[ok]   npm 10.9.0');
    expect(text).toContain('Environments: none yet');
    expect(text).toContain('Next: vizoalica env add <name>');
    expect(help()).toContain('doctor');
  });

  it('says what to fix for an old Node.js, Windows and a missing npm, and fails', async () => {
    const d = deps({
      nodeVersion: '20.1.0',
      platform: 'win32',
      npmVersion: async () => undefined
    });
    expect(await main(['doctor'], d)).toBe(1);
    const text = d.output.join('');
    expect(text).toContain('Node.js 20.1.0 is too old');
    expect(text).toContain('use it inside WSL');
    expect(text).toContain('npm cannot be run');
    expect(text).toContain('3 to fix');
  });

  it('says whether the Cloudflare token is set without printing it', async () => {
    const d = deps({ env: { CLOUDFLARE_API_TOKEN: 'super-secret-token' } });
    await main(['doctor'], d);
    const text = d.output.join('');
    expect(text).toContain('CLOUDFLARE_API_TOKEN is set');
    expect(text).not.toContain('super-secret-token');
  });

  it('reports a broken environments file, and rejects extra arguments', async () => {
    const home = tempHome();
    const dir = join(home, '.config', 'vizoalica');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'environments.json'), '{ not json');
    const d = deps({ home });
    expect(await main(['doctor'], d)).toBe(1);
    expect(d.output.join('')).toContain('The environments file cannot be used');
    const e = deps();
    expect(await main(['doctor', 'now'], e)).toBe(1);
    expect(e.errors.join('')).toContain('Unexpected argument: now');
  });
});
