import fs from 'node:fs';
import path from 'node:path';

export const DENIED_DIRS = new Set([
  '.git',
  'node_modules',
  'vendor',
  'build',
  'dist',
  '.next',
  '.nuxt',
  'coverage',
]);

const DENIED_FILE_PATTERNS: readonly RegExp[] = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /^id_rsa(\.|$)/i,
  /^id_ed25519(\.|$)/i,
  /^credentials($|\.|_|-)/i,
  /secret/i,
  /\.p12$/i,
  /\.pfx$/i,
];

const SECRET_CONTENT_PATTERNS: readonly RegExp[] = [
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bASIA[0-9A-Z]{16}\b/,
  /\bghp_[A-Za-z0-9]{36}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{22,}\b/,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bsk-(?:live|test|proj)?-?[A-Za-z0-9]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /(?:^|[\s"'`])(?:api_?key|secret_?key|access_?token|private_?key|db_?password|auth_?token)\s*[:=]\s*["'][A-Za-z0-9/+_=-]{16,}["']/i,
];

export class PathTraversalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathTraversalError';
  }
}

function normalizeForComparison(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Verifies that `targetPath` resolves via `realpath` strictly inside `rootDir`.
 * Prevents `..` traversal, out-of-root absolute paths, and symlink escapes.
 */
export function assertPathInsideRoot(rootDir: string, targetPath: string): string {
  let realRoot: string;
  try {
    realRoot = fs.realpathSync(rootDir);
  } catch (err) {
    throw new PathTraversalError(
      `Project root does not exist or is unreadable: ${rootDir} (${err instanceof Error ? err.message : String(err)})`,
    );
  }

  const candidate = path.isAbsolute(targetPath) ? targetPath : path.resolve(realRoot, targetPath);

  let realTarget: string;
  try {
    realTarget = fs.realpathSync(candidate);
  } catch (err) {
    throw new PathTraversalError(
      `Target path cannot be resolved safely: ${targetPath} (${err instanceof Error ? err.message : String(err)})`,
    );
  }

  const cmpRoot = normalizeForComparison(realRoot);
  const cmpTarget = normalizeForComparison(realTarget);
  const rel = path.relative(cmpRoot, cmpTarget);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new PathTraversalError(`Path escapes registered project root: ${targetPath}`);
  }

  return realTarget;
}

/**
 * Checks whether a project-relative POSIX/Windows path matches the index deny-list.
 * Note: `.env.example` / `.env.sample` / `.env.template` are safe templates and allowed.
 */
export function isDeniedPath(relPath: string): boolean {
  const normalized = relPath.replaceAll('\\', '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) {
    return false;
  }

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (seg !== undefined && DENIED_DIRS.has(seg)) {
      return true;
    }
  }

  const fileName = segments[segments.length - 1] ?? '';
  if (DENIED_DIRS.has(fileName)) {
    return true;
  }

  if (/^\.env\.(example|sample|template)$/i.test(fileName)) {
    return false;
  }

  return DENIED_FILE_PATTERNS.some((pattern) => pattern.test(fileName));
}

/**
 * Detects whether a text chunk likely contains a hardcoded secret or credential.
 */
export function containsSecret(text: string): boolean {
  return SECRET_CONTENT_PATTERNS.some((pattern) => pattern.test(text));
}

const PII_PATTERNS: readonly RegExp[] = [
  // Connection strings with embedded credentials (e.g. postgres://user:pass@host)
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s/@]+:[^@\s/]+@[^\s/]+/i,
  // Personal emails (excluding safe example/test domains)
  /\b[a-zA-Z0-9._%+-]+@(?!example\.(?:com|org|test)|localhost|test\.local)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/,
  // Credit card / 16-digit numeric ID blocks (e.g., NIK / card numbers)
  /\b(?:\d{4}[-\s]?){3}\d{4}\b/,
];

/**
 * Detects common PII or credential-bearing connection strings in knowledge docs.
 */
export function containsPii(text: string): boolean {
  return PII_PATTERNS.some((pattern) => pattern.test(text));
}
