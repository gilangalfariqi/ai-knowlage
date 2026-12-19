import type { DatabaseSync } from 'node:sqlite';
import { estimateTokens } from './tokens.js';

export interface RepoMapOptions {
  maxTokens?: number;
  scope?: string;
}

export interface RepoMapResult {
  map: string;
  estimatedTokens: number;
  includedFiles: number;
  totalFiles: number;
  truncated: boolean;
}

interface RankedFileRow {
  id: number;
  rel_path: string;
  in_degree: number;
  out_degree: number;
  symbol_count: number;
}

interface SymbolRow {
  file_id: number;
  signature: string;
  start_line: number;
}

export function buildRepoMap(
  db: DatabaseSync,
  projectId: number,
  options?: RepoMapOptions,
): RepoMapResult {
  const maxTokens = options?.maxTokens ?? 2000;
  const scopePrefix = options?.scope?.replaceAll('\\', '/').replace(/^\/+/, '');

  const files = db
    .prepare(
      `SELECT
         f.id,
         f.rel_path,
         (SELECT COUNT(*) FROM edges e WHERE e.project_id = f.project_id AND e.to_file_id = f.id) AS in_degree,
         (SELECT COUNT(*) FROM edges e WHERE e.project_id = f.project_id AND e.from_file_id = f.id AND e.to_file_id IS NOT NULL) AS out_degree,
         (SELECT COUNT(*) FROM symbols s WHERE s.file_id = f.id) AS symbol_count
       FROM files f
       WHERE f.project_id = ?`,
    )
    .all(projectId) as unknown as RankedFileRow[];

  const filtered = scopePrefix ? files.filter((f) => f.rel_path.startsWith(scopePrefix)) : files;

  filtered.sort((a, b) => {
    const scoreA = a.in_degree * 3 + a.out_degree + a.symbol_count * 0.25;
    const scoreB = b.in_degree * 3 + b.out_degree + b.symbol_count * 0.25;
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    return a.rel_path.localeCompare(b.rel_path);
  });

  const symbols = db
    .prepare(
      `SELECT file_id, signature, start_line
       FROM symbols
       WHERE project_id = ?
       ORDER BY file_id, start_line`,
    )
    .all(projectId) as unknown as SymbolRow[];

  const symbolsByFile = new Map<number, SymbolRow[]>();
  for (const sym of symbols) {
    const list = symbolsByFile.get(sym.file_id) ?? [];
    list.push(sym);
    symbolsByFile.set(sym.file_id, list);
  }

  const sections: string[] = [];
  let usedTokens = 0;
  let includedFiles = 0;
  let truncated = false;

  for (const file of filtered) {
    const fileSymbols = symbolsByFile.get(file.id) ?? [];
    const lines = [file.rel_path];
    for (const sym of fileSymbols) {
      lines.push(`  L${String(sym.start_line)}: ${sym.signature}`);
    }
    const block = lines.join('\n');
    const blockTokens = estimateTokens(block) + 1;

    if (usedTokens + blockTokens > maxTokens) {
      truncated = true;
      break;
    }

    sections.push(block);
    usedTokens += blockTokens;
    includedFiles += 1;
  }

  const map = sections.join('\n');
  return {
    map,
    estimatedTokens: estimateTokens(map),
    includedFiles,
    totalFiles: filtered.length,
    truncated,
  };
}
