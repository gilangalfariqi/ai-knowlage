import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { indexProject, openDatabase, registerProject } from '@ai-knowledge/core';
import {
  MANAGED_BEGIN,
  MANAGED_END,
  applyManagedBlock,
  generateProjectAdapters,
} from '../src/index.js';

describe('@ai-knowledge/generators', () => {
  it('preserves user content outside managed block markers', () => {
    const existing = '# My Project\n\nCustom team note.\n';
    const first = applyManagedBlock(existing, 'Managed line 1');
    expect(first).toContain('Custom team note.');
    expect(first).toContain(MANAGED_BEGIN);
    expect(first).toContain('Managed line 1');
    expect(first).toContain(MANAGED_END);

    const updated = applyManagedBlock(first, 'Managed line 2');
    expect(updated).toContain('Custom team note.');
    expect(updated).toContain('Managed line 2');
    expect(updated).not.toContain('Managed line 1');
  });

  it('supports --dry-run, creates .bak backup, keeps AGENTS.md <= 150 lines, and generates valid skills', async () => {
    const tempProject = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-gen-test-'));
    const handle = openDatabase(':memory:');
    try {
      fs.writeFileSync(
        path.join(tempProject, 'package.json'),
        JSON.stringify({ name: 'demo', scripts: { test: 'vitest run', lint: 'eslint .' } }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tempProject, 'AGENTS.md'),
        '# Custom Header\nDo not delete this line.\n',
        'utf8',
      );
      fs.mkdirSync(path.join(tempProject, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tempProject, 'src', 'index.ts'),
        'export function greet(name: string) { return `hi ${name}`; }\n',
        'utf8',
      );

      const proj = registerProject(handle.db, 'demo', tempProject);
      await indexProject(handle.db, proj);

      // Dry-run must not write files
      const dry = generateProjectAdapters(handle.db, proj, { dryRun: true });
      expect(dry.files).toHaveLength(4);
      expect(dry.files.every((f) => f.changed)).toBe(true);
      expect(fs.existsSync(path.join(tempProject, '.agents', 'skills', 'ctx', 'SKILL.md'))).toBe(
        false,
      );

      // Real write creates backup for existing AGENTS.md and writes all 4 files
      const applied = generateProjectAdapters(handle.db, proj, { dryRun: false });
      expect(applied.warnings).toEqual([]);
      expect(fs.existsSync(path.join(tempProject, 'AGENTS.md.bak'))).toBe(true);

      const agentsContent = fs.readFileSync(path.join(tempProject, 'AGENTS.md'), 'utf8');
      expect(agentsContent).toContain('Do not delete this line.');
      expect(agentsContent).toContain('route_context');
      expect(agentsContent.split(/\r?\n/).length).toBeLessThanOrEqual(150);

      const ctxSkill = fs.readFileSync(
        path.join(tempProject, '.agents', 'skills', 'ctx', 'SKILL.md'),
        'utf8',
      );
      expect(ctxSkill).toContain('name: ctx');

      const wrapSkill = fs.readFileSync(
        path.join(tempProject, '.agents', 'skills', 'wrap', 'SKILL.md'),
        'utf8',
      );
      expect(wrapSkill).toContain('name: wrap');
      expect(wrapSkill).toContain('propose_entry');

      // Second run is idempotent (0 changes)
      const second = generateProjectAdapters(handle.db, proj, { dryRun: false });
      expect(second.files.every((f) => !f.changed)).toBe(true);
    } finally {
      handle.close();
      fs.rmSync(tempProject, { recursive: true, force: true });
    }
  });
});
