import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { IndexReport, ProjectRecord } from '@ai-knowledge/shared';
import { parseSourceFile } from './parser.js';
import type { ParsedFile } from './parser.js';
import { readProjectFileSafe, scanProjectFiles } from './scanner.js';
import type { ScannedFile } from './scanner.js';
import { containsSecret } from './security.js';

const RESOLVABLE_EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '.php', '.dart'];

function resolveRelativeImport(
  fromRelPath: string,
  specifier: string,
  knownFiles: Map<string, number>,
): number | null {
  if (!specifier.startsWith('.')) {
    return null;
  }

  const fromDir = path.posix.dirname(fromRelPath);
  const rawTarget = path.posix.normalize(path.posix.join(fromDir, specifier));

  // Handle TypeScript NodeNext `.js` -> `.ts`/`.tsx` mapping
  const candidates = new Set<string>([rawTarget]);
  if (rawTarget.endsWith('.js')) {
    const stem = rawTarget.slice(0, -3);
    candidates.add(`${stem}.ts`);
    candidates.add(`${stem}.tsx`);
    candidates.add(`${stem}.mts`);
  } else if (rawTarget.endsWith('.mjs')) {
    candidates.add(`${rawTarget.slice(0, -4)}.mts`);
  }

  for (const base of candidates) {
    for (const ext of RESOLVABLE_EXTENSIONS) {
      const candidate = `${base}${ext}`;
      const found = knownFiles.get(candidate);
      if (found !== undefined) {
        return found;
      }
    }
    for (const indexFile of ['index.ts', 'index.tsx', 'index.js', 'index.mjs']) {
      const candidate = path.posix.join(base, indexFile);
      const found = knownFiles.get(candidate);
      if (found !== undefined) {
        return found;
      }
    }
  }

  return null;
}

function deleteFileRecords(db: DatabaseSync, fileId: number): void {
  const chunkRows = db.prepare('SELECT id FROM chunks WHERE file_id = ?').all(fileId) as Array<{
    id: number;
  }>;
  const deleteFts = db.prepare('DELETE FROM chunks_fts WHERE chunk_id = ?');
  for (const row of chunkRows) {
    deleteFts.run(row.id);
  }
  db.prepare('DELETE FROM files WHERE id = ?').run(fileId);
}

function upsertParsedFile(
  db: DatabaseSync,
  projectId: number,
  file: ScannedFile,
  parsed: ParsedFile,
): { fileId: number; skippedSecretChunks: number } {
  const existing = db
    .prepare('SELECT id FROM files WHERE project_id = ? AND rel_path = ?')
    .get(projectId, file.relPath) as { id: number } | undefined;

  if (existing) {
    deleteFileRecords(db, existing.id);
  }

  const fileRes = db
    .prepare(
      `INSERT INTO files (project_id, rel_path, language, content_hash, size_bytes, line_count, indexed_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
    )
    .run(projectId, file.relPath, file.language, file.contentHash, file.sizeBytes, file.lineCount);

  const fileId = Number(fileRes.lastInsertRowid);

  const insertChunk = db.prepare(
    `INSERT INTO chunks (project_id, file_id, symbol_name, kind, start_line, end_line, content, est_tokens)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertFts = db.prepare(
    `INSERT INTO chunks_fts (content, symbol_name, rel_path, project_id, chunk_id)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const insertSymbol = db.prepare(
    `INSERT INTO symbols (project_id, file_id, name, kind, signature, start_line, end_line)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertEdge = db.prepare(
    `INSERT INTO edges (project_id, from_file_id, to_file_id, raw_specifier, kind)
     VALUES (?, ?, NULL, ?, 'import')`,
  );

  let skippedSecretChunks = 0;
  for (const chunk of parsed.chunks) {
    if (containsSecret(chunk.content)) {
      skippedSecretChunks += 1;
      continue;
    }
    const chunkRes = insertChunk.run(
      projectId,
      fileId,
      chunk.symbolName,
      chunk.kind,
      chunk.startLine,
      chunk.endLine,
      chunk.content,
      chunk.estTokens,
    );
    const chunkId = Number(chunkRes.lastInsertRowid);
    insertFts.run(chunk.content, chunk.symbolName ?? '', file.relPath, projectId, chunkId);
  }

  for (const sym of parsed.symbols) {
    if (containsSecret(sym.signature)) {
      continue;
    }
    insertSymbol.run(
      projectId,
      fileId,
      sym.name,
      sym.kind,
      sym.signature,
      sym.startLine,
      sym.endLine,
    );
  }

  for (const specifier of parsed.imports) {
    insertEdge.run(projectId, fileId, specifier);
  }

  return { fileId, skippedSecretChunks };
}

function resolveProjectEdges(db: DatabaseSync, projectId: number): void {
  const fileRows = db
    .prepare('SELECT id, rel_path FROM files WHERE project_id = ?')
    .all(projectId) as Array<{ id: number; rel_path: string }>;

  const knownFiles = new Map<string, number>();
  const fileIdToPath = new Map<number, string>();
  for (const row of fileRows) {
    knownFiles.set(row.rel_path, row.id);
    fileIdToPath.set(row.id, row.rel_path);
  }

  const edgeRows = db
    .prepare('SELECT id, from_file_id, raw_specifier FROM edges WHERE project_id = ?')
    .all(projectId) as Array<{ id: number; from_file_id: number; raw_specifier: string }>;

  const updateEdge = db.prepare('UPDATE edges SET to_file_id = ? WHERE id = ?');
  for (const edge of edgeRows) {
    const fromPath = fileIdToPath.get(edge.from_file_id);
    if (!fromPath) {
      continue;
    }
    const targetId = resolveRelativeImport(fromPath, edge.raw_specifier, knownFiles);
    updateEdge.run(targetId, edge.id);
  }
}

export async function indexProject(db: DatabaseSync, project: ProjectRecord): Promise<IndexReport> {
  const startedAt = performance.now();
  const scan = scanProjectFiles(project.root_path);

  const existingRows = db
    .prepare('SELECT id, rel_path, content_hash FROM files WHERE project_id = ?')
    .all(project.id) as Array<{ id: number; rel_path: string; content_hash: string }>;

  const existingByPath = new Map(existingRows.map((r) => [r.rel_path, r]));
  const seenPaths = new Set<string>();

  const toParse: ScannedFile[] = [];
  let unchangedFiles = 0;

  for (const file of scan.files) {
    seenPaths.add(file.relPath);
    const prev = existingByPath.get(file.relPath);
    if (prev && prev.content_hash === file.contentHash) {
      unchangedFiles += 1;
      continue;
    }
    toParse.push(file);
  }

  const parsedEntries: Array<{ file: ScannedFile; parsed: ParsedFile }> = [];
  for (const file of toParse) {
    const parsed = await parseSourceFile(file.content, file.language);
    parsedEntries.push({ file, parsed });
  }

  let deletedFiles = 0;
  let skippedSecretChunks = 0;

  db.exec('BEGIN');
  try {
    for (const [relPath, prev] of existingByPath) {
      if (!seenPaths.has(relPath)) {
        deleteFileRecords(db, prev.id);
        deletedFiles += 1;
      }
    }

    for (const entry of parsedEntries) {
      const res = upsertParsedFile(db, project.id, entry.file, entry.parsed);
      skippedSecretChunks += res.skippedSecretChunks;
    }

    if (parsedEntries.length > 0 || deletedFiles > 0) {
      resolveProjectEdges(db, project.id);
    }

    db.prepare("UPDATE projects SET last_indexed_at = datetime('now') WHERE id = ?").run(
      project.id,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const counts = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM chunks WHERE project_id = ?) AS chunks,
         (SELECT COUNT(*) FROM symbols WHERE project_id = ?) AS symbols,
         (SELECT COUNT(*) FROM edges WHERE project_id = ?) AS edges`,
    )
    .get(project.id, project.id, project.id) as {
    chunks: number;
    symbols: number;
    edges: number;
  };

  return {
    project: project.name,
    rootPath: project.root_path,
    totalScanned: scan.files.length,
    indexedFiles: parsedEntries.length,
    unchangedFiles,
    deletedFiles,
    skippedDeniedFiles: scan.skippedDeniedFiles,
    skippedBinaryOrLargeFiles: scan.skippedBinaryOrLargeFiles,
    skippedSecretChunks,
    totalChunks: counts.chunks,
    totalSymbols: counts.symbols,
    totalEdges: counts.edges,
    durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}

export async function indexSingleFile(
  db: DatabaseSync,
  project: ProjectRecord,
  relPath: string,
): Promise<{ status: 'indexed' | 'unchanged' | 'removed' | 'skipped'; durationMs: number }> {
  const startedAt = performance.now();
  const normalizedRel = relPath.replaceAll('\\', '/');

  let scanned: ScannedFile | null = null;
  try {
    scanned = readProjectFileSafe(project.root_path, normalizedRel);
  } catch {
    scanned = null;
  }

  const existing = db
    .prepare('SELECT id, content_hash FROM files WHERE project_id = ? AND rel_path = ?')
    .get(project.id, normalizedRel) as { id: number; content_hash: string } | undefined;

  if (!scanned) {
    if (existing) {
      db.exec('BEGIN');
      try {
        deleteFileRecords(db, existing.id);
        resolveProjectEdges(db, project.id);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return {
        status: 'removed',
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      };
    }
    return {
      status: 'skipped',
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    };
  }

  if (existing && existing.content_hash === scanned.contentHash) {
    return {
      status: 'unchanged',
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    };
  }

  const parsed = await parseSourceFile(scanned.content, scanned.language);
  db.exec('BEGIN');
  try {
    upsertParsedFile(db, project.id, scanned, parsed);
    resolveProjectEdges(db, project.id);
    db.prepare("UPDATE projects SET last_indexed_at = datetime('now') WHERE id = ?").run(
      project.id,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    status: 'indexed',
    durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}

export async function reindexProject(
  db: DatabaseSync,
  project: ProjectRecord,
): Promise<IndexReport> {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM chunks_fts WHERE project_id = ?').run(project.id);
    db.prepare('DELETE FROM files WHERE project_id = ?').run(project.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return indexProject(db, project);
}
