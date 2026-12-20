import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  VaultError,
  type FetchLike,
  type Vault
} from '../../local-ops-api/src/environments/vault.js';
import { workerJson } from '../../local-ops-api/src/routes/websites.js';
import { expectedSchemaFrom } from '../../local-ops-api/src/setup/state.js';
import { noTrace, type Trace } from '../../local-ops-api/src/trace.js';
import {
  funnelGoals,
  parseSiteProfile,
  planGoals,
  PROFILE_FILE,
  renderSiteMarkdown,
  SUMMARY_FILE,
  type GoalDraft,
  type SiteProfile
} from './crawl/site-profile.js';
import { McpEnvironments, EnvironmentProblem } from './mcp/environments.js';
import { locate } from './mcp/server.js';
import type { Ask } from './prompt.js';

export type CrawlDeps = {
  home: string;
  version: string;
  assetDir: string;
  out: (text: string) => void;
  err: (text: string) => void;
  interactive: boolean;
  ask: Ask;
  vault: Vault;
  cwd?: string | undefined;
  trace?: Trace | undefined;
  fetch?: FetchLike | undefined;
};

const USAGE = [
  'Usage: vizoalica crawl <command>',
  '',
  'An AI assistant crawls a website with a browser, read-only, and writes a site profile: what the site does,',
  'its pages, its calls to action, and funnels worth modeling. Start it in your assistant:',
  '  /vizoalica crawl https://example.com',
  'The assistant writes vizoalica-crawl/<host>/site.json. These commands check it, show it, and turn the',
  'funnels you approve into goals. The profile never holds personal data.',
  'Changes nothing: validate, plan. Writes local files: render. Writes to the backend: apply.',
  '',
  '  validate [file]                  Check the profile (default: the only vizoalica-crawl/*/site.json).',
  '  render [file]                    Write SITE.md, the profile in plain words, beside it.',
  '  plan <environment> [file] [--funnel <id,id>] [--project <p>] [--website <w>]',
  '      Show the goals that applying would create from the funnels (default: all of them).',
  '  apply <environment> [file] [--funnel <id,id>] [--project <p>] [--website <w>] [--yes]',
  '      Create those goals on the website. Needs an administrator or website owner credential.',
  '      Nothing is changed or removed apart from the new goals.',
  '',
  'Guide: https://vizoalica.dev/operations/crawl'
].join('\n');

const VALUE_FLAGS = new Set(['--project', '--website', '--funnel']);
const BOOLEAN_FLAGS = new Set(['--yes']);

type Parsed =
  { positional: string[]; flags: Map<string, string>; bool: Set<string> } | { error: string };

function parse(args: readonly string[]): Parsed {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  const bool = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (BOOLEAN_FLAGS.has(arg)) bool.add(arg);
    else if (VALUE_FLAGS.has(arg)) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) return { error: `${arg} needs a value.` };
      flags.set(arg, value);
      index += 1;
    } else if (arg.startsWith('--')) return { error: `Unknown option: ${arg}` };
    else positional.push(arg);
  }
  return { positional, flags, bool };
}

class Refusal extends Error {}

function explain(error: unknown, environment: string): string {
  if (
    error instanceof Refusal ||
    error instanceof EnvironmentProblem ||
    error instanceof VaultError
  )
    return error.message;
  const code = error instanceof Error ? error.message : '';
  if (code === 'access_revoked')
    return `The backend for "${environment}" refused this credential. Creating goals needs an administrator or website owner credential; check it with: vizoalica env check ${environment}`;
  if (code === 'not_found')
    return `The backend for "${environment}" does not have goals yet. Update it with: vizoalica deploy ${environment} --update`;
  if (code === 'database_update_needed')
    return `The database for "${environment}" needs its latest update: vizoalica deploy ${environment} --update`;
  if (code === 'invalid_request') return 'The backend refused a goal as not valid.';
  return `The backend for "${environment}" did not answer. Check it with: vizoalica env check ${environment}`;
}

/** The file argument (a profile or its folder), or the only profile under ./vizoalica-crawl. */
function findProfile(argument: string | undefined, cwd: string): string {
  if (argument) {
    const path = resolve(cwd, argument);
    if (existsSync(path) && statSync(path).isDirectory()) return join(path, PROFILE_FILE);
    return path;
  }
  const base = resolve(cwd, 'vizoalica-crawl');
  if (existsSync(base) && statSync(base).isDirectory()) {
    const found = readdirSync(base).filter((name) => existsSync(join(base, name, PROFILE_FILE)));
    if (found.length === 1) return join(base, found[0]!, PROFILE_FILE);
    if (found.length > 1)
      throw new Refusal(`Several profiles exist (${found.join(', ')}); name one.`);
  }
  throw new Refusal(
    'No site profile found. Ask your assistant: /vizoalica crawl <address of your website>'
  );
}

function loadProfile(file: string): SiteProfile {
  if (!existsSync(file)) throw new Refusal(`${file} does not exist.`);
  const parsed = parseSiteProfile(readFileSync(file, 'utf8'));
  if (!parsed.ok)
    throw new Refusal(
      `The profile ${file} is not valid:\n${parsed.errors.map((line) => `  ${line}`).join('\n')}`
    );
  return parsed.profile;
}

function chooseFunnels(profile: SiteProfile, option: string | undefined) {
  if (option === undefined) return profile.funnels;
  const wanted = option.split(',').map((item) => item.trim());
  const missing = wanted.filter((id) => !profile.funnels.some((funnel) => funnel.id === id));
  if (missing.length > 0)
    throw new Refusal(
      `No funnel named ${missing.join(', ')}. The profile has: ${profile.funnels.map((funnel) => funnel.id).join(', ') || 'none'}.`
    );
  return profile.funnels.filter((funnel) => wanted.includes(funnel.id));
}

const describe = (goal: GoalDraft): string => `  ${goal.kind} ${goal.target}  "${goal.name}"`;

/** `vizoalica crawl`: check, show, and apply the site profile an AI crawl wrote. */
export async function crawlCommand(args: readonly string[], deps: CrawlDeps): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === 'help' || sub === '--help' || sub === '-h') {
    deps.out(`${USAGE}\n`);
    return 0;
  }
  if (!['validate', 'render', 'plan', 'apply'].includes(sub)) {
    deps.err(`Unknown command: ${sub}\n${USAGE}\n`);
    return 1;
  }
  const parsed = parse(rest);
  if ('error' in parsed) {
    deps.err(`${parsed.error}\n${USAGE}\n`);
    return 1;
  }
  const { positional, flags, bool } = parsed;
  const cwd = deps.cwd ?? process.cwd();
  const remote = sub === 'plan' || sub === 'apply';
  const environment = remote ? positional[0] : undefined;
  try {
    if (remote && !environment) throw new Refusal(`Name the environment.\n${USAGE}`);
    if (positional.length > (remote ? 2 : 1)) throw new Refusal(`Too many arguments.\n${USAGE}`);
    const file = findProfile(positional[remote ? 1 : 0], cwd);
    const profile = loadProfile(file);
    if (sub === 'validate') {
      const warnings = parseSiteProfile(readFileSync(file, 'utf8'));
      deps.out(
        `Valid: ${profile.pages.length} pages, ${profile.ctas.length} calls to action, ${profile.funnels.length} funnels.\n`
      );
      if (warnings.ok) for (const line of warnings.warnings) deps.out(`Note: ${line}\n`);
      return 0;
    }
    if (sub === 'render') {
      const target = join(dirname(file), SUMMARY_FILE);
      writeFileSync(target, renderSiteMarkdown(profile));
      deps.out(`Wrote ${target}\n`);
      return 0;
    }
    const funnels = chooseFunnels(profile, flags.get('--funnel'));
    const drafts = funnelGoals(funnels);
    if (drafts.length === 0) throw new Refusal('The profile has no funnels to turn into goals.');
    const trace = deps.trace ?? noTrace;
    const environments = new McpEnvironments({
      homeDir: join(deps.home, '.config', 'vizoalica'),
      version: deps.version,
      expectedSchema: expectedSchemaFrom(join(deps.assetDir, 'schema')),
      vault: deps.vault,
      fetch: deps.fetch
    });
    const { ref, client } = await environments.target(environment!);
    trace(`Environment ${ref.name} (${ref.role}, ${ref.url})`);
    const found = await locate(client, flags.get('--project'), flags.get('--website'));
    const site = found.website ?? (found.websites.length === 1 ? found.websites[0] : undefined);
    if (!site)
      throw new EnvironmentProblem(
        `Name the website with --website. Available: ${found.websites.map((item) => item.name).join(', ') || 'none yet'}.`
      );
    const base = `/v1/admin/projects/${encodeURIComponent(found.project.id)}/sources/${encodeURIComponent(site.id)}`;
    const current = (await workerJson(client, `${base}/goals`)) as Array<{
      kind: string;
      target: string;
    }>;
    const plan = planGoals(current, drafts);
    deps.out(
      `Environment: ${ref.name}\nWebsite: ${site.name} (project ${found.project.name})\nFunnels: ${funnels.map((funnel) => funnel.id).join(', ')}\n\nNew goals (${plan.add.length}):\n${plan.add.map(describe).join('\n') || '  none'}\n${
        plan.existing.length
          ? `Already goals (${plan.existing.length}):\n${plan.existing.map(describe).join('\n')}\n`
          : ''
      }`
    );
    if (plan.problems.length) {
      for (const problem of plan.problems) deps.err(`${problem}\n`);
      deps.err('Nothing was changed.\n');
      return 1;
    }
    if (sub === 'plan') return 0;
    if (plan.add.length === 0) {
      deps.out('Nothing to change.\n');
      return 0;
    }
    if (!bool.has('--yes')) {
      if (!deps.interactive) {
        deps.err('Nothing was changed. Run this in a terminal, or add --yes.\n');
        return 1;
      }
      const answer = await deps.ask(
        `Create ${plan.add.length} goals now? Type "yes" to continue: `
      );
      if (answer.trim().toLowerCase() !== 'yes') {
        deps.out('Nothing was changed.\n');
        return 0;
      }
    }
    for (const goal of plan.add)
      await workerJson(client, `${base}/goals`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(goal)
      });
    deps.out(
      `Created ${plan.add.length} goals on ${ref.name} / ${site.name}. See them in the console: Analytics > Goals.\n`
    );
    return 0;
  } catch (error) {
    deps.err(`${explain(error, environment ?? '')}\n`);
    return 1;
  }
}
