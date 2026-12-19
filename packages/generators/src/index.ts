import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { buildRepoMap } from '@ai-knowledge/core';
import type { ProjectRecord } from '@ai-knowledge/shared';
import { applyManagedBlock, buildLineDiff, writePlannedFile } from './managed-block.js';
import type { PlannedFileWrite } from './managed-block.js';
import {
  detectProjectCommands,
  renderAgentsManagedBlock,
  renderAntigravityMcpConfigSnippet,
  renderCtxSkill,
  renderRouterSkill,
  renderWrapSkill,
} from './templates.js';

export const GENERATORS_VERSION = '0.1.0';

export interface GenerateAdaptersOptions {
  dryRun?: boolean;
  backup?: boolean;
  rulesFile?: string;
  skillsDir?: string;
  daemonUrl?: string;
}

export interface GenerateAdaptersResult {
  project: string;
  dryRun: boolean;
  files: PlannedFileWrite[];
  mcpConfigPreview: string;
  warnings: string[];
}

function planManagedFile(
  rootPath: string,
  relPath: string,
  managedBody: string,
  useManagedMarkers: boolean,
): PlannedFileWrite {
  const absPath = path.join(rootPath, relPath);
  const existed = fs.existsSync(absPath);
  const before = existed ? fs.readFileSync(absPath, 'utf8') : null;
  const after = useManagedMarkers ? applyManagedBlock(before, managedBody) : managedBody;
  const changed = before !== after;
  const diff = buildLineDiff(relPath, before, after);

  return {
    relPath,
    absPath,
    changed,
    existed,
    backupPath: null,
    diff,
    lineCount: after.split(/\r?\n/).length,
    content: after,
  };
}

export function generateProjectAdapters(
  db: DatabaseSync,
  project: ProjectRecord,
  options?: GenerateAdaptersOptions,
): GenerateAdaptersResult {
  const dryRun = options?.dryRun ?? false;
  const rulesFile = options?.rulesFile ?? 'AGENTS.md';
  const skillsDir = (options?.skillsDir ?? '.agents/skills').replaceAll('\\', '/');

  const commands = detectProjectCommands(project.root_path);
  const repoMap = buildRepoMap(db, project.id, { maxTokens: 600 });

  const agentsBlock = renderAgentsManagedBlock({
    projectName: project.name,
    commands,
    repoMapSnippet: repoMap.map,
  });

  const planned: PlannedFileWrite[] = [
    planManagedFile(project.root_path, rulesFile, agentsBlock, true),
    planManagedFile(
      project.root_path,
      `${skillsDir}/ai-knowledge-router/SKILL.md`,
      renderRouterSkill(project.name),
      false,
    ),
    planManagedFile(
      project.root_path,
      `${skillsDir}/ctx/SKILL.md`,
      renderCtxSkill(project.name),
      false,
    ),
    planManagedFile(
      project.root_path,
      `${skillsDir}/wrap/SKILL.md`,
      renderWrapSkill(project.name),
      false,
    ),
  ];

  const writeOpts = {
    dryRun,
    ...(options?.backup !== undefined ? { backup: options.backup } : {}),
  };
  const results = planned.map((item) => writePlannedFile(item, writeOpts));
  const warnings: string[] = [];

  const agentsPlan = results[0];
  if (agentsPlan && agentsPlan.lineCount > 150) {
    warnings.push(
      `${rulesFile} is ${String(agentsPlan.lineCount)} lines (recommended <= 150 lines per brief Section 10).`,
    );
  }

  return {
    project: project.name,
    dryRun,
    files: results,
    mcpConfigPreview: renderAntigravityMcpConfigSnippet(options?.daemonUrl),
    warnings,
  };
}

export {
  MANAGED_BEGIN,
  MANAGED_END,
  applyManagedBlock,
  buildLineDiff,
  writePlannedFile,
} from './managed-block.js';
export type { PlannedFileWrite } from './managed-block.js';
export {
  detectProjectCommands,
  renderAgentsManagedBlock,
  renderRouterSkill,
  renderCtxSkill,
  renderWrapSkill,
  renderAntigravityMcpConfigSnippet,
} from './templates.js';
export type { ProjectCommands } from './templates.js';
