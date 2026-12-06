import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { help, main, type MainDeps } from '../src/main.js';
import { fakeDeps } from './support.js';

function deps(overrides: Partial<MainDeps> = {}) {
  return Object.assign(fakeDeps(), {
    interactive: false,
    ask: async () => '',
    readStdin: async () => '',
    vault: new Vault(vi.fn() as never),
    nodeVersion: '22.12.0',
    platform: 'darwin' as NodeJS.Platform,
    ...overrides
  });
}

describe('main --verbose', () => {
  it('prints timed diagnostics only when asked, wherever the flag is', async () => {
    const quiet = deps();
    expect(await main(['env', 'list'], quiet)).toBe(0);
    expect(quiet.output.join('')).not.toContain('[verbose');

    for (const argv of [
      ['--verbose', 'env', 'list'],
      ['env', 'list', '--verbose']
    ]) {
      const loud = deps();
      expect(await main(argv, loud)).toBe(0);
      const text = loud.output.join('');
      expect(text).toMatch(/\[verbose \+\d+ms\] vizoalica 9\.9\.9, Node\.js 22\.12\.0, darwin/);
      expect(text).toContain('Command: env list');
      expect(text).toContain('Environments file:');
      expect(text).toContain('No environments yet');
    }
    expect(help()).toContain('--verbose');
  });

  it('says whether the Cloudflare token is set without ever printing it', async () => {
    const d = deps({ env: { CLOUDFLARE_API_TOKEN: 'super-secret-token' } });
    await main(['env', 'list', '--verbose'], d);
    const text = d.output.join('');
    expect(text).toContain('CLOUDFLARE_API_TOKEN set');
    expect(text).not.toContain('super-secret-token');
  });
});

describe('main', () => {
  it('prints the version', async () => {
    for (const flag of ['--version', '-v', 'version']) {
      const d = deps();
      expect(await main([flag], d)).toBe(0);
      expect(d.output.join('')).toBe('9.9.9\n');
    }
  });

  it("answers <command> --help and -h with that command's usage, and accepts --option=value", async () => {
    for (const argv of [
      ['env', '--help'],
      ['deploy', '-h'],
      ['rotate', 'prod', 'admin', '--help'],
      ['spec', '-h'],
      ['mcp', '--help'],
      ['skill', '-h'],
      ['console', '--help']
    ]) {
      const d = deps();
      expect(await main(argv, d)).toBe(0);
      expect(d.output.join('')).toContain('Usage: vizoalica');
    }
    const d = deps();
    expect(await main(['deploy', 'prod', '--status', '--duration=3'], d)).toBe(1);
    expect(d.errors.join('')).toContain('Unexpected argument: --duration');
  });

  it('folds learning mode into deploy and retires the standalone command', async () => {
    const gone = deps();
    expect(await main(['learning-mode', 'status', 'prod'], gone)).toBe(1);
    expect(gone.errors.join('')).toContain('Unknown command: learning-mode');
    const bad = deps();
    expect(await main(['deploy', 'prod', '--learning-mode', 'maybe'], bad)).toBe(1);
    expect(bad.errors.join('')).toContain('--learning-mode is enable or disable');
    const both = deps();
    expect(await main(['deploy', 'prod', '--status', '--learning-mode', 'enable'], both)).toBe(1);
    const stray = deps();
    expect(await main(['deploy', 'prod', '--duration', '3'], stray)).toBe(1);
    expect(stray.errors.join('')).toContain('--duration goes with --learning-mode enable');
    const mixed = deps();
    expect(await main(['deploy', 'prod', '--status', '--update'], mixed)).toBe(1);
    expect(mixed.errors.join('')).toContain('does not go with --update');
    const nameless = deps();
    expect(await main(['deploy', '--status'], nameless)).toBe(1);
  });

  it('prints help for help, --help, and no command', async () => {
    for (const argv of [['help'], ['--help'], ['-h'], []]) {
      const d = deps();
      expect(await main(argv, d)).toBe(0);
      expect(d.output.join('')).toContain('vizoalica console');
    }
    expect(help()).toContain('--version');
    expect(help()).toContain('https://vizoalica.dev');
  });

  it('refuses an old Node with one plain message and no stack', async () => {
    const d = deps({ nodeVersion: '20.11.1' });
    expect(await main(['console'], d)).toBe(1);
    expect(d.errors.join('')).toContain('Node.js 22 or newer');
    expect(d.errors.join('')).toContain('20.11.1');
    expect(d.errors.join('')).not.toMatch(/\n\s+at /);
  });

  it('refuses other platforms plainly', async () => {
    const d = deps({ platform: 'win32' });
    expect(await main(['console'], d)).toBe(1);
    expect(d.errors.join('')).toContain('macOS and Linux');
    for (const platform of ['darwin', 'linux'] as const) {
      const ok = deps({ platform });
      ok.stop();
      expect(await main(['console', '--no-open'], ok)).toBe(0);
    }
  });

  it('rejects an unknown command with a hint', async () => {
    const d = deps();
    expect(await main(['frobnicate'], d)).toBe(1);
    expect(d.errors.join('')).toContain('Unknown command: frobnicate');
    expect(d.errors.join('')).toContain('vizoalica help');
  });

  it('points commands that need a checkout at the checkout', async () => {
    for (const command of ['connect', 'demo']) {
      const d = deps();
      expect(await main([command], d)).toBe(2);
      expect(d.errors.join('')).toContain(`vizoalica ${command}`);
      expect(d.errors.join('')).toContain('git clone');
    }
  });

  it('says what replaced a retired command', async () => {
    for (const [command, replacement] of [
      ['install', 'vizoalica env add'],
      ['backend', 'vizoalica deploy <name> --update']
    ]) {
      const d = deps();
      expect(await main([command!], d)).toBe(2);
      expect(d.errors.join('')).toContain(`"vizoalica ${command}" was retired`);
      expect(d.errors.join('')).toContain(replacement!);
    }
    const gone = deps();
    expect(await main(['deploy-pages'], gone)).toBe(1);
    expect(gone.errors.join('')).toContain('Unknown command');
  });

  it('rejects unexpected console arguments', async () => {
    const d = deps();
    expect(await main(['console', '--bogus'], d)).toBe(1);
    expect(d.errors.join('')).toContain('Unexpected argument: --bogus');
  });

  it('opens the browser unless told not to, and stops on the first interrupt', async () => {
    const opened = deps();
    opened.stop();
    expect(await main(['console'], opened)).toBe(0);
    expect(opened.opened).toEqual(['http://127.0.0.1:4318']);
    expect(opened.closed.value).toBe(true);
    const quiet = deps();
    quiet.stop();
    expect(await main(['run', '--no-open'], quiet)).toBe(0);
    expect(quiet.opened).toEqual([]);
  });

  it('tells the user when the port is busy', async () => {
    const d = deps({
      listen: async () => {
        throw new Error('port_in_use');
      }
    });
    expect(await main(['console'], d)).toBe(1);
    expect(d.errors.join('')).toContain('A console is probably running already');
    expect(d.errors.join('')).toContain('http://127.0.0.1:4318');
  });
});
