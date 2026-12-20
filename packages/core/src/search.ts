import type { DatabaseSync } from 'node:sqlite';
import type { SearchKnowledgeFilters } from '@ai-knowledge/shared';
import { searchChunksByVector } from './embeddings.js';

export interface CodeSearchHit {
  chunkId: number;
  path: string;
  symbol: string | null;
  kind: string;
  startLine: number;
  endLine: number;
  snippet: string;
  score: number;
  estimatedTokens: number;
}

export interface KnowledgeSearchHit {
  docId: number;
  path: string;
  title: string;
  type: string;
  status: string;
  section: string;
  readWhen: string;
  tags: string[];
  snippet: string;
  score: number;
  estimatedTokens: number;
}

/**
 * Converts arbitrary user/code query text into a safe FTS5 MATCH expression.
 * Uses OR between quoted tokens so multi-word queries don't fail on missing words.
 */
export function sanitizeFtsQuery(rawQuery: string): string | null {
  const tokens = rawQuery
    .split(/[^a-zA-Z0-9_]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return null;
  }

  const unique = [...new Set(tokens.slice(0, 12))];
  return unique.map((t) => `"${t}"`).join(' OR ');
}

/**
 * Reciprocal Rank Fusion (RRF, k=60) combining multiple ranked item lists.
 */
export function reciprocalRankFusion<T extends string | number>(
  rankings: ReadonlyArray<readonly T[]>,
  k = 60,
): Array<{ id: T; score: number }> {
  const scores = new Map<T, number>();
  for (const list of rankings) {
    for (let i = 0; i < list.length; i++) {
      const id = list[i];
      if (id === undefined) {
        continue;
      }
      const prev = scores.get(id) ?? 0;
      scores.set(id, prev + 1 / (k + i + 1));
    }
  }
  return [...scores.entries()]
    .map(([id, score]) => ({ id, score: Math.round(score * 100000) / 100000 }))
    .sort((a, b) => b.score - a.score);
}

interface ChunkRow {
  id: number;
  rel_path: string;
  symbol_name: string | null;
  kind: string;
  start_line: number;
  end_line: number;
  content: string;
  est_tokens: number;
}

/**
 * Hybrid code search: FTS5 BM25 + exact/prefix symbol match + optional vector KNN
 * merged via RRF (k=60). When `queryVector` is null/omitted (`provider=none`),
 * falls back cleanly to 2-signal FTS5 + symbol RRF.
 */
export function searchCode(
  db: DatabaseSync,
  projectId: number,
  query: string,
  limit = 10,
  queryVector?: Float32Array | null,
): CodeSearchHit[] {
  const ftsExpr = sanitizeFtsQuery(query);
  const ftsIds: number[] = [];

  if (ftsExpr) {
    const ftsRows = db
      .prepare(
        `SELECT chunk_id
         FROM chunks_fts
         WHERE project_id = ? AND chunks_fts MATCH ?
         ORDER BY bm25(chunks_fts)
         LIMIT ?`,
      )
      .all(projectId, ftsExpr, limit * 3) as Array<{ chunk_id: number }>;
    for (const r of ftsRows) {
      ftsIds.push(r.chunk_id);
    }
  }

  // Exact & prefix symbol match
  const rawTokens = query
    .split(/[^a-zA-Z0-9_.:]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const symbolChunkIds: number[] = [];
  const seenSym = new Set<number>();

  if (rawTokens.length > 0) {
    const exactStmt = db.prepare(
      `SELECT c.id AS chunk_id
       FROM chunks c
       WHERE c.project_id = ? AND (LOWER(c.symbol_name) = LOWER(?) OR LOWER(c.symbol_name) LIKE LOWER(?))
       ORDER BY CASE WHEN LOWER(c.symbol_name) = LOWER(?) THEN 0 ELSE 1 END, c.id
       LIMIT ?`,
    );

    for (const token of rawTokens.slice(0, 5)) {
      const rows = exactStmt.all(projectId, token, `%${token}%`, token, limit * 2) as Array<{
        chunk_id: number;
      }>;
      for (const r of rows) {
        const cid = r.chunk_id;
        if (!seenSym.has(cid)) {
          seenSym.add(cid);
          symbolChunkIds.push(cid);
        }
      }
    }
  }

  const vectorIds = queryVector ? searchChunksByVector(db, projectId, queryVector, limit * 3) : [];

  const rankings: Array<readonly number[]> =
    vectorIds.length > 0 ? [ftsIds, symbolChunkIds, vectorIds] : [ftsIds, symbolChunkIds];
  const fused = reciprocalRankFusion(rankings, 60).slice(0, limit);
  if (fused.length === 0) {
    return [];
  }

  const getChunk = db.prepare(
    `SELECT c.id, f.rel_path, c.symbol_name, c.kind, c.start_line, c.end_line, c.content, c.est_tokens
     FROM chunks c
     JOIN files f ON f.id = c.file_id
     WHERE c.id = ?`,
  );

  const hits: CodeSearchHit[] = [];
  for (const item of fused) {
    const row = getChunk.get(item.id) as ChunkRow | undefined;
    if (!row) {
      continue;
    }
    const snippet = row.content.length > 600 ? `${row.content.slice(0, 597)}...` : row.content;
    hits.push({
      chunkId: row.id,
      path: row.rel_path,
      symbol: row.symbol_name,
      kind: row.kind,
      startLine: row.start_line,
      endLine: row.end_line,
      snippet,
      score: item.score,
      estimatedTokens: row.est_tokens,
    });
  }

  return hits;
}

interface KnowledgeJoinRow {
  doc_id: number;
  rel_path: string;
  title: string;
  doc_type: string;
  status: string;
  tags_json: string;
  read_when: string;
  heading: string;
  content: string;
  est_tokens: number;
  rank: number;
}

export function searchKnowledge(
  db: DatabaseSync,
  query: string,
  filters?: SearchKnowledgeFilters,
  limit = 10,
): KnowledgeSearchHit[] {
  const ftsExpr = sanitizeFtsQuery(query);
  if (!ftsExpr) {
    return [];
  }

  const rows = db
    .prepare(
      `SELECT
         d.id AS doc_id,
         d.rel_path,
         d.title,
         d.doc_type,
         d.status,
         d.tags_json,
         d.read_when,
         dc.heading,
         dc.content,
         dc.est_tokens,
         bm25(docs_fts) AS rank
       FROM docs_fts
       JOIN doc_chunks dc ON dc.id = docs_fts.doc_chunk_id
       JOIN docs d ON d.id = docs_fts.doc_id
       WHERE docs_fts MATCH ?
       ORDER BY rank
       LIMIT ?`,
    )
    .all(ftsExpr, limit * 4) as unknown as KnowledgeJoinRow[];

  const hits: KnowledgeSearchHit[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) {
      continue;
    }
    const tags = JSON.parse(row.tags_json) as string[];

    if (filters?.type && row.doc_type !== filters.type) {
      continue;
    }
    if (filters?.status && row.status !== filters.status) {
      continue;
    }
    if (filters?.project && !row.rel_path.startsWith(`projects/${filters.project}/`)) {
      continue;
    }
    if (filters?.tags && filters.tags.length > 0) {
      const lowerTags = new Set(tags.map((t) => t.toLowerCase()));
      const hasAll = filters.tags.every((reqTag) => lowerTags.has(reqTag.toLowerCase()));
      if (!hasAll) {
        continue;
      }
    }

    const baseScore = 1 / (60 + i + 1);
    let statusBoost = 1.0;
    if (row.status === 'verified' || row.status === 'approved') {
      statusBoost = 1.2;
    } else if (row.status === 'deprecated') {
      statusBoost = 0.4;
    }
    const projectBoost =
      filters?.project && row.rel_path.startsWith(`projects/${filters.project}/`) ? 1.15 : 1.0;

    const snippet = row.content.length > 600 ? `${row.content.slice(0, 597)}...` : row.content;
    hits.push({
      docId: row.doc_id,
      path: row.rel_path,
      title: row.title,
      type: row.doc_type,
      status: row.status,
      section: row.heading,
      readWhen: row.read_when,
      tags,
      snippet,
      score: Math.round(baseScore * statusBoost * projectBoost * 100000) / 100000,
      estimatedTokens: row.est_tokens,
    });

    if (hits.length >= limit) {
      break;
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits;
}
