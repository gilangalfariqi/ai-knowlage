import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDatabase, registerProject } from '../src/db/database.js';
import { getBrief, listBriefs, proposeEntryToInbox, saveBriefToInbox } from '../src/inbox.js';
import { indexProject } from '../src/indexer.js';
import {
  reciprocalRankFusion,
  sanitizeFtsQuery,
  searchCode,
  searchKnowledge,
} from '../src/search.js';
import { indexVault } from '../src/vault.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

describe('hybrid search (FTS5 + symbol RRF) & inbox persistence', () => {
  it('sanitizes punctuation-heavy code queries safely for FTS5', () => {
    expect(sanitizeFtsQuery('OrderService::createOrderTotal(items)')).toBe(
      '"OrderService" OR "createOrderTotal" OR "items"',
    );
    expect(sanitizeFtsQuery('   ---   ')).toBeNull();
  });

  it('merges rankings deterministically with RRF (k=60)', () => {
    const fused = reciprocalRankFusion(
      [
        [10, 20, 30],
        [20, 10],
      ],
      60,
    );
    expect(fused[0]?.id).toBe(10);
    expect(fused[1]?.id).toBe(20);
    expect(fused[2]?.id).toBe(30);
    expect(fused[0]?.score).toBe(fused[1]?.score);
  });

  it('finds code symbols and chunks in sample-repo via hybrid search', async () => {
    const handle = openDatabase(':memory:');
    try {
      const project = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
      await indexProject(handle.db, project);

      const hits = searchCode(handle.db, project.id, 'calculateCheckout', 5);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0]?.symbol).toBe('calculateCheckout');
      expect(hits[0]?.path).toBe('src/features/checkout/checkout.ts');

      const phpHits = searchCode(handle.db, project.id, 'OrderService::createOrderTotal', 5);
      expect(phpHits.some((h) => h.path === 'php/src/OrderService.php')).toBe(true);
    } finally {
      handle.close();
    }
  });

  it('searches knowledge vault with type and tag filters and persists inbox/briefs', () => {
    const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-search-vault-'));
    const handle = openDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(vaultDir, 'conventions'), { recursive: true });
      fs.mkdirSync(path.join(vaultDir, 'architecture', 'adr'), { recursive: true });

      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'currency.md'),
        [
          '---',
          'title: Currency Rounding',
          'type: convention',
          'tags: [checkout, currency]',
          'read_when: When calculating totals or discounts',
          'status: active',
          '---',
          '## IDR Rounding',
          'Always round IDR amounts to nearest integer using Math.round.',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(vaultDir, 'architecture', 'adr', '001-sqlite.md'),
        [
          '---',
          'title: ADR 001 Local SQLite',
          'type: adr',
          'tags: [storage, sqlite]',
          'read_when: When changing persistence',
          'status: active',
          '---',
          '## Decision',
          'Use local SQLite with FTS5 as rebuildable cache.',
        ].join('\n'),
        'utf8',
      );

      indexVault(handle.db, vaultDir);

      const convHits = searchKnowledge(handle.db, 'IDR rounding', { type: 'convention' }, 5);
      expect(convHits).toHaveLength(1);
      expect(convHits[0]?.path).toBe('conventions/currency.md');

      const tagHits = searchKnowledge(handle.db, 'SQLite', { tags: ['storage'] }, 5);
      expect(tagHits).toHaveLength(1);
      expect(tagHits[0]?.type).toBe('adr');

      // Inbox persistence
      const saved = saveBriefToInbox(handle.db, {
        project: 'sample-repo',
        title: 'Add coupon support',
        body_md: 'Support percentage coupons.',
        acceptance: ['Validates expiry'],
      });
      expect(saved.stored).toBe(true);
      expect(saved.status).toBe('pending_review');

      const proposal = proposeEntryToInbox(handle.db, {
        type: 'convention',
        title: 'Tax rounding rule',
        body_md: 'Round tax to nearest rupiah.',
        tags: ['tax'],
        sources: ['php/src/PriceCalculator.php'],
      });
      expect(proposal.stored).toBe(true);

      // Approved briefs query
      handle.db
        .prepare(
          "INSERT INTO briefs (id, project, title, body_md, acceptance_json, status) VALUES ('br_1', 'sample-repo', 'Checkout v2', 'Refactor checkout', '[\"Zero regressions\"]', 'active')",
        )
        .run();
      expect(listBriefs(handle.db, 'sample-repo')).toHaveLength(1);
      expect(getBrief(handle.db, 'br_1')?.title).toBe('Checkout v2');
    } finally {
      handle.close();
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });
});
