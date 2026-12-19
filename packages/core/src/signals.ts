import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ProjectRecord, RouteContextInput, Scope, TaskType } from '@ai-knowledge/shared';

export interface StackTraceLocation {
  path: string;
  line: number;
}

export interface ExtractedSignals {
  task_type: TaskType;
  scope: Scope;
  explicit_paths: string[];
  symbols: string[];
  has_stack_trace: boolean;
  stack_trace_locations: StackTraceLocation[];
  error_strings: string[];
  freshness_terms: string[];
  dependency_mentions: string[];
  index_fresh: boolean;
  repo_size: number;
}

const FRESHNESS_REGEXES: readonly RegExp[] = [
  /\b(terbaru|latest|newest|current version|versi terbaru|breaking changes?|deprecated|deprecasi|cve-\d{4}-\d+|security advisory|changelog|release notes|upgrade to|migrasi versi)\b/i,
];

const STACK_TRACE_PATTERNS: readonly RegExp[] = [
  // JS/TS: at fn (src/file.ts:12:5) or src/file.ts:12
  /(?:at\s+[^\n(]+\()?([a-zA-Z0-9_./\\-]+\.(?:ts|tsx|js|jsx|mts|mjs|cjs|php|py|dart)):(\d+)(?::\d+)?\)?/g,
  // PHP: #0 /path/OrderService.php(24):
  /#\d+\s+([a-zA-Z0-9_./\\:-]+\.php)\((\d+)\)/g,
  // Python: File "app/main.py", line 42
  /File\s+"([^"]+\.py)",\s+line\s+(\d+)/g,
];

const ERROR_STRING_PATTERN =
  /\b([A-Z][A-Za-z0-9]*(?:Error|Exception)|E[A-Z]{3,}|SQLITE_[A-Z_]+|ERR_[A-Z_]+)\s*[:(]\s*([^\n]{4,120})/g;

function detectTaskType(taskLower: string, hasStackTrace: boolean): TaskType {
  if (/\b(migrat(?:e|ion)|migrasi|upgrade\s+major)\b/.test(taskLower)) {
    return 'migration';
  }
  if (
    /\b(audit|security\s+review|seluruh\s+keamanan|audit\s+keamanan|full\s+audit)\b/.test(taskLower)
  ) {
    return 'audit';
  }
  if (
    /\b(onboard(?:ing)?|kenalan\s+repo|explain\s+the\s+whole\s+repo|jelaskan\s+arsitektur\s+seluruh)\b/.test(
      taskLower,
    )
  ) {
    return 'onboarding';
  }
  if (/\b(deploy|deployment|ci\/cd|docker|release|rilis)\b/.test(taskLower)) {
    return 'deploy';
  }
  if (/\b(review|code\s+review|tinjau|periksa\s+pr|cek\s+edge\s+case)\b/.test(taskLower)) {
    return 'review';
  }
  if (
    /\b(refactor|restructure|extract\s+module|rapikan|pecah\s+modul|clean\s+up)\b/.test(taskLower)
  ) {
    return 'refactor';
  }
  if (/\b(docs?|readme|dokumentasi|tulis\s+panduan|update\s+docs)\b/.test(taskLower)) {
    return 'docs';
  }
  if (
    hasStackTrace ||
    /\b(fix|bug|error|crash|fail(?:s|ed|ing)?|broken|wrong|salah|gagal|perbaiki|benerin|exception|nan|null\s+pointer)\b/.test(
      taskLower,
    )
  ) {
    return 'bug';
  }
  if (
    /\b(how\s+(?:do|does|should|to)|what\s+is|why\s+(?:do|does)|explain|apa\s+itu|bagaimana|kenapa|jelaskan|konvensi|aturan)\b/.test(
      taskLower,
    ) ||
    taskLower.trim().endsWith('?')
  ) {
    return 'question';
  }
  return 'feature';
}

function detectScope(taskLower: string, explicitPaths: string[], symbolFileCount: number): Scope {
  if (
    /\b(whole\s+repo|entire\s+repo|all\s+files|repo[- ]wide|seluruh\s+repo|semua\s+file|keseluruhan\s+codebase|every\s+module)\b/.test(
      taskLower,
    )
  ) {
    return 'repo_wide';
  }
  if (
    /\b(cross[- ]module|across\s+modules|between\s+\w+\s+and\s+\w+|antar\s+modul|ts\s+dan\s+php|ts\s+and\s+php|unify|samakan|sinkronkan)\b/.test(
      taskLower,
    )
  ) {
    return 'cross_module';
  }
  if (explicitPaths.length === 1 && symbolFileCount <= 1) {
    return 'single_file';
  }
  if (explicitPaths.length > 1 || symbolFileCount > 1) {
    const dirs = new Set(explicitPaths.map((p) => path.posix.dirname(p)));
    if (dirs.size > 1) {
      return 'cross_module';
    }
  }
  return 'single_module';
}

function readProjectDependencies(rootPath: string): string[] {
  const deps = new Set<string>();

  const pkgPath = path.join(rootPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const name of Object.keys(pkg.dependencies ?? {})) {
        deps.add(name);
      }
      for (const name of Object.keys(pkg.devDependencies ?? {})) {
        deps.add(name);
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  const composerPath = path.join(rootPath, 'composer.json');
  if (fs.existsSync(composerPath)) {
    try {
      const composer = JSON.parse(fs.readFileSync(composerPath, 'utf8')) as {
        require?: Record<string, string>;
        'require-dev'?: Record<string, string>;
      };
      for (const name of Object.keys(composer.require ?? {})) {
        if (name !== 'php') {
          deps.add(name);
        }
      }
      for (const name of Object.keys(composer['require-dev'] ?? {})) {
        deps.add(name);
      }
    } catch {
      // Ignore malformed composer.json
    }
  }

  return [...deps];
}

export function extractSignals(
  db: DatabaseSync,
  project: ProjectRecord,
  input: RouteContextInput,
): ExtractedSignals {
  const indexedFiles = db
    .prepare('SELECT rel_path FROM files WHERE project_id = ?')
    .all(project.id) as Array<{ rel_path: string }>;
  const fileSet = new Set(indexedFiles.map((f) => f.rel_path));
  const filesByBasename = new Map<string, string[]>();
  for (const rel of fileSet) {
    const base = path.posix.basename(rel);
    const list = filesByBasename.get(base) ?? [];
    list.push(rel);
    filesByBasename.set(base, list);
  }

  const resolveIndexedPath = (candidate: string): string | null => {
    const norm = candidate.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '');
    if (fileSet.has(norm)) {
      return norm;
    }
    // Try suffix match for absolute stack trace paths
    for (const rel of fileSet) {
      if (norm.endsWith(`/${rel}`) || norm === rel) {
        return rel;
      }
    }
    const base = path.posix.basename(norm);
    const byBase = filesByBasename.get(base);
    if (byBase && byBase.length === 1) {
      return byBase[0] ?? null;
    }
    return null;
  };

  // 1. Stack trace extraction
  const traceSource = `${input.hints?.stack_trace ?? ''}\n${input.task}`;
  const stackTraceLocations: StackTraceLocation[] = [];
  const seenLocs = new Set<string>();
  for (const regex of STACK_TRACE_PATTERNS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null = regex.exec(traceSource);
    while (match !== null) {
      const rawFile = match[1];
      const lineNum = Number.parseInt(match[2] ?? '1', 10);
      if (rawFile && Number.isFinite(lineNum)) {
        const resolved = resolveIndexedPath(rawFile);
        if (resolved) {
          const key = `${resolved}:${String(lineNum)}`;
          if (!seenLocs.has(key)) {
            seenLocs.add(key);
            stackTraceLocations.push({ path: resolved, line: lineNum });
          }
        }
      }
      match = regex.exec(traceSource);
    }
  }
  const hasStackTrace =
    Boolean(input.hints?.stack_trace && input.hints.stack_trace.trim().length > 0) ||
    stackTraceLocations.length > 0;

  // 2. Explicit paths (hints.files + path-like mentions in task)
  const explicitPathsSet = new Set<string>();
  for (const hinted of input.hints?.files ?? []) {
    const resolved = resolveIndexedPath(hinted);
    if (resolved) {
      explicitPathsSet.add(resolved);
    }
  }

  const pathMentionRegex =
    /\b([a-zA-Z0-9_./-]+\.(?:ts|tsx|js|jsx|mts|mjs|php|dart|json|md|yaml|yml))\b/g;
  let pathMatch: RegExpExecArray | null = pathMentionRegex.exec(input.task);
  while (pathMatch !== null) {
    const raw = pathMatch[1];
    if (raw) {
      const resolved = resolveIndexedPath(raw);
      if (resolved) {
        explicitPathsSet.add(resolved);
      }
    }
    pathMatch = pathMentionRegex.exec(input.task);
  }
  const explicitPaths = [...explicitPathsSet];

  // 3. Symbol mentions matched against indexed symbols table
  const symbolRows = db
    .prepare('SELECT DISTINCT name, file_id FROM symbols WHERE project_id = ?')
    .all(project.id) as Array<{ name: string; file_id: number }>;

  const taskTokens = new Set(
    input.task
      .split(/[^a-zA-Z0-9_.:]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3),
  );

  const matchedSymbols = new Set<string>();
  const matchedSymbolFileIds = new Set<number>();
  for (const row of symbolRows) {
    const shortName = row.name.includes('::')
      ? (row.name.split('::').pop() ?? row.name)
      : row.name.includes('.')
        ? (row.name.split('.').pop() ?? row.name)
        : row.name;

    if (taskTokens.has(row.name) || (shortName.length >= 4 && taskTokens.has(shortName))) {
      matchedSymbols.add(row.name);
      matchedSymbolFileIds.add(row.file_id);
    }
  }
  const symbols = [...matchedSymbols];

  // 4. Error strings
  const errorStrings: string[] = [];
  ERROR_STRING_PATTERN.lastIndex = 0;
  let errMatch: RegExpExecArray | null = ERROR_STRING_PATTERN.exec(traceSource);
  while (errMatch !== null) {
    const full = `${errMatch[1] ?? ''}: ${(errMatch[2] ?? '').trim()}`;
    if (full.length > 4) {
      errorStrings.push(full);
    }
    errMatch = ERROR_STRING_PATTERN.exec(traceSource);
  }

  // 5. Freshness terms
  const freshnessTerms: string[] = [];
  for (const regex of FRESHNESS_REGEXES) {
    const m = regex.exec(input.task);
    if (m?.[0]) {
      freshnessTerms.push(m[0]);
    }
  }

  // 6. Dependency mentions
  const projectDeps = readProjectDependencies(project.root_path);
  const taskLower = input.task.toLowerCase();
  const dependencyMentions = projectDeps.filter((dep) => {
    const shortDep = dep.includes('/') ? (dep.split('/').pop() ?? dep) : dep;
    return (
      taskLower.includes(dep.toLowerCase()) ||
      (shortDep.length >= 3 && taskLower.includes(shortDep.toLowerCase()))
    );
  });

  const taskType = detectTaskType(taskLower, hasStackTrace);
  const scope = detectScope(taskLower, explicitPaths, matchedSymbolFileIds.size);

  return {
    task_type: taskType,
    scope,
    explicit_paths: explicitPaths,
    symbols,
    has_stack_trace: hasStackTrace,
    stack_trace_locations: stackTraceLocations,
    error_strings: errorStrings,
    freshness_terms: freshnessTerms,
    dependency_mentions: dependencyMentions,
    index_fresh: project.last_indexed_at !== null,
    repo_size: fileSet.size,
  };
}
