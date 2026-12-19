import fs from 'node:fs';
import path from 'node:path';
import {
  auditProjectDependencyDocs,
  buildRepoMap,
  generateWeeklyDigest,
  getProjectAdapterHealth,
  getProjectByName,
  indexProject,
  indexVault,
  initializeAikState,
  listProjects,
  openDatabase,
  registerProject,
  reindexProject,
  resolveAikPaths,
  routeContext,
  runEvalSuite,
  watchProject,
} from '@ai-knowledge/core';
import { DEFAULT_DAEMON_PORT, startDaemonServer } from '@ai-knowledge/daemon';
import { generateProjectAdapters } from '@ai-knowledge/generators';
import type { IndexReport, ProjectRecord } from '@ai-knowledge/shared';

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => {
    process.stdout.write(`${msg}\n`);
  },
  stderr: (msg) => {
    process.stderr.write(`${msg}\n`);
  },
};

function parseFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) {
    return undefined;
  }
  return args[idx + 1];
}

function formatIndexReport(report: IndexReport): string {
  return [
    `Project: ${report.project} (${report.rootPath})`,
    `  Scanned: ${String(report.totalScanned)} | Indexed: ${String(report.indexedFiles)} | Unchanged: ${String(report.unchangedFiles)} | Deleted: ${String(report.deletedFiles)}`,
    `  Chunks: ${String(report.totalChunks)} | Symbols: ${String(report.totalSymbols)} | Edges: ${String(report.totalEdges)}`,
    `  Skipped denied files: ${String(report.skippedDeniedFiles)} | Binary/large: ${String(report.skippedBinaryOrLargeFiles)} | Secret chunks dropped: ${String(report.skippedSecretChunks)}`,
    `  Duration: ${String(report.durationMs)} ms`,
  ].join('\n');
}

function resolveTargetProjects(
  db: ReturnType<typeof openDatabase>['db'],
  projectName: string | undefined,
): ProjectRecord[] {
  if (projectName) {
    const found = getProjectByName(db, projectName);
    if (!found) {
      throw new Error(`Project '${projectName}' is not registered. Run 'aik project add <path>'.`);
    }
    return [found];
  }
  const all = listProjects(db);
  if (all.length === 0) {
    throw new Error("No projects registered yet. Run 'aik project add <path>' first.");
  }
  return all;
}

export async function runCli(argv: string[], io: CliIo = DEFAULT_IO): Promise<number> {
  const [command, ...rest] = argv;

  if (!command || command === '--help' || command === '-h') {
    io.stdout(
      [
        'aik — AI Knowledge CLI (Phase 1)',
        '',
        'Commands:',
        '  aik init [--vault <dir>]',
        '  aik project add <path> [--name <name>]',
        '  aik project list',
        '  aik index [--project <name>] [--watch]',
        '  aik index-vault [--vault <dir>]',
        '  aik reindex [--project <name>]',
        '  aik repo-map --project <name> [--max-tokens <n>] [--scope <prefix>]',
        '  aik route "<task>" --project <name> [--client <antigravity|claude-desktop>]',
        '  aik generate <project> [--dry-run]',
        '  aik eval [--project <name>] [--tasks-dir <dir>]',
        '  aik deps --project <name>',
        '  aik digest',
        '  aik doctor',
        '  aik serve [--port <n>]',
      ].join('\n'),
    );
    return 0;
  }

  try {
    if (command === 'init') {
      const vaultFlag = parseFlagValue(rest, '--vault');
      const init = initializeAikState(vaultFlag ? { vaultDir: vaultFlag } : undefined);
      const handle = openDatabase(init.paths.dbPath);
      handle.close();

      io.stdout(
        [
          `Initialized AI Knowledge state at ${init.paths.stateDir}`,
          `  Database: ${init.paths.dbPath} (sqlite-vec: ${handle.vecEnabled ? (handle.vecVersion ?? 'enabled') : 'disabled, FTS5 fallback'})`,
          `  Config:   ${init.paths.configPath}`,
          `  Token:    ${init.paths.tokenPath} (${init.tokenCreated ? 'created' : 'existing'})`,
          `  Vault:    ${init.config.vaultDir} (${init.vaultCreated ? 'created' : 'existing'})`,
        ].join('\n'),
      );
      return 0;
    }

    const paths = resolveAikPaths();
    const handle = openDatabase(paths.dbPath);

    try {
      if (command === 'project') {
        const [sub, ...subArgs] = rest;
        if (sub === 'add') {
          const targetPath = subArgs[0];
          if (!targetPath) {
            io.stderr('Usage: aik project add <path> [--name <name>]');
            return 1;
          }
          const absPath = path.resolve(targetPath);
          if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
            io.stderr(`Directory does not exist: ${absPath}`);
            return 1;
          }
          const name = parseFlagValue(subArgs, '--name') ?? path.basename(absPath);
          const proj = registerProject(handle.db, name, absPath);
          io.stdout(`Registered project '${proj.name}' -> ${proj.root_path}`);
          return 0;
        }

        if (sub === 'list') {
          const projects = listProjects(handle.db);
          if (projects.length === 0) {
            io.stdout('No projects registered.');
            return 0;
          }
          for (const p of projects) {
            io.stdout(`${p.name}\t${p.root_path}\tlast_indexed=${p.last_indexed_at ?? 'never'}`);
          }
          return 0;
        }

        io.stderr('Usage: aik project <add|list> ...');
        return 1;
      }

      if (command === 'index') {
        const projectName = parseFlagValue(rest, '--project');
        const watchMode = rest.includes('--watch');
        const targets = resolveTargetProjects(handle.db, projectName);

        for (const proj of targets) {
          const report = await indexProject(handle.db, proj);
          io.stdout(formatIndexReport(report));
        }

        if (watchMode) {
          io.stdout(
            `Watching ${String(targets.length)} project(s) for changes (Ctrl+C to stop)...`,
          );
          const watchers = targets.map((proj) =>
            watchProject(handle.db, proj, {
              onChange: (ev) => {
                io.stdout(
                  `[watch:${proj.name}] ${ev.relPath} -> ${ev.status} (${String(ev.durationMs)} ms)`,
                );
              },
              onError: (err) => {
                io.stderr(`[watch:${proj.name}] error: ${err.message}`);
              },
            }),
          );

          await new Promise<void>((resolve) => {
            const shutdown = () => {
              void Promise.all(watchers.map((w) => w.close())).finally(() => {
                resolve();
              });
            };
            process.once('SIGINT', shutdown);
            process.once('SIGTERM', shutdown);
          });
        }
        return 0;
      }

      if (command === 'index-vault') {
        const init = initializeAikState();
        const vaultDir = parseFlagValue(rest, '--vault') ?? init.config.vaultDir;
        const report = indexVault(handle.db, vaultDir);
        io.stdout(
          [
            `Vault: ${report.vaultDir}`,
            `  Scanned: ${String(report.totalScanned)} | Indexed: ${String(report.indexedDocs)} | Unchanged: ${String(report.unchangedDocs)} | Deleted: ${String(report.deletedDocs)}`,
            `  Invalid frontmatter: ${String(report.invalidDocs.length)} | Secret chunks dropped: ${String(report.skippedSecretChunks)}`,
            `  Duration: ${String(report.durationMs)} ms`,
          ].join('\n'),
        );
        for (const inv of report.invalidDocs) {
          io.stderr(`  [invalid] ${inv.relPath}: ${inv.error}`);
        }
        return 0;
      }

      if (command === 'route') {
        const task = rest[0];
        const projectName = parseFlagValue(rest, '--project');
        const client = parseFlagValue(rest, '--client') ?? 'antigravity';
        if (!task || !projectName) {
          io.stderr('Usage: aik route "<task>" --project <name> [--client <profile>]');
          return 1;
        }
        const proj = getProjectByName(handle.db, projectName);
        if (!proj) {
          io.stderr(`Project '${projectName}' is not registered.`);
          return 1;
        }
        const plan = routeContext(handle.db, proj, { task, project: proj.name }, client);
        io.stdout(JSON.stringify(plan, null, 2));
        return 0;
      }

      if (command === 'generate') {
        const projectName = rest[0];
        const dryRun = rest.includes('--dry-run');
        if (!projectName || projectName.startsWith('--')) {
          io.stderr('Usage: aik generate <project> [--dry-run]');
          return 1;
        }
        const proj = getProjectByName(handle.db, projectName);
        if (!proj) {
          io.stderr(`Project '${projectName}' is not registered.`);
          return 1;
        }
        const init = initializeAikState();
        const result = generateProjectAdapters(handle.db, proj, {
          dryRun,
          rulesFile: init.config.adapters.antigravity.paths.rules,
          skillsDir: init.config.adapters.antigravity.paths.skillsDir,
        });
        io.stdout(
          `Adapters for '${result.project}' (${result.dryRun ? 'DRY RUN — no files written' : 'APPLIED'}):`,
        );
        for (const f of result.files) {
          io.stdout(
            `  ${f.changed ? '[changed]' : '[unchanged]'} ${f.relPath} (${String(f.lineCount)} lines${f.backupPath ? `, backup=${f.backupPath}` : ''})`,
          );
          if (dryRun && f.changed) {
            io.stdout(f.diff);
          }
        }
        for (const warn of result.warnings) {
          io.stderr(`  [warning] ${warn}`);
        }
        return 0;
      }

      if (command === 'eval') {
        const projectName = parseFlagValue(rest, '--project') ?? 'sample-repo';
        const tasksDir = parseFlagValue(rest, '--tasks-dir') ?? path.resolve('eval', 'tasks');
        const proj = getProjectByName(handle.db, projectName);
        if (!proj) {
          io.stderr(`Project '${projectName}' is not registered.`);
          return 1;
        }
        const summary = runEvalSuite(handle.db, proj, tasksDir);
        io.stdout(
          [
            `Eval Summary (${String(summary.totalTasks)} tasks on '${proj.name}'):`,
            `  Level accuracy: ${String(summary.levelAccuracy)}% (${String(summary.levelCorrect)}/${String(summary.totalTasks)})`,
            `  Web accuracy:   ${String(summary.webAccuracy)}%`,
            `  Avg recall:     ${String(summary.avgRecall)} | Avg precision: ${String(summary.avgPrecision)}`,
            `  Avg est tokens: ${String(summary.avgEstimatedTokens)} (estimate)`,
            `  p95 latency:    ${String(summary.p95LatencyMs)} ms`,
          ].join('\n'),
        );
        return 0;
      }

      if (command === 'deps') {
        const projectName = parseFlagValue(rest, '--project');
        if (!projectName) {
          io.stderr('Usage: aik deps --project <name>');
          return 1;
        }
        const proj = getProjectByName(handle.db, projectName);
        if (!proj) {
          io.stderr(`Project '${projectName}' is not registered.`);
          return 1;
        }
        const audit = auditProjectDependencyDocs(handle.db, proj.root_path);
        io.stdout(
          `Dependency Docs Audit (${proj.name}): total=${String(audit.totalPinned)}, up_to_date=${String(audit.upToDateCount)}, stale=${String(audit.staleCount)}, missing=${String(audit.missingCount)}`,
        );
        for (const item of audit.items.filter((i) => i.status === 'stale')) {
          io.stdout(
            `  [stale] ${item.name}@${item.version} (existing=${item.existingDocPath ?? 'none'} -> expected=${item.expectedDocPath})`,
          );
        }
        return 0;
      }

      if (command === 'digest') {
        const init = initializeAikState();
        const digest = generateWeeklyDigest(handle.db, init.config.vaultDir);
        io.stdout(
          [
            `Weekly Digest (${digest.generatedAt}):`,
            `  Stale docs (>90d / unreviewed): ${String(digest.staleDocs.length)}`,
            `  Unused docs:                    ${String(digest.unusedDocs.length)}`,
            `  Size guard warnings:            ${String(digest.sizeWarnings.length)}`,
            `  Doc drift findings:             ${String(digest.driftFindings.length)}`,
            `  Stale dependency docs:          ${String(digest.staleDependencies.length)}`,
            `  Escalated plans recorded:       ${String(digest.frequentEscalations.reduce((s, e) => s + e.count, 0))}`,
          ].join('\n'),
        );
        return 0;
      }

      if (command === 'doctor') {
        const init = initializeAikState();
        const projects = listProjects(handle.db);
        let daemonAlive = false;
        try {
          const res = await fetch(
            `http://${init.config.daemon.host}:${String(init.config.daemon.port)}/health`,
          );
          daemonAlive = res.ok;
        } catch {
          daemonAlive = false;
        }

        io.stdout('AI Knowledge Doctor');
        io.stdout(`  [ok] State dir: ${init.paths.stateDir}`);
        io.stdout(
          `  [ok] SQLite + FTS5 (sqlite-vec: ${handle.vecEnabled ? (handle.vecVersion ?? 'enabled') : 'fallback FTS5'})`,
        );
        io.stdout(`  [ok] Vault dir: ${init.config.vaultDir}`);
        io.stdout(
          `  [${daemonAlive ? 'ok' : 'warn'}] Daemon http://${init.config.daemon.host}:${String(init.config.daemon.port)}: ${daemonAlive ? 'reachable' : 'offline (run aik serve)'}`,
        );
        io.stdout(`  [ok] Registered projects: ${String(projects.length)}`);
        for (const p of projects) {
          const health = getProjectAdapterHealth(p);
          io.stdout(
            `    - ${p.name}: adapters=${health.allHealthy ? 'healthy' : 'needs_attention'} (last_indexed=${p.last_indexed_at ?? 'never'})`,
          );
        }
        return 0;
      }

      if (command === 'serve') {
        const portRaw = parseFlagValue(rest, '--port');
        const parsedPort = portRaw ? Number.parseInt(portRaw, 10) : DEFAULT_DAEMON_PORT;
        const port =
          Number.isInteger(parsedPort) && parsedPort >= 0 ? parsedPort : DEFAULT_DAEMON_PORT;
        const init = initializeAikState();
        const running = await startDaemonServer({
          port,
          db: handle.db,
          vaultDir: init.config.vaultDir,
        });
        io.stdout(`AI Knowledge daemon listening on ${running.url} (MCP: ${running.url}/mcp)`);
        await new Promise<void>((resolve) => {
          const shutdown = () => {
            void running.close().finally(() => {
              resolve();
            });
          };
          process.once('SIGINT', shutdown);
          process.once('SIGTERM', shutdown);
        });
        return 0;
      }

      if (command === 'reindex') {
        const projectName = parseFlagValue(rest, '--project');
        const targets = resolveTargetProjects(handle.db, projectName);
        for (const proj of targets) {
          const report = await reindexProject(handle.db, proj);
          io.stdout(formatIndexReport(report));
        }
        return 0;
      }

      if (command === 'repo-map') {
        const projectName = parseFlagValue(rest, '--project');
        if (!projectName) {
          io.stderr('Usage: aik repo-map --project <name> [--max-tokens <n>] [--scope <prefix>]');
          return 1;
        }
        const proj = getProjectByName(handle.db, projectName);
        if (!proj) {
          io.stderr(`Project '${projectName}' is not registered.`);
          return 1;
        }
        const maxTokensRaw = parseFlagValue(rest, '--max-tokens');
        const parsedMaxTokens = maxTokensRaw ? Number.parseInt(maxTokensRaw, 10) : 2000;
        const maxTokens =
          Number.isInteger(parsedMaxTokens) && parsedMaxTokens > 0 ? parsedMaxTokens : 2000;
        const scope = parseFlagValue(rest, '--scope');

        const result = buildRepoMap(
          handle.db,
          proj.id,
          scope ? { maxTokens, scope } : { maxTokens },
        );
        io.stdout(result.map);
        io.stdout(
          `--- repo-map: ${String(result.includedFiles)}/${String(result.totalFiles)} files, ~${String(result.estimatedTokens)} tokens (estimate)${result.truncated ? ' [truncated]' : ''} ---`,
        );
        return 0;
      }

      io.stderr(`Unknown command: ${command}. Run 'aik --help' for usage.`);
      return 1;
    } finally {
      handle.close();
    }
  } catch (err) {
    io.stderr(err instanceof Error ? err.message : String(err));
    return 1;
  }
}
