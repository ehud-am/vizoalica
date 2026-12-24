import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { environmentsPath, readEnvironments } from '../../local-ops-api/src/environments/file.js';

export type DoctorDeps = {
  home: string;
  env: NodeJS.ProcessEnv;
  nodeVersion: string;
  platform: NodeJS.Platform;
  out: (text: string) => void;
  err: (text: string) => void;
  /** The npm version, or undefined when npm cannot be run. Tests replace it. */
  npmVersion?: (() => Promise<string | undefined>) | undefined;
};

const USAGE = [
  'Usage: vizoalica doctor',
  '',
  'Checks this computer for what Vizoalica needs before you set it up: Node.js, the operating system,',
  'npm (which fetches Wrangler on first use), and how Cloudflare access and your environments file',
  'look. [read-only] It contacts nothing and prints no secret. To also contact each backend, run',
  '"vizoalica env check".'
].join('\n');

const defaultNpmVersion = (): Promise<string | undefined> =>
  new Promise((resolve) => {
    execFile('npm', ['--version'], { timeout: 15_000 }, (error, stdout) =>
      resolve(error ? undefined : stdout.trim())
    );
  });

type Line = { ok: boolean | 'info'; text: string };

/** `vizoalica doctor`: a read-only check of the prerequisites, with the fix for each one that fails. */
export async function doctorCommand(args: readonly string[], deps: DoctorDeps): Promise<number> {
  if (args[0] === 'help') {
    deps.out(`${USAGE}\n`);
    return 0;
  }
  if (args.length > 0) {
    deps.err(`Unexpected argument: ${args[0]}\n${USAGE}\n`);
    return 1;
  }
  const lines: Line[] = [];
  const major = Number(deps.nodeVersion.split('.')[0]);
  lines.push(
    major >= 22
      ? { ok: true, text: `Node.js ${deps.nodeVersion}` }
      : {
          ok: false,
          text: `Node.js ${deps.nodeVersion} is too old. Vizoalica needs Node.js 22 or newer: install one from https://nodejs.org.`
        }
  );
  lines.push(
    deps.platform === 'darwin' || deps.platform === 'linux'
      ? { ok: true, text: `Operating system: ${deps.platform === 'darwin' ? 'macOS' : 'Linux'}` }
      : {
          ok: false,
          text: 'Vizoalica runs on macOS and Linux. On Windows, use it inside WSL.'
        }
  );
  const npm = await (deps.npmVersion ?? defaultNpmVersion)();
  lines.push(
    npm
      ? { ok: true, text: `npm ${npm} (fetches Wrangler the first time you deploy)` }
      : {
          ok: false,
          text: 'npm cannot be run. It comes with Node.js; install Node.js from https://nodejs.org.'
        }
  );
  lines.push({
    ok: 'info',
    text: deps.env.CLOUDFLARE_API_TOKEN?.trim()
      ? 'Cloudflare: CLOUDFLARE_API_TOKEN is set, so deploys use it.'
      : 'Cloudflare: no CLOUDFLARE_API_TOKEN set. Deploys offer a browser sign-in. You need a Cloudflare account, with R2 enabled in its dashboard.'
  });
  const path = environmentsPath(join(deps.home, '.config', 'vizoalica'));
  const loaded = readEnvironments(path);
  if (loaded.status === 'broken')
    lines.push({
      ok: false,
      text: `The environments file cannot be used (${path}): ${loaded.reason}`
    });
  else
    lines.push({
      ok: 'info',
      text:
        loaded.entries.length === 0
          ? 'Environments: none yet. Add one with: vizoalica env add <name>'
          : `Environments: ${loaded.entries.map((entry) => entry.name).join(', ')}. Check them with: vizoalica env check`
    });

  const mark = (ok: Line['ok']) => (ok === true ? '[ok]  ' : ok === false ? '[fix] ' : '[info]');
  deps.out(`${lines.map((line) => `${mark(line.ok)} ${line.text}`).join('\n')}\n`);
  const failed = lines.filter((line) => line.ok === false).length;
  deps.out(
    failed === 0
      ? '\nThis computer is ready. Next: vizoalica env add <name>\n'
      : `\n${failed} to fix before you set up. Run "vizoalica doctor" again after.\n`
  );
  return failed === 0 ? 0 : 1;
}
