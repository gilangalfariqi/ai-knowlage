import fs from 'node:fs';
import path from 'node:path';

export const MANAGED_BEGIN = '<!-- ai-knowledge:begin -->';
export const MANAGED_END = '<!-- ai-knowledge:end -->';

/**
 * Replaces only the managed block (`<!-- ai-knowledge:begin -->` ... `<!-- ai-knowledge:end -->`)
 * while preserving all user content outside the block.
 */
export function applyManagedBlock(existingContent: string | null, blockBody: string): string {
  const managedSection = `${MANAGED_BEGIN}\n${blockBody.trimEnd()}\n${MANAGED_END}`;

  if (existingContent === null || existingContent.trim().length === 0) {
    return `${managedSection}\n`;
  }

  const beginIdx = existingContent.indexOf(MANAGED_BEGIN);
  const endIdx = existingContent.indexOf(MANAGED_END);

  if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
    const before = existingContent.slice(0, beginIdx);
    const after = existingContent.slice(endIdx + MANAGED_END.length);
    return `${before}${managedSection}${after}`;
  }

  const sep = existingContent.endsWith('\n') ? '\n' : '\n\n';
  return `${existingContent}${sep}${managedSection}\n`;
}

/**
 * Compact line-level diff preview for UI and CLI `--dry-run`.
 */
export function buildLineDiff(relPath: string, before: string | null, after: string): string {
  if (before === after) {
    return `--- ${relPath} (unchanged)`;
  }

  const oldLines = before === null ? [] : before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  const out: string[] = [`--- a/${relPath}`, `+++ b/${relPath}`];

  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    if (oldLine === newLine) {
      continue;
    }
    if (oldLine !== undefined) {
      out.push(`- ${oldLine}`);
    }
    if (newLine !== undefined) {
      out.push(`+ ${newLine}`);
    }
  }
  return out.join('\n');
}

export interface PlannedFileWrite {
  relPath: string;
  absPath: string;
  changed: boolean;
  existed: boolean;
  backupPath: string | null;
  diff: string;
  lineCount: number;
  content: string;
}

export function writePlannedFile(
  plan: PlannedFileWrite,
  options?: { dryRun?: boolean; backup?: boolean },
): PlannedFileWrite {
  if (options?.dryRun || !plan.changed) {
    return plan;
  }

  fs.mkdirSync(path.dirname(plan.absPath), { recursive: true });
  let backupPath: string | null = null;
  if (plan.existed && options?.backup !== false) {
    backupPath = `${plan.absPath}.bak`;
    fs.copyFileSync(plan.absPath, backupPath);
  }
  fs.writeFileSync(plan.absPath, plan.content, 'utf8');

  return {
    ...plan,
    backupPath,
  };
}
