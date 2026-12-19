import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { DocFrontmatterSchema } from '@ai-knowledge/shared';
import type { DocFrontmatter } from '@ai-knowledge/shared';
import { hashContent } from './scanner.js';
import { DENIED_DIRS, assertPathInsideRoot, containsSecret, isDeniedPath } from './security.js';
import { estimateTokens } from './tokens.js';

export interface ParsedFrontmatterResult {
  frontmatter: DocFrontmatter | null;
  body: string;
  bodyStartLine: number;
  error: string | null;
}

export interface VaultIndexError {
  relPath: string;
  error: string;
}

export interface VaultIndexReport {
  vaultDir: string;
  totalScanned: number;
  indexedDocs: number;
  unchangedDocs: number;
  deletedDocs: number;
  invalidDocs: VaultIndexError[];
  skippedSecretChunks: number;
  durationMs: number;
}

export interface DocResult {
  id: number;
  path: string;
  title: string;
  type: string;
  tags: string[];
  readWhen: string;
  status: string;
  owner: string;
  lastReviewed: string | null;
  sources: string[];
  section: string | null;
  content: string;
  estimatedTokens: number;
}

function unquoteYamlValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (inner.length === 0) {
    return [];
  }
  return inner
    .split(',')
    .map((item) => unquoteYamlValue(item))
    .filter((item) => item.length > 0);
}

/**
 * Dependency-free YAML frontmatter parser validated with DocFrontmatterSchema.
 * Supports key: value, inline arrays [a, b], and block lists (- item).
 */
export function parseMarkdownFrontmatter(markdown: string): ParsedFrontmatterResult {
  const lines = markdown.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return {
      frontmatter: null,
      body: markdown,
      bodyStartLine: 1,
      error: 'Missing YAML frontmatter delimiter (---) on line 1',
    };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]?.trim() === '---') {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return {
      frontmatter: null,
      body: markdown,
      bodyStartLine: 1,
      error: 'Unterminated YAML frontmatter block (missing closing ---)',
    };
  }

  const rawRecord: Record<string, unknown> = {};
  let currentListKey: string | null = null;

  for (let i = 1; i < endIdx; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }

    const listMatch = /^-\s+(.*)$/.exec(trimmed);
    if (listMatch && currentListKey) {
      const existing = rawRecord[currentListKey];
      const arr = Array.isArray(existing) ? existing : [];
      arr.push(unquoteYamlValue(listMatch[1] ?? ''));
      rawRecord[currentListKey] = arr;
      continue;
    }

    const kvMatch = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(trimmed);
    if (!kvMatch) {
      continue;
    }
    const key = kvMatch[1] ?? '';
    const valueRaw = (kvMatch[2] ?? '').trim();
    currentListKey = null;

    if (valueRaw === '') {
      rawRecord[key] = [];
      currentListKey = key;
    } else if (valueRaw.startsWith('[') && valueRaw.endsWith(']')) {
      rawRecord[key] = parseInlineArray(valueRaw);
    } else if (valueRaw === 'null' || valueRaw === '~') {
      rawRecord[key] = null;
    } else {
      rawRecord[key] = unquoteYamlValue(valueRaw);
    }
  }

  const parsed = DocFrontmatterSchema.safeParse(rawRecord);
  const body = lines.slice(endIdx + 1).join('\n');
  const bodyStartLine = endIdx + 2;

  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'frontmatter'}: ${issue.message}`)
      .join('; ');
    return {
      frontmatter: null,
      body,
      bodyStartLine,
      error: msg,
    };
  }

  return {
    frontmatter: parsed.data,
    body,
    bodyStartLine,
    error: null,
  };
}

interface HeadingChunk {
  heading: string;
  startLine: number;
  endLine: number;
  content: string;
  estTokens: number;
}

export function chunkMarkdownByHeading(
  body: string,
  title: string,
  startOffsetLine = 1,
): HeadingChunk[] {
  const lines = body.split(/\r?\n/);
  const chunks: HeadingChunk[] = [];

  let currentHeading = title;
  let currentStart = 0;

  const flush = (endIdxExclusive: number) => {
    const slice = lines.slice(currentStart, endIdxExclusive);
    const content = slice.join('\n').trim();
    if (content.length === 0) {
      return;
    }
    chunks.push({
      heading: currentHeading,
      startLine: startOffsetLine + currentStart,
      endLine: startOffsetLine + endIdxExclusive - 1,
      content,
      estTokens: estimateTokens(content),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match) {
      if (i > currentStart) {
        flush(i);
      }
      currentHeading = match[1]?.trim() ?? title;
      currentStart = i;
    }
  }
  flush(lines.length);

  return chunks;
}

function deleteDocRecords(db: DatabaseSync, docId: number): void {
  db.prepare('DELETE FROM docs_fts WHERE doc_id = ?').run(docId);
  db.prepare('DELETE FROM docs WHERE id = ?').run(docId);
}

export function indexVault(db: DatabaseSync, vaultDir: string): VaultIndexReport {
  const startedAt = performance.now();
  if (!fs.existsSync(vaultDir)) {
    return {
      vaultDir,
      totalScanned: 0,
      indexedDocs: 0,
      unchangedDocs: 0,
      deletedDocs: 0,
      invalidDocs: [],
      skippedSecretChunks: 0,
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    };
  }

  const realVault = fs.realpathSync(vaultDir);
  const discovered: Array<{ relPath: string; absPath: string }> = [];

  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(realVault, full).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (DENIED_DIRS.has(entry.name)) {
          continue;
        }
        walk(full);
        continue;
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) {
        continue;
      }
      if (!entry.name.toLowerCase().endsWith('.md') || isDeniedPath(rel)) {
        continue;
      }
      try {
        const safeAbs = entry.isSymbolicLink() ? assertPathInsideRoot(realVault, rel) : full;
        discovered.push({ relPath: rel, absPath: safeAbs });
      } catch {
        // Ignore escaping symlinks
      }
    }
  };

  walk(realVault);
  discovered.sort((a, b) => a.relPath.localeCompare(b.relPath));

  const existingRows = db.prepare('SELECT id, rel_path, content_hash FROM docs').all() as Array<{
    id: number;
    rel_path: string;
    content_hash: string;
  }>;
  const existingByPath = new Map(existingRows.map((r) => [r.rel_path, r]));
  const seenPaths = new Set<string>();

  const invalidDocs: VaultIndexError[] = [];
  let indexedDocs = 0;
  let unchangedDocs = 0;
  let deletedDocs = 0;
  let skippedSecretChunks = 0;

  const insertDoc = db.prepare(
    `INSERT INTO docs (
       rel_path, title, doc_type, tags_json, read_when, status, owner,
       last_reviewed, sources_json, content_hash, est_tokens, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
  );
  const insertChunk = db.prepare(
    `INSERT INTO doc_chunks (doc_id, heading, start_line, end_line, content, est_tokens)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const insertFts = db.prepare(
    `INSERT INTO docs_fts (title, heading, content, tags, doc_id, doc_chunk_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  db.exec('BEGIN');
  try {
    for (const item of discovered) {
      seenPaths.add(item.relPath);
      const raw = fs.readFileSync(item.absPath, 'utf8');
      const contentHash = hashContent(raw);
      const prev = existingByPath.get(item.relPath);

      if (prev && prev.content_hash === contentHash) {
        unchangedDocs += 1;
        continue;
      }

      const parsed = parseMarkdownFrontmatter(raw);
      if (!parsed.frontmatter) {
        invalidDocs.push({
          relPath: item.relPath,
          error: parsed.error ?? 'Invalid frontmatter',
        });
        continue;
      }

      if (prev) {
        deleteDocRecords(db, prev.id);
      }

      const fm = parsed.frontmatter;
      const docTokens = estimateTokens(parsed.body);
      const res = insertDoc.run(
        item.relPath,
        fm.title,
        fm.type,
        JSON.stringify(fm.tags),
        fm.read_when,
        fm.status,
        fm.owner,
        fm.last_reviewed ?? null,
        JSON.stringify(fm.sources),
        contentHash,
        docTokens,
      );
      const docId = Number(res.lastInsertRowid);
      const chunks = chunkMarkdownByHeading(parsed.body, fm.title, parsed.bodyStartLine);
      const tagsText = fm.tags.join(' ');

      for (const chunk of chunks) {
        if (containsSecret(chunk.content)) {
          skippedSecretChunks += 1;
          continue;
        }
        const chunkRes = insertChunk.run(
          docId,
          chunk.heading,
          chunk.startLine,
          chunk.endLine,
          chunk.content,
          chunk.estTokens,
        );
        const docChunkId = Number(chunkRes.lastInsertRowid);
        insertFts.run(fm.title, chunk.heading, chunk.content, tagsText, docId, docChunkId);
      }

      indexedDocs += 1;
    }

    for (const [relPath, prev] of existingByPath) {
      if (!seenPaths.has(relPath)) {
        deleteDocRecords(db, prev.id);
        deletedDocs += 1;
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    vaultDir: realVault,
    totalScanned: discovered.length,
    indexedDocs,
    unchangedDocs,
    deletedDocs,
    invalidDocs,
    skippedSecretChunks,
    durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}

interface DocRow {
  id: number;
  rel_path: string;
  title: string;
  doc_type: string;
  tags_json: string;
  read_when: string;
  status: string;
  owner: string;
  last_reviewed: string | null;
  sources_json: string;
}

export function getDoc(
  db: DatabaseSync,
  vaultDir: string,
  idOrPath: string,
  section?: string,
): DocResult | null {
  const isNumeric = /^\d+$/.test(idOrPath.trim());
  const normalizedPath = idOrPath.replaceAll('\\', '/').replace(/^\/+/, '');

  const row = (
    isNumeric
      ? db
          .prepare(
            'SELECT id, rel_path, title, doc_type, tags_json, read_when, status, owner, last_reviewed, sources_json FROM docs WHERE id = ?',
          )
          .get(Number.parseInt(idOrPath.trim(), 10))
      : db
          .prepare(
            'SELECT id, rel_path, title, doc_type, tags_json, read_when, status, owner, last_reviewed, sources_json FROM docs WHERE rel_path = ?',
          )
          .get(normalizedPath)
  ) as DocRow | undefined;

  if (!row) {
    return null;
  }

  let content: string;
  let matchedSection: string | null = null;

  if (section && section.trim().length > 0) {
    const chunkRows = db
      .prepare('SELECT heading, content FROM doc_chunks WHERE doc_id = ? ORDER BY start_line')
      .all(row.id) as Array<{ heading: string; content: string }>;
    const needle = section.trim().toLowerCase();
    const match = chunkRows.find(
      (c) => c.heading.toLowerCase() === needle || c.heading.toLowerCase().includes(needle),
    );
    if (!match) {
      return null;
    }
    matchedSection = match.heading;
    content = match.content;
  } else {
    const absPath = assertPathInsideRoot(vaultDir, row.rel_path);
    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = parseMarkdownFrontmatter(raw);
    content = parsed.body.trim();
  }

  return {
    id: row.id,
    path: row.rel_path,
    title: row.title,
    type: row.doc_type,
    tags: JSON.parse(row.tags_json) as string[],
    readWhen: row.read_when,
    status: row.status,
    owner: row.owner,
    lastReviewed: row.last_reviewed,
    sources: JSON.parse(row.sources_json) as string[],
    section: matchedSection,
    content,
    estimatedTokens: estimateTokens(content),
  };
}

export interface DocListItem {
  id: number;
  path: string;
  title: string;
  type: string;
  tags: string[];
  readWhen: string;
  status: string;
  owner: string;
  lastReviewed: string | null;
  estimatedTokens: number;
  updatedAt: string;
}

export function listDocs(db: DatabaseSync): DocListItem[] {
  const rows = db
    .prepare(
      `SELECT id, rel_path, title, doc_type, tags_json, read_when, status, owner, last_reviewed, est_tokens, updated_at
       FROM docs
       ORDER BY rel_path`,
    )
    .all() as Array<{
    id: number;
    rel_path: string;
    title: string;
    doc_type: string;
    tags_json: string;
    read_when: string;
    status: string;
    owner: string;
    last_reviewed: string | null;
    est_tokens: number;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    path: r.rel_path,
    title: r.title,
    type: r.doc_type,
    tags: JSON.parse(r.tags_json) as string[],
    readWhen: r.read_when,
    status: r.status,
    owner: r.owner,
    lastReviewed: r.last_reviewed,
    estimatedTokens: r.est_tokens,
    updatedAt: r.updated_at,
  }));
}

export function saveDoc(
  db: DatabaseSync,
  vaultDir: string,
  relPath: string,
  markdown: string,
): VaultIndexReport {
  const normalized = relPath.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized.endsWith('.md') || normalized.includes('..') || isDeniedPath(normalized)) {
    throw new Error(`Invalid vault document path: ${relPath}`);
  }
  const parsed = parseMarkdownFrontmatter(markdown);
  if (!parsed.frontmatter) {
    throw new Error(`Invalid frontmatter: ${parsed.error ?? 'validation failed'}`);
  }
  fs.mkdirSync(vaultDir, { recursive: true });
  const targetAbs = path.resolve(vaultDir, normalized);
  fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
  fs.writeFileSync(targetAbs, markdown, 'utf8');
  assertPathInsideRoot(vaultDir, normalized);
  return indexVault(db, vaultDir);
}
