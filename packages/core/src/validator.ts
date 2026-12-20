import fs from 'node:fs';
import path from 'node:path';
import { MAX_DOC_LINES } from './automation.js';
import { DENIED_DIRS, containsPii, containsSecret, isDeniedPath } from './security.js';
import { parseMarkdownFrontmatter } from './vault.js';

export interface ValidationIssue {
  relPath: string;
  severity: 'error' | 'warning';
  code:
    | 'INVALID_FRONTMATTER'
    | 'SECRET_DETECTED'
    | 'PII_DETECTED'
    | 'BROKEN_LINK'
    | 'MISSING_VERIFICATION'
    | 'DUPLICATE_CONTENT'
    | 'OVERSIZED_DOC';
  message: string;
}

export interface VaultValidationReport {
  vaultDir: string;
  totalDocs: number;
  valid: boolean;
  errorCount: number;
  warningCount: number;
  issues: ValidationIssue[];
}

function tokenizeForSimilarity(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length >= 3);
  return new Set(words);
}

/**
 * Deterministic Jaccard token-set similarity (0.0 to 1.0) for duplicate detection.
 */
export function computeJaccardSimilarity(a: string, b: string): number {
  const setA = tokenizeForSimilarity(a);
  const setB = tokenizeForSimilarity(b);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 1000) / 1000;
}

const LOCAL_MD_LINK_REGEX = /\[[^\]]+\]\(([^)#\s]+)\)/g;

export function validateVault(
  vaultDir: string,
  options?: { duplicateThreshold?: number },
): VaultValidationReport {
  const duplicateThreshold = options?.duplicateThreshold ?? 0.75;
  const issues: ValidationIssue[] = [];

  if (!fs.existsSync(vaultDir)) {
    return {
      vaultDir,
      totalDocs: 0,
      valid: true,
      errorCount: 0,
      warningCount: 0,
      issues: [],
    };
  }

  const realVault = fs.realpathSync(vaultDir);
  const files: Array<{ relPath: string; absPath: string }> = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(realVault, full).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (!DENIED_DIRS.has(entry.name)) {
          walk(full);
        }
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md') || isDeniedPath(rel)) {
        continue;
      }
      files.push({ relPath: rel, absPath: full });
    }
  };
  walk(realVault);
  files.sort((a, b) => a.relPath.localeCompare(b.relPath));

  const parsedDocs: Array<{ relPath: string; textForDup: string }> = [];

  for (const item of files) {
    const raw = fs.readFileSync(item.absPath, 'utf8');
    const parsed = parseMarkdownFrontmatter(raw);

    if (!parsed.frontmatter) {
      issues.push({
        relPath: item.relPath,
        severity: 'error',
        code: 'INVALID_FRONTMATTER',
        message: parsed.error ?? 'Invalid YAML frontmatter',
      });
    } else {
      const fm = parsed.frontmatter;
      if (
        (fm.status === 'verified' || fm.status === 'approved') &&
        (!fm.verified_by || fm.verified_by.trim().length === 0)
      ) {
        issues.push({
          relPath: item.relPath,
          severity: 'error',
          code: 'MISSING_VERIFICATION',
          message: `Status '${fm.status}' requires a non-empty 'verified_by' evidence field.`,
        });
      }
      parsedDocs.push({
        relPath: item.relPath,
        textForDup: `${fm.title}\n${parsed.body}`,
      });
    }

    if (containsSecret(raw)) {
      issues.push({
        relPath: item.relPath,
        severity: 'error',
        code: 'SECRET_DETECTED',
        message: 'Document contains a pattern matching a secret or credential.',
      });
    }

    if (containsPii(raw)) {
      issues.push({
        relPath: item.relPath,
        severity: 'error',
        code: 'PII_DETECTED',
        message: 'Document contains potential PII or credential-bearing connection string.',
      });
    }

    const lineCount = raw.split(/\r?\n/).length;
    if (lineCount > MAX_DOC_LINES) {
      issues.push({
        relPath: item.relPath,
        severity: 'warning',
        code: 'OVERSIZED_DOC',
        message: `Document has ${String(lineCount)} lines (recommended <= ${String(MAX_DOC_LINES)} lines).`,
      });
    }

    // Broken local relative markdown links
    LOCAL_MD_LINK_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null = LOCAL_MD_LINK_REGEX.exec(parsed.body);
    while (match !== null) {
      const target = match[1];
      if (
        target &&
        !target.startsWith('http://') &&
        !target.startsWith('https://') &&
        !target.startsWith('mailto:') &&
        !target.startsWith('file://')
      ) {
        const resolved = path.resolve(path.dirname(item.absPath), target);
        if (!fs.existsSync(resolved)) {
          issues.push({
            relPath: item.relPath,
            severity: 'error',
            code: 'BROKEN_LINK',
            message: `Broken local link target: '${target}'`,
          });
        }
      }
      match = LOCAL_MD_LINK_REGEX.exec(parsed.body);
    }
  }

  // Pairwise duplicate / near-duplicate detection
  for (let i = 0; i < parsedDocs.length; i++) {
    for (let j = i + 1; j < parsedDocs.length; j++) {
      const a = parsedDocs[i];
      const b = parsedDocs[j];
      if (!a || !b) continue;
      const sim = computeJaccardSimilarity(a.textForDup, b.textForDup);
      if (sim >= duplicateThreshold) {
        issues.push({
          relPath: b.relPath,
          severity: 'warning',
          code: 'DUPLICATE_CONTENT',
          message: `High similarity (${String(Math.round(sim * 100))}%) with '${a.relPath}'. Consider merging or using 'supersedes'.`,
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    vaultDir: realVault,
    totalDocs: files.length,
    valid: errorCount === 0,
    errorCount,
    warningCount,
    issues,
  };
}
