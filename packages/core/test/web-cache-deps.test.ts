import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/database.js';
import { auditProjectDependencyDocs, parseLockfileDependencies } from '../src/deps.js';
import { listInboxItems } from '../src/inbox.js';
import { indexVault } from '../src/vault.js';
import {
  UNTRUSTED_WEB_BANNER,
  approveWebCacheEntry,
  deleteWebCacheEntry,
  webCacheGet,
  webCachePut,
} from '../src/web-cache.js';

describe('web_cache & lockfile dependency docs tracking', () => {
  it('stores untrusted web_cache entries, tags output, queues Inbox, and supports approve/delete', () => {
    const handle = openDatabase(':memory:');
    try {
      const putRes = webCachePut(handle.db, {
        url: 'https://hono.dev/docs/middleware',
        title: 'Hono Middleware Guide',
        summary: 'Use app.use() to register middleware.',
        source: 'agent-web-search',
      });
      expect(putRes.status).toBe('untrusted');
      expect(putRes.banner).toBe(UNTRUSTED_WEB_BANNER);

      // Queued in inbox for human review
      const inbox = listInboxItems(handle.db, 'pending_review');
      expect(inbox.some((i) => i.id === putRes.inbox_id && i.item_type === 'web_cache')).toBe(true);

      // webCacheGet tags untrusted summary with [UNTRUSTED WEB CONTENT]
      const hits = webCacheGet(handle.db, { query: 'Hono Middleware' });
      expect(hits).toHaveLength(1);
      expect(hits[0]?.summary).toContain(UNTRUSTED_WEB_BANNER);

      // Approving removes untrusted banner on subsequent reads
      approveWebCacheEntry(handle.db, putRes.cache_id);
      const afterApprove = webCacheGet(handle.db, { url: 'https://hono.dev/docs/middleware' });
      expect(afterApprove[0]?.status).toBe('approved');
      expect(afterApprove[0]?.summary).not.toContain(UNTRUSTED_WEB_BANNER);

      // Delete removes entry
      deleteWebCacheEntry(handle.db, putRes.cache_id);
      expect(webCacheGet(handle.db, { query: 'Hono' })).toHaveLength(0);
    } finally {
      handle.close();
    }
  });

  it('parses pnpm-lock, package-lock, composer.lock, pubspec.lock and flags stale dep docs', () => {
    const tempProject = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-deps-proj-'));
    const tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-deps-vault-'));
    const handle = openDatabase(':memory:');
    try {
      fs.writeFileSync(
        path.join(tempProject, 'pnpm-lock.yaml'),
        [
          "lockfileVersion: '9.0'",
          'importers:',
          '  .:',
          '    dependencies:',
          '      zod:',
          '        specifier: ^4.4.0',
          '        version: 4.4.3',
          '      hono:',
          '        specifier: ^4.7.0',
          '        version: 4.7.10',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tempProject, 'composer.lock'),
        JSON.stringify({
          packages: [{ name: 'laravel/framework', version: 'v12.1.0' }],
        }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tempProject, 'pubspec.lock'),
        ['packages:', '  riverpod:', '    version: "2.6.1"'].join('\n'),
        'utf8',
      );

      const pinned = parseLockfileDependencies(tempProject);
      expect(pinned.find((d) => d.name === 'zod')?.version).toBe('4.4.3');
      expect(pinned.find((d) => d.name === 'laravel/framework')?.version).toBe('12.1.0');
      expect(pinned.find((d) => d.name === 'riverpod')?.version).toBe('2.6.1');

      // Vault has up-to-date doc for zod@4.4.3, stale doc for hono@4.5.0, missing laravel & riverpod
      fs.mkdirSync(path.join(tempVault, 'deps'), { recursive: true });
      fs.writeFileSync(
        path.join(tempVault, 'deps', 'zod@4.4.3.md'),
        ['---', 'title: Zod 4.4.3', 'type: dep', 'read_when: Using zod', '---', 'Body'].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tempVault, 'deps', 'hono@4.5.0.md'),
        ['---', 'title: Hono 4.5.0', 'type: dep', 'read_when: Using hono', '---', 'Body'].join(
          '\n',
        ),
        'utf8',
      );
      indexVault(handle.db, tempVault);

      const audit = auditProjectDependencyDocs(handle.db, tempProject);
      expect(audit.totalPinned).toBe(4);
      expect(audit.upToDateCount).toBe(1);
      expect(audit.staleCount).toBe(1);
      expect(audit.missingCount).toBe(2);
      expect(audit.items.find((i) => i.name === 'hono')?.status).toBe('stale');
    } finally {
      handle.close();
      fs.rmSync(tempProject, { recursive: true, force: true });
      fs.rmSync(tempVault, { recursive: true, force: true });
    }
  });
});
