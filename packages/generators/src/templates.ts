import fs from 'node:fs';
import path from 'node:path';

export interface ProjectCommands {
  build?: string;
  test?: string;
  lint?: string;
  typecheck?: string;
}

export function detectProjectCommands(rootPath: string): ProjectCommands {
  const pkgPath = path.join(rootPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const scripts = pkg.scripts ?? {};
      const runner = fs.existsSync(path.join(rootPath, 'pnpm-lock.yaml')) ? 'pnpm' : 'npm run';
      return {
        ...(scripts['build'] ? { build: `${runner} build` } : {}),
        ...(scripts['test'] ? { test: `${runner} test` } : {}),
        ...(scripts['lint'] ? { lint: `${runner} lint` } : {}),
        ...(scripts['typecheck'] ? { typecheck: `${runner} typecheck` } : {}),
      };
    } catch {
      return {};
    }
  }
  return {};
}

export function renderAgentsManagedBlock(params: {
  projectName: string;
  commands: ProjectCommands;
  repoMapSnippet: string;
}): string {
  const cmdLines: string[] = [];
  if (params.commands.typecheck) cmdLines.push(`- Typecheck: \`${params.commands.typecheck}\``);
  if (params.commands.lint) cmdLines.push(`- Lint: \`${params.commands.lint}\``);
  if (params.commands.test) cmdLines.push(`- Test: \`${params.commands.test}\``);
  if (params.commands.build) cmdLines.push(`- Build: \`${params.commands.build}\``);

  const mapLines = params.repoMapSnippet
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 40);

  return [
    `## Context Routing (MANDATORY) — Project \`${params.projectName}\``,
    '',
    '1. Call `route_context(task, project="' +
      params.projectName +
      '", hints?)` FIRST before reading or searching multiple files.',
    '2. Follow the returned `read` list via `read_range` (pass `plan_id`); do NOT open paths listed in `skip`.',
    '3. If context is insufficient, call `escalate_context(plan_id, reason)` instead of scanning the whole repository.',
    '4. Only search the web when `web.needed` is `true`; check `web.cache_hits` first.',
    '5. When `needs_confirmation` is `true` (L4 repo-wide / migration / audit), ask the user before proceeding.',
    '',
    ...(cmdLines.length > 0 ? ['### Project Commands', ...cmdLines, ''] : []),
    ...(mapLines.length > 0
      ? ['### Key Files & Symbols (Repo Map)', '```text', ...mapLines, '```']
      : []),
  ].join('\n');
}

export function renderRouterSkill(projectName: string): string {
  return [
    '---',
    'name: ai-knowledge-router',
    'description: >-',
    `  Use at the start of ANY coding task (bug fix, feature, refactor, review) in project "${projectName}"`,
    '  before reading or searching multiple files. Enforces deterministic context routing via AI Knowledge MCP.',
    '---',
    '',
    `# AI Knowledge Context Router (${projectName})`,
    '',
    '## Steps',
    '',
    `1. Call \`route_context\` with \`project: "${projectName}"\`, the user's \`task\`, and any known \`hints\` (file paths or stack trace).`,
    '2. Read only the files/ranges in `read` using `read_range` (always pass `plan_id` for telemetry) and any listed `knowledge` docs via `get_doc`.',
    '3. Never open paths listed in `skip`.',
    '4. If a required symbol or import is missing, call `escalate_context(plan_id, reason)` instead of broad repo searches.',
    '5. If `needs_confirmation` is `true`, stop and ask the user for confirmation before expanding scope.',
    '6. Only browse the web when `web.needed` is `true`.',
    '',
  ].join('\n');
}

export function renderCtxSkill(projectName: string): string {
  return [
    '---',
    'name: ctx',
    'description: >-',
    `  Start a task in "${projectName}" with minimal, routed context by calling route_context and loading any active brief.`,
    '---',
    '',
    `# /ctx — Routed Task Kickoff (${projectName})`,
    '',
    '1. Call `list_briefs(project="' +
      projectName +
      '")` if the task references a brief, and load it with `get_brief(id)`.',
    '2. Call `route_context(task, project="' + projectName + '", hints?)` FIRST.',
    '3. Follow the returned `read` ranges (`read_range` with `plan_id`) and `knowledge` docs (`get_doc`).',
    '4. Proceed with implementation and verification once the planned context is loaded.',
    '',
  ].join('\n');
}

export function renderWrapSkill(projectName: string): string {
  return [
    '---',
    'name: wrap',
    'description: >-',
    `  Wrap up a completed task in "${projectName}" by summarizing key architectural lessons or conventions and proposing them to the AI Knowledge Inbox.`,
    '---',
    '',
    `# /wrap — Capture Lessons to Inbox (${projectName})`,
    '',
    '1. Summarize concise, reusable lessons learned (new conventions, ADRs, gotchas, or pitfall fixes) from the task.',
    `2. For each worthwhile lesson, call \`propose_entry\` with \`project: "${projectName}"\`, \`type\`, \`title\`, \`body_md\` (starting with a 3-5 line TL;DR), \`tags\`, and \`sources\`.`,
    '3. Remind the user that proposals await human approval in the AI Knowledge Inbox.',
    '',
  ].join('\n');
}

export function renderAntigravityMcpConfigSnippet(daemonUrl = 'http://127.0.0.1:4317'): string {
  return JSON.stringify(
    {
      mcpServers: {
        'ai-knowledge': {
          url: `${daemonUrl.replace(/\/+$/, '')}/mcp`,
        },
      },
    },
    null,
    2,
  );
}
