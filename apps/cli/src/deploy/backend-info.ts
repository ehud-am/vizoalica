import { join } from 'node:path';
import {
  VaultError,
  type FetchLike,
  type Vault
} from '../../../local-ops-api/src/environments/vault.js';
import { workerJson } from '../../../local-ops-api/src/routes/websites.js';
import { expectedSchemaFrom } from '../../../local-ops-api/src/setup/state.js';
import { noTrace, type Trace } from '../../../local-ops-api/src/trace.js';
import { McpEnvironments, EnvironmentProblem } from '../mcp/environments.js';

export type BackendInfoDeps = {
  home: string;
  version: string;
  assetDir: string;
  out: (text: string) => void;
  err: (text: string) => void;
  vault: Vault;
  trace?: Trace | undefined;
  fetch?: FetchLike | undefined;
  now?: (() => Date) | undefined;
};

type Info = {
  workerVersion?: string | null;
  schema?: { applied?: number | null; expected?: number | null; status?: string } | null;
  health?: { database?: string; storage?: string } | null;
  learn?: { startUtc: string; endUtc: string; days: number; samplePercent: number } | null;
};

export type BackendInfoRequest = {
  environment: string;
  /** `--status`: read the backend and report its version, database, health, and learning mode. */
  status: boolean;
  /** `--learning-mode on|off`: print what to set (or remove) on the Worker; nothing is changed. */
  learningMode?: 'on' | 'off' | undefined;
  start?: string | undefined;
  duration?: string | undefined;
  samplePercent?: string | undefined;
};

function learningLine(
  name: string,
  learn: NonNullable<Info['learn']> | null | undefined,
  now: Date
): string {
  if (!learn)
    return `Learning mode: off (no VIZOALICA_LEARN_START on the Worker). Turn it on: vizoalica deploy ${name} --learning-mode on`;
  const open = now >= new Date(learn.startUtc) && now < new Date(learn.endUtc);
  const state = open ? 'open' : now < new Date(learn.startUtc) ? 'set but not open yet' : 'closed';
  return `Learning mode: ${state}, ${learn.startUtc.slice(0, 10)} to ${learn.endUtc.slice(0, 10)} UTC (${learn.days} days), ${learn.samplePercent}% of visits describe their pages.${
    open || now >= new Date(learn.endUtc)
      ? `\nNext: ask your assistant "/vizoalica learn" to propose a spec, then vizoalica spec apply ${name}. View the latest spec with: vizoalica spec show ${name}`
      : ''
  }`;
}

/**
 * `vizoalica deploy <environment> --status | --learning-mode on|off`: read-only. It reads the backend, or
 * prints what to set on the Worker for you to do yourself; it never changes the backend.
 */
export async function backendInfoCommand(
  request: BackendInfoRequest,
  deps: BackendInfoDeps
): Promise<number> {
  const { environment } = request;
  const now = (deps.now ?? (() => new Date()))();
  try {
    const start = request.start ?? now.toISOString().slice(0, 10);
    const days = request.duration ?? '14';
    const sample = request.samplePercent ?? '10';
    if (request.learningMode === 'on') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(Date.parse(`${start}T00:00:00Z`)))
        throw new EnvironmentProblem('--start must be a date such as 2026-12-01.');
      if (!/^\d+$/.test(days) || Number(days) < 1 || Number(days) > 90)
        throw new EnvironmentProblem('--duration must be a whole number from 1 to 90 (days).');
      if (!/^\d+$/.test(sample) || Number(sample) < 1 || Number(sample) > 100)
        throw new EnvironmentProblem('--sample-percent must be a whole number from 1 to 100.');
    }
    const environments = new McpEnvironments({
      homeDir: join(deps.home, '.config', 'vizoalica'),
      version: deps.version,
      expectedSchema: expectedSchemaFrom(join(deps.assetDir, 'schema')),
      vault: deps.vault,
      fetch: deps.fetch
    });
    const { ref, client } = await environments.target(environment);
    (deps.trace ?? noTrace)(`Environment ${ref.name} (${ref.role}, ${ref.url})`);
    const info = (await workerJson(client, '/v1/admin/backend')) as Info;
    const learn = info.learn ?? null;
    const lines: string[] = [];
    if (request.status) {
      const schema = info.schema;
      lines.push(
        `Environment: ${ref.name} (${ref.role}, ${ref.url})`,
        `Backend version: ${info.workerVersion ?? 'unknown'} (this command: ${deps.version})`,
        `Database schema: ${schema?.applied ?? 'unknown'} of ${schema?.expected ?? 'unknown'}${schema?.status ? ` (${schema.status})` : ''}`,
        `Health: database ${info.health?.database ?? 'unknown'}, storage ${info.health?.storage ?? 'unknown'}`,
        learningLine(ref.name, learn, now)
      );
    }
    if (request.learningMode === 'off') {
      lines.push(
        `Environment: ${ref.name}`,
        `Nothing was changed. To turn learning mode off, delete the variable VIZOALICA_LEARN_START on the "${ref.name}" Worker (Cloudflare dashboard: Workers & Pages, the Worker, Settings, Variables and Secrets). Pages stop describing themselves within an hour (the script is cached). ${learn ? '' : 'It is already off.'}`
      );
    } else if (request.learningMode === 'on') {
      lines.push(
        `Environment: ${ref.name}`,
        'Nothing was changed. Set these variables on the Worker yourself (Cloudflare dashboard: Workers & Pages, the Worker, Settings, Variables and Secrets), then save:',
        `  VIZOALICA_LEARN_START = ${request.start ?? now.toISOString().slice(0, 10)}`,
        `  VIZOALICA_LEARN_DAYS = ${request.duration ?? '14'}`,
        `  VIZOALICA_LEARN_SAMPLE = ${request.samplePercent ?? '10'}`,
        'They survive "vizoalica deploy --update". Websites that load /vizoalica.js from this backend pick the window up within an hour. While it is open, pages describe themselves only in browsers that did not deny analytics consent; the backend drops these events outside the window.',
        `Check with: vizoalica deploy ${ref.name} --status`,
        learn ? 'Learning mode is already set; these values replace it.' : ''
      );
    }
    deps.out(lines.filter(Boolean).join('\n') + '\n');
    return 0;
  } catch (error) {
    if (error instanceof EnvironmentProblem || error instanceof VaultError)
      deps.err(`${error.message}\n`);
    else
      deps.err(
        `The backend for "${environment}" did not answer. Check it with: vizoalica env check ${environment}\n`
      );
    return 1;
  }
}
