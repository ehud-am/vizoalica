import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

/** The MCP Skills extension (SEP-2640): the server serves its own Agent Skills as resources. */
export const SKILLS_EXTENSION = 'io.modelcontextprotocol/skills';

type SkillFile = { uri: string; digest: string; size: number; bytes: Buffer; mimeType: string };
export type Skill = {
  name: string;
  uri: string;
  frontmatter: Record<string, string>;
  files: SkillFile[];
};

const listRequest = z.object({
  method: z.literal('skills/list'),
  params: z.object({ cursor: z.string().optional() }).passthrough().optional()
});
const getRequest = z.object({
  method: z.literal('skills/get'),
  params: z.object({ uri: z.string() }).passthrough()
});

/** The `key: value` lines of a SKILL.md header. Only plain one-line values are used here. */
export function parseFrontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) throw new Error('SKILL.md has no frontmatter');
  const out: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!pair) continue;
    let value = pair[2]!.trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    out[pair[1]!] = value;
  }
  return out;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) =>
      entry.isDirectory()
        ? walk(join(dir, entry.name))
        : entry.isFile()
          ? [join(dir, entry.name)]
          : []
    );
}

const mimeFor = (file: string) =>
  file.endsWith('.md')
    ? 'text/markdown'
    : file.endsWith('.json')
      ? 'application/json'
      : 'text/plain';

/** Reads one skill folder. Its name comes from the SKILL.md header and equals the URI's last segment. */
export function loadSkill(dir: string): Skill | undefined {
  const main = join(dir, 'SKILL.md');
  if (!existsSync(main) || !statSync(main).isFile()) return undefined;
  const frontmatter = parseFrontmatter(readFileSync(main, 'utf8'));
  const name = frontmatter.name;
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name) || !frontmatter.description) return undefined;
  const files = walk(dir).map((file) => {
    const bytes = readFileSync(file);
    const path = relative(dir, file).split(sep).join('/');
    return {
      uri: `skill://${name}/${path}`,
      digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
      size: bytes.length,
      bytes,
      mimeType: mimeFor(path)
    };
  });
  return { name, uri: `skill://${name}/SKILL.md`, frontmatter, files };
}

const entry = (skill: Skill) => ({
  uri: skill.uri,
  frontmatter: skill.frontmatter,
  resources: skill.files.map(({ uri, digest, size }) => ({ uri, digest, size }))
});

/** Serves the skill: every file as a resource, plus `skills/list` and `skills/get`. Call before connecting. */
export function registerSkills(server: McpServer, skills: Skill[]): void {
  if (skills.length === 0) return;
  for (const skill of skills) {
    for (const file of skill.files) {
      server.registerResource(
        `skill:${file.uri.slice('skill://'.length)}`,
        file.uri,
        {
          title: file.uri.endsWith('/SKILL.md') ? `${skill.name} skill` : undefined,
          description: file.uri.endsWith('/SKILL.md')
            ? skill.frontmatter.description
            : `${skill.name} skill file`,
          mimeType: file.mimeType
        },
        async (uri) => ({
          contents: [{ uri: uri.href, mimeType: file.mimeType, text: file.bytes.toString('utf8') }]
        })
      );
    }
  }
  server.server.registerCapabilities({ extensions: { [SKILLS_EXTENSION]: {} } });
  server.server.setRequestHandler(listRequest, () => ({ skills: skills.map(entry) }));
  server.server.setRequestHandler(getRequest, (request) => {
    const skill = skills.find((item) => item.uri === request.params.uri);
    if (!skill) throw new Error(`No skill at ${request.params.uri}`);
    return entry(skill);
  });
}
