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
};

type Info = {
  workerVersion?: string | null;
  schema?: { applied?: number | null; expected?: number | null; status?: string } | null;
  health?: { database?: string; storage?: string } | null;
};

export type BackendInfoRequest = {
  environment: string;
};

/** `vizoalica deploy <environment> --status`: read-only. It reads the backend and never changes it. */
export async function backendInfoCommand(
  request: BackendInfoRequest,
  deps: BackendInfoDeps
): Promise<number> {
  const { environment } = request;
  try {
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
    const schema = info.schema;
    const lines = [
      `Environment: ${ref.name} (${ref.role}, ${ref.url})`,
      `Backend version: ${info.workerVersion ?? 'unknown'} (this command: ${deps.version})`,
      `Database schema: ${schema?.applied ?? 'unknown'} of ${schema?.expected ?? 'unknown'}${schema?.status ? ` (${schema.status})` : ''}`,
      `Health: database ${info.health?.database ?? 'unknown'}, storage ${info.health?.storage ?? 'unknown'}`
    ];
    deps.out(lines.join('\n') + '\n');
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
