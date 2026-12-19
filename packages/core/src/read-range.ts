import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { ReadRangeOutputSchema } from '@ai-knowledge/shared';
import type { ProjectRecord, ReadRangeInput, ReadRangeOutput } from '@ai-knowledge/shared';
import { loadProjectPolicy, resolveClientProfile } from './policy.js';
import { assertPathInsideRoot, containsSecret, isDeniedPath } from './security.js';
import { estimateTokens } from './tokens.js';

export function readFileRange(
  db: DatabaseSync,
  project: ProjectRecord,
  input: ReadRangeInput,
  client = 'antigravity',
): ReadRangeOutput {
  const normalizedRel = input.path.replaceAll('\\', '/').replace(/^\/+/, '');
  if (isDeniedPath(normalizedRel)) {
    throw new Error(`Access denied for sensitive path: ${normalizedRel}`);
  }

  const absPath = assertPathInsideRoot(project.root_path, normalizedRel);
  const raw = fs.readFileSync(absPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const totalLines = lines.length;

  let startLine = input.start ?? 1;
  let endLine = input.end ?? Math.min(totalLines, startLine + 119);
  let resolvedSymbol: string | null = null;

  if (input.symbol) {
    const symRow = db
      .prepare(
        `SELECT s.name, s.start_line, s.end_line
         FROM symbols s
         JOIN files f ON f.id = s.file_id
         WHERE s.project_id = ? AND f.rel_path = ?
           AND (s.name = ? OR s.name LIKE ?)
         ORDER BY CASE WHEN s.name = ? THEN 0 ELSE 1 END
         LIMIT 1`,
      )
      .get(project.id, normalizedRel, input.symbol, `%${input.symbol}`, input.symbol) as
      { name: string; start_line: number; end_line: number } | undefined;

    if (!symRow) {
      throw new Error(`Symbol '${input.symbol}' not found in '${normalizedRel}'.`);
    }
    resolvedSymbol = symRow.name;
    startLine = symRow.start_line;
    endLine = symRow.end_line;
  }

  const contextLines = input.context_lines ?? 0;
  startLine = Math.max(1, startLine - contextLines);
  endLine = Math.min(Math.max(1, totalLines), Math.max(startLine, endLine + contextLines));

  const policy = loadProjectPolicy(project.root_path);
  const maxTokens = resolveClientProfile(policy, client).max_file_tokens;
  const maxChars = maxTokens * 4;

  const selected = lines.slice(startLine - 1, endLine);
  let truncated = false;
  const outputLines: string[] = [];
  let charCount = 0;

  for (let i = 0; i < selected.length; i++) {
    const lineNum = startLine + i;
    const rawLine = selected[i] ?? '';
    const safeLine = containsSecret(rawLine) ? '[REDACTED SECRET LINE]' : rawLine;
    const formatted = `${String(lineNum)}: ${safeLine}`;
    if (charCount + formatted.length + 1 > maxChars && outputLines.length > 0) {
      truncated = true;
      break;
    }
    outputLines.push(formatted);
    charCount += formatted.length + 1;
  }

  const content = outputLines.join('\n');
  const finalEndLine = startLine + Math.max(0, outputLines.length - 1);

  return ReadRangeOutputSchema.parse({
    project: project.name,
    path: normalizedRel,
    symbol: resolvedSymbol,
    start_line: startLine,
    end_line: finalEndLine,
    total_lines: totalLines,
    truncated,
    estimated_tokens: estimateTokens(content),
    content,
  });
}
