import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/database.js';
import { getDoc, indexVault, parseMarkdownFrontmatter } from '../src/vault.js';

describe('knowledge vault & frontmatter validator', () => {
  it('parses valid frontmatter with inline and block arrays', () => {
    const md = [
      '---',
      'title: API Error Handling',
      'type: convention',
      'tags: [api, errors, backend]',
      'read_when: When adding or modifying API endpoints',
      'status: active',
      'owner: platform',
      'last_reviewed: 2026-12-19',
      'sources:',
      '  - docs/PROJECT_BRIEF.md',
      '---',
      '',
      'TL;DR: Always return structured JSON errors.',
      '',
      '## Error Codes',
      'Use 400 for validation and 403 for forbidden origin.',
    ].join('\n');

    const parsed = parseMarkdownFrontmatter(md);
    expect(parsed.error).toBeNull();
    expect(parsed.frontmatter?.title).toBe('API Error Handling');
    expect(parsed.frontmatter?.type).toBe('convention');
    expect(parsed.frontmatter?.tags).toEqual(['api', 'errors', 'backend']);
    expect(parsed.frontmatter?.sources).toEqual(['docs/PROJECT_BRIEF.md']);
  });

  it('indexes valid docs, reports invalid frontmatter without crashing, and serves getDoc full/section', () => {
    const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-vault-test-'));
    const handle = openDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(vaultDir, 'conventions'), { recursive: true });
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'api.md'),
        [
          '---',
          'title: API Conventions',
          'type: convention',
          'tags: [api, http]',
          'read_when: When editing HTTP handlers',
          'status: active',
          '---',
          '',
          'TL;DR: Keep endpoints small and typed.',
          '',
          '## Errors',
          'Always return JSON with an `error` string.',
          '',
          '## Pagination',
          'Use cursor pagination for large lists.',
        ].join('\n'),
        'utf8',
      );

      // Invalid doc (missing required read_when)
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'broken.md'),
        ['---', 'title: Broken Doc', 'type: note', '---', 'Body'].join('\n'),
        'utf8',
      );

      const report = indexVault(handle.db, vaultDir);
      expect(report.totalScanned).toBe(2);
      expect(report.indexedDocs).toBe(1);
      expect(report.invalidDocs).toHaveLength(1);
      expect(report.invalidDocs[0]?.relPath).toBe('conventions/broken.md');

      // Incremental pass skips unchanged valid doc
      const second = indexVault(handle.db, vaultDir);
      expect(second.unchangedDocs).toBe(1);
      expect(second.indexedDocs).toBe(0);

      // getDoc full & section
      const fullDoc = getDoc(handle.db, vaultDir, 'conventions/api.md');
      expect(fullDoc?.title).toBe('API Conventions');
      expect(fullDoc?.content).toContain('Pagination');

      const sectionDoc = getDoc(handle.db, vaultDir, 'conventions/api.md', 'Errors');
      expect(sectionDoc?.section).toBe('Errors');
      expect(sectionDoc?.content).toContain('Always return JSON');
      expect(sectionDoc?.content).not.toContain('Pagination');

      // Deleting file removes it from index
      fs.unlinkSync(path.join(vaultDir, 'conventions', 'api.md'));
      const afterDelete = indexVault(handle.db, vaultDir);
      expect(afterDelete.deletedDocs).toBe(1);
      expect(getDoc(handle.db, vaultDir, 'conventions/api.md')).toBeNull();
    } finally {
      handle.close();
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });
});
