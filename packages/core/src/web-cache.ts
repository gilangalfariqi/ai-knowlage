import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { WebCacheGetInput, WebCachePutInput } from '@ai-knowledge/shared';

export const UNTRUSTED_WEB_BANNER = '[UNTRUSTED WEB CONTENT]';

export interface WebCacheRecord {
  id: number;
  url: string;
  title: string;
  summary: string;
  source: string;
  status: string;
  fetched_at: string;
  expires_at: string;
}

export interface WebCachePutResult {
  cache_id: number;
  inbox_id: string;
  url: string;
  status: 'untrusted';
  banner: string;
  note: string;
}

export function webCachePut(
  db: DatabaseSync,
  input: WebCachePutInput,
  ttlDays = 30,
): WebCachePutResult {
  const safeTtl = Math.max(1, Math.min(365, Math.floor(ttlDays)));
  db.prepare(
    `INSERT INTO web_cache (url, title, summary, source, status, fetched_at, expires_at)
     VALUES (?, ?, ?, ?, 'untrusted', datetime('now'), datetime('now', '+' || ? || ' days'))
     ON CONFLICT(url) DO UPDATE SET
       title = excluded.title,
       summary = excluded.summary,
       source = excluded.source,
       status = 'untrusted',
       fetched_at = datetime('now'),
       expires_at = datetime('now', '+' || ? || ' days')`,
  ).run(input.url, input.title, input.summary, input.source, String(safeTtl), String(safeTtl));

  const row = db.prepare('SELECT id FROM web_cache WHERE url = ?').get(input.url) as {
    id: number;
  };

  // Also queue in Inbox for human review (never auto-promote to canonical vault)
  const inboxId = `ibx_web_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO inbox (id, item_type, project, title, body_md, metadata_json, status)
     VALUES (?, 'web_cache', NULL, ?, ?, ?, 'pending_review')`,
  ).run(
    inboxId,
    input.title,
    `${UNTRUSTED_WEB_BANNER}\n\nSource: ${input.url}\n\n${input.summary}`,
    JSON.stringify({ url: input.url, source: input.source, web_cache_id: row.id }),
  );

  return {
    cache_id: row.id,
    inbox_id: inboxId,
    url: input.url,
    status: 'untrusted',
    banner: UNTRUSTED_WEB_BANNER,
    note: 'Stored in web_cache as untrusted and queued in Inbox for human review.',
  };
}

export function webCacheGet(db: DatabaseSync, input: WebCacheGetInput): WebCacheRecord[] {
  let rows: WebCacheRecord[];

  if (input.url && input.url.trim().length > 0) {
    rows = db
      .prepare(
        `SELECT id, url, title, summary, source, status, fetched_at, expires_at
         FROM web_cache
         WHERE url = ? AND expires_at > datetime('now')
         LIMIT 5`,
      )
      .all(input.url.trim()) as unknown as WebCacheRecord[];
  } else if (input.query && input.query.trim().length > 0) {
    const pattern = `%${input.query.trim()}%`;
    rows = db
      .prepare(
        `SELECT id, url, title, summary, source, status, fetched_at, expires_at
         FROM web_cache
         WHERE expires_at > datetime('now')
           AND (LOWER(title) LIKE LOWER(?) OR LOWER(summary) LIKE LOWER(?) OR LOWER(url) LIKE LOWER(?))
         ORDER BY fetched_at DESC
         LIMIT 10`,
      )
      .all(pattern, pattern, pattern) as unknown as WebCacheRecord[];
  } else {
    rows = db
      .prepare(
        `SELECT id, url, title, summary, source, status, fetched_at, expires_at
         FROM web_cache
         WHERE expires_at > datetime('now')
         ORDER BY fetched_at DESC
         LIMIT 10`,
      )
      .all() as unknown as WebCacheRecord[];
  }

  return rows.map((r) => ({
    ...r,
    summary:
      r.status === 'untrusted' && !r.summary.startsWith(UNTRUSTED_WEB_BANNER)
        ? `${UNTRUSTED_WEB_BANNER}\n${r.summary}`
        : r.summary,
  }));
}

export function listWebCache(db: DatabaseSync): WebCacheRecord[] {
  return db
    .prepare(
      `SELECT id, url, title, summary, source, status, fetched_at, expires_at
       FROM web_cache
       ORDER BY fetched_at DESC`,
    )
    .all() as unknown as WebCacheRecord[];
}

export function approveWebCacheEntry(
  db: DatabaseSync,
  id: number,
): { id: number; status: 'approved' } {
  const res = db.prepare("UPDATE web_cache SET status = 'approved' WHERE id = ?").run(id);
  if (res.changes === 0) {
    throw new Error(`Web cache entry '${String(id)}' not found.`);
  }
  return { id, status: 'approved' };
}

export function deleteWebCacheEntry(db: DatabaseSync, id: number): { id: number; deleted: true } {
  const res = db.prepare('DELETE FROM web_cache WHERE id = ?').run(id);
  if (res.changes === 0) {
    throw new Error(`Web cache entry '${String(id)}' not found.`);
  }
  return { id, deleted: true };
}
