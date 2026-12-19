import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ignore from 'ignore';
import { DENIED_DIRS, assertPathInsideRoot, isDeniedPath } from './security.js';

export const DEFAULT_MAX_FILE_BYTES = 1_000_000; // 1 MB

export interface ScannedFile {
  relPath: string;
  absPath: string;
  language: string;
  contentHash: string;
  sizeBytes: number;
  lineCount: number;
  content: string;
}

export interface ScanResult {
  files: ScannedFile[];
  skippedDeniedFiles: number;
  skippedBinaryOrLargeFiles: number;
}

const EXT_TO_LANGUAGE: Readonly<Record<string, string>> = {
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'tsx',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.jsx': 'javascript',
  '.php': 'php',
  '.dart': 'dart',
  '.md': 'markdown',
  '.mdx': 'markdown',
  '.json': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.sql': 'sql',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.css': 'css',
  '.html': 'html',
  '.sh': 'shell',
  '.ps1': 'powershell',
};

export function detectLanguage(relPath: string): string {
  const ext = path.extname(relPath).toLowerCase();
  return EXT_TO_LANGUAGE[ext] ?? 'text';
}

export function isProbablyBinary(buffer: Buffer): boolean {
  const sampleLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buffer[i] === 0) {
      return true;
    }
  }
  return false;
}

export function hashContent(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function loadGitignore(rootDir: string): ReturnType<typeof ignore> {
  const ig = ignore();
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    try {
      const raw = fs.readFileSync(gitignorePath, 'utf8');
      ig.add(raw);
    } catch {
      // Ignore unreadable .gitignore
    }
  }
  return ig;
}

export function readProjectFileSafe(
  rootDir: string,
  relPath: string,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  options?: { preResolvedRoot?: string; trustNonSymlink?: boolean },
): ScannedFile | null {
  const normalizedRel = relPath.replaceAll('\\', '/');
  if (isDeniedPath(normalizedRel)) {
    return null;
  }

  const absPath =
    options?.trustNonSymlink && options.preResolvedRoot
      ? path.resolve(options.preResolvedRoot, normalizedRel)
      : assertPathInsideRoot(options?.preResolvedRoot ?? rootDir, normalizedRel);
  const stat = fs.statSync(absPath);
  if (!stat.isFile() || stat.size > maxFileBytes) {
    return null;
  }

  const rawBuf = fs.readFileSync(absPath);
  if (isProbablyBinary(rawBuf)) {
    return null;
  }

  const content = rawBuf.toString('utf8');
  const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;

  return {
    relPath: normalizedRel,
    absPath,
    language: detectLanguage(normalizedRel),
    contentHash: hashContent(content),
    sizeBytes: stat.size,
    lineCount,
    content,
  };
}

export function scanProjectFiles(rootDir: string, options?: { maxFileBytes?: number }): ScanResult {
  const realRoot = fs.realpathSync(rootDir);
  const maxFileBytes = options?.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const ig = loadGitignore(realRoot);

  const files: ScannedFile[] = [];
  let skippedDeniedFiles = 0;
  let skippedBinaryOrLargeFiles = 0;

  const walk = (currentDir: string) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path.relative(realRoot, fullPath).replaceAll('\\', '/');

      if (entry.isDirectory()) {
        if (DENIED_DIRS.has(entry.name) || ig.ignores(`${relPosix}/`)) {
          continue;
        }
        walk(fullPath);
        continue;
      }

      if (!entry.isFile() && !entry.isSymbolicLink()) {
        continue;
      }

      if (ig.ignores(relPosix)) {
        continue;
      }

      if (isDeniedPath(relPosix)) {
        skippedDeniedFiles += 1;
        continue;
      }

      try {
        const scanned = readProjectFileSafe(realRoot, relPosix, maxFileBytes, {
          preResolvedRoot: realRoot,
          trustNonSymlink: !entry.isSymbolicLink(),
        });
        if (!scanned) {
          skippedBinaryOrLargeFiles += 1;
          continue;
        }
        files.push(scanned);
      } catch {
        // Symlink escaping project root or unreadable file
        skippedDeniedFiles += 1;
      }
    }
  };

  walk(realRoot);
  files.sort((a, b) => a.relPath.localeCompare(b.relPath));

  return {
    files,
    skippedDeniedFiles,
    skippedBinaryOrLargeFiles,
  };
}
