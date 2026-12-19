import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { parse as parseYaml } from 'yaml';

export interface PinnedDependency {
  name: string;
  version: string;
  ecosystem: 'npm' | 'composer' | 'pub';
  lockfile: string;
}

export interface DependencyDocAuditItem {
  name: string;
  version: string;
  ecosystem: 'npm' | 'composer' | 'pub';
  expectedDocPath: string;
  status: 'up_to_date' | 'stale' | 'missing';
  existingDocPath: string | null;
}

export interface DependencyDocAuditReport {
  totalPinned: number;
  upToDateCount: number;
  staleCount: number;
  missingCount: number;
  items: DependencyDocAuditItem[];
}

function sanitizePackageFileName(pkgName: string): string {
  return pkgName.replaceAll('/', '__');
}

function parsePnpmLock(rootPath: string): PinnedDependency[] {
  const lockPath = path.join(rootPath, 'pnpm-lock.yaml');
  if (!fs.existsSync(lockPath)) return [];

  try {
    const parsed = parseYaml(fs.readFileSync(lockPath, 'utf8')) as {
      importers?: Record<
        string,
        {
          dependencies?: Record<string, { version?: string } | string>;
          devDependencies?: Record<string, { version?: string } | string>;
        }
      >;
    } | null;

    const seen = new Map<string, string>();
    for (const importer of Object.values(parsed?.importers ?? {})) {
      for (const group of [importer.dependencies, importer.devDependencies]) {
        for (const [name, entry] of Object.entries(group ?? {})) {
          const rawVer = typeof entry === 'string' ? entry : entry.version;
          if (!rawVer || rawVer.startsWith('link:') || rawVer.startsWith('workspace:')) {
            continue;
          }
          const cleanVer = rawVer.split('(')[0] ?? rawVer;
          if (!seen.has(name)) {
            seen.set(name, cleanVer);
          }
        }
      }
    }

    return [...seen.entries()].map(([name, version]) => ({
      name,
      version,
      ecosystem: 'npm' as const,
      lockfile: 'pnpm-lock.yaml',
    }));
  } catch {
    return [];
  }
}

function parsePackageLock(rootPath: string): PinnedDependency[] {
  const lockPath = path.join(rootPath, 'package-lock.json');
  if (!fs.existsSync(lockPath)) return [];

  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
      packages?: Record<string, { version?: string }>;
      dependencies?: Record<string, { version?: string }>;
    };
    const seen = new Map<string, string>();
    if (parsed.packages) {
      for (const [pkgPath, meta] of Object.entries(parsed.packages)) {
        if (!pkgPath.startsWith('node_modules/') || !meta.version) continue;
        const name = pkgPath.slice('node_modules/'.length);
        if (!name.includes('node_modules/') && !seen.has(name)) {
          seen.set(name, meta.version);
        }
      }
    } else if (parsed.dependencies) {
      for (const [name, meta] of Object.entries(parsed.dependencies)) {
        if (meta.version && !seen.has(name)) {
          seen.set(name, meta.version);
        }
      }
    }
    return [...seen.entries()].map(([name, version]) => ({
      name,
      version,
      ecosystem: 'npm' as const,
      lockfile: 'package-lock.json',
    }));
  } catch {
    return [];
  }
}

function parseComposerLock(rootPath: string): PinnedDependency[] {
  const lockPath = path.join(rootPath, 'composer.lock');
  if (!fs.existsSync(lockPath)) return [];

  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
      packages?: Array<{ name?: string; version?: string }>;
      'packages-dev'?: Array<{ name?: string; version?: string }>;
    };
    const list = [...(parsed.packages ?? []), ...(parsed['packages-dev'] ?? [])];
    return list
      .filter((p): p is { name: string; version: string } => Boolean(p.name && p.version))
      .map((p) => ({
        name: p.name,
        version: p.version.replace(/^v/, ''),
        ecosystem: 'composer' as const,
        lockfile: 'composer.lock',
      }));
  } catch {
    return [];
  }
}

function parsePubspecLock(rootPath: string): PinnedDependency[] {
  const lockPath = path.join(rootPath, 'pubspec.lock');
  if (!fs.existsSync(lockPath)) return [];

  try {
    const parsed = parseYaml(fs.readFileSync(lockPath, 'utf8')) as {
      packages?: Record<string, { version?: string }>;
    } | null;
    return Object.entries(parsed?.packages ?? {})
      .filter(([, meta]) => Boolean(meta.version))
      .map(([name, meta]) => ({
        name,
        version: meta.version ?? '',
        ecosystem: 'pub' as const,
        lockfile: 'pubspec.lock',
      }));
  } catch {
    return [];
  }
}

export function parseLockfileDependencies(projectRootPath: string): PinnedDependency[] {
  const combined = [
    ...parsePnpmLock(projectRootPath),
    ...parsePackageLock(projectRootPath),
    ...parseComposerLock(projectRootPath),
    ...parsePubspecLock(projectRootPath),
  ];

  const dedup = new Map<string, PinnedDependency>();
  for (const dep of combined) {
    const key = `${dep.ecosystem}:${dep.name}`;
    if (!dedup.has(key)) {
      dedup.set(key, dep);
    }
  }
  return [...dedup.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function auditProjectDependencyDocs(
  db: DatabaseSync,
  projectRootPath: string,
): DependencyDocAuditReport {
  const pinned = parseLockfileDependencies(projectRootPath);
  const existingDepDocs = db
    .prepare("SELECT rel_path FROM docs WHERE rel_path LIKE 'deps/%'")
    .all() as Array<{ rel_path: string }>;

  const existingSet = new Set(existingDepDocs.map((d) => d.rel_path));
  const items: DependencyDocAuditItem[] = [];

  for (const dep of pinned) {
    const safeName = sanitizePackageFileName(dep.name);
    const expectedDocPath = `deps/${safeName}@${dep.version}.md`;
    const altExpectedPath = `deps/${dep.name}@${dep.version}.md`;

    if (existingSet.has(expectedDocPath)) {
      items.push({
        name: dep.name,
        version: dep.version,
        ecosystem: dep.ecosystem,
        expectedDocPath,
        status: 'up_to_date',
        existingDocPath: expectedDocPath,
      });
      continue;
    }

    if (existingSet.has(altExpectedPath)) {
      items.push({
        name: dep.name,
        version: dep.version,
        ecosystem: dep.ecosystem,
        expectedDocPath: altExpectedPath,
        status: 'up_to_date',
        existingDocPath: altExpectedPath,
      });
      continue;
    }

    const staleMatch = existingDepDocs.find(
      (d) =>
        d.rel_path.startsWith(`deps/${safeName}@`) || d.rel_path.startsWith(`deps/${dep.name}@`),
    );

    if (staleMatch) {
      items.push({
        name: dep.name,
        version: dep.version,
        ecosystem: dep.ecosystem,
        expectedDocPath,
        status: 'stale',
        existingDocPath: staleMatch.rel_path,
      });
    } else {
      items.push({
        name: dep.name,
        version: dep.version,
        ecosystem: dep.ecosystem,
        expectedDocPath,
        status: 'missing',
        existingDocPath: null,
      });
    }
  }

  return {
    totalPinned: items.length,
    upToDateCount: items.filter((i) => i.status === 'up_to_date').length,
    staleCount: items.filter((i) => i.status === 'stale').length,
    missingCount: items.filter((i) => i.status === 'missing').length,
    items,
  };
}
