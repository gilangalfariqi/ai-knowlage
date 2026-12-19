import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { ProposeEntryOutputSchema, SaveBriefOutputSchema } from '@ai-knowledge/shared';
import type {
  ProposeEntryInput,
  ProposeEntryOutput,
  SaveBriefInput,
  SaveBriefOutput,
} from '@ai-knowledge/shared';
import { indexVault } from './vault.js';

export interface BriefRecord {
  id: string;
  project: string;
  title: string;
  body_md: string;
  acceptance: string[];
  status: string;
  created_at: string;
}

export interface InboxRecord {
  id: string;
  item_type: string;
  project: string | null;
  title: string;
  body_md: string;
  metadata_json: string;
  status: string;
  created_at: string;
}

export function saveBriefToInbox(db: DatabaseSync, input: SaveBriefInput): SaveBriefOutput {
  const id = `ibx_brief_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO inbox (id, item_type, project, title, body_md, metadata_json, status)
     VALUES (?, 'brief', ?, ?, ?, ?, 'pending_review')`,
  ).run(
    id,
    input.project,
    input.title,
    input.body_md,
    JSON.stringify({ acceptance: input.acceptance }),
  );

  return SaveBriefOutputSchema.parse({
    inbox_id: id,
    project: input.project,
    title: input.title,
    status: 'pending_review',
    acceptance_count: input.acceptance.length,
    stored: true,
    note: 'Saved to AI Knowledge Inbox for human review. No canonical document was modified.',
  });
}

export function proposeEntryToInbox(
  db: DatabaseSync,
  input: ProposeEntryInput,
): ProposeEntryOutput {
  const id = `ibx_entry_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO inbox (id, item_type, project, title, body_md, metadata_json, status)
     VALUES (?, 'entry', ?, ?, ?, ?, 'pending_review')`,
  ).run(
    id,
    input.project ?? null,
    input.title,
    input.body_md,
    JSON.stringify({
      type: input.type,
      tags: input.tags,
      sources: input.sources,
    }),
  );

  return ProposeEntryOutputSchema.parse({
    inbox_id: id,
    type: input.type,
    title: input.title,
    status: 'pending_review',
    stored: true,
    note: 'Proposal saved to AI Knowledge Inbox for human review. No canonical document was modified.',
  });
}

export function listBriefs(db: DatabaseSync, project: string): BriefRecord[] {
  const rows = db
    .prepare(
      `SELECT id, project, title, body_md, acceptance_json, status, created_at
       FROM briefs
       WHERE project = ?
       ORDER BY created_at DESC`,
    )
    .all(project) as Array<{
    id: string;
    project: string;
    title: string;
    body_md: string;
    acceptance_json: string;
    status: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    project: r.project,
    title: r.title,
    body_md: r.body_md,
    acceptance: JSON.parse(r.acceptance_json) as string[],
    status: r.status,
    created_at: r.created_at,
  }));
}

export function getBrief(db: DatabaseSync, id: string): BriefRecord | null {
  const row = db
    .prepare(
      `SELECT id, project, title, body_md, acceptance_json, status, created_at
       FROM briefs
       WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        project: string;
        title: string;
        body_md: string;
        acceptance_json: string;
        status: string;
        created_at: string;
      }
    | undefined;

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    project: row.project,
    title: row.title,
    body_md: row.body_md,
    acceptance: JSON.parse(row.acceptance_json) as string[],
    status: row.status,
    created_at: row.created_at,
  };
}

export function logMcpCall(
  db: DatabaseSync,
  entry: {
    client: string;
    tool: string;
    planId?: string | null;
    estTokensOut: number;
  },
): void {
  db.prepare(
    `INSERT INTO mcp_calls (client, tool, plan_id, est_tokens_out)
     VALUES (?, ?, ?, ?)`,
  ).run(entry.client, entry.tool, entry.planId ?? null, entry.estTokensOut);
}

export function listInboxItems(db: DatabaseSync, status?: string): InboxRecord[] {
  if (status) {
    return db
      .prepare(
        `SELECT id, item_type, project, title, body_md, metadata_json, status, created_at
         FROM inbox
         WHERE status = ?
         ORDER BY created_at DESC`,
      )
      .all(status) as unknown as InboxRecord[];
  }
  return db
    .prepare(
      `SELECT id, item_type, project, title, body_md, metadata_json, status, created_at
       FROM inbox
       ORDER BY created_at DESC`,
    )
    .all() as unknown as InboxRecord[];
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug.length > 0 ? slug : 'entry';
}

function folderForDocType(docType: string, project: string | null): string {
  switch (docType) {
    case 'concept':
      return 'concepts';
    case 'convention':
      return 'conventions';
    case 'adr':
      return 'architecture/adr';
    case 'playbook':
      return 'playbooks';
    case 'prompt':
      return 'prompts';
    case 'dep':
      return 'deps';
    default:
      return project ? `projects/${project}` : 'concepts';
  }
}

export interface ApproveInboxResult {
  inboxId: string;
  status: 'approved';
  createdBriefId?: string;
  createdDocPath?: string;
}

export function approveInboxItem(
  db: DatabaseSync,
  vaultDir: string,
  id: string,
  edits?: { title?: string; body_md?: string },
): ApproveInboxResult {
  const item = db
    .prepare(
      `SELECT id, item_type, project, title, body_md, metadata_json, status, created_at
       FROM inbox
       WHERE id = ?`,
    )
    .get(id) as InboxRecord | undefined;

  if (!item) {
    throw new Error(`Inbox item '${id}' not found.`);
  }
  if (item.status !== 'pending_review') {
    throw new Error(`Inbox item '${id}' is already '${item.status}'.`);
  }

  const finalTitle = edits?.title?.trim() || item.title;
  const finalBody = edits?.body_md?.trim() || item.body_md;
  const meta = JSON.parse(item.metadata_json) as {
    acceptance?: string[];
    type?: string;
    tags?: string[];
    sources?: string[];
  };

  if (item.item_type === 'brief') {
    const briefId = `br_${crypto.randomBytes(6).toString('hex')}`;
    const project = item.project ?? 'default';
    const acceptance = Array.isArray(meta.acceptance) ? meta.acceptance : [];

    db.prepare(
      `INSERT INTO briefs (id, project, title, body_md, acceptance_json, status)
       VALUES (?, ?, ?, ?, ?, 'active')`,
    ).run(briefId, project, finalTitle, finalBody, JSON.stringify(acceptance));

    const relPath = `projects/${project}/brief-${slugifyTitle(finalTitle)}-${briefId.slice(-4)}.md`;
    const absPath = path.join(vaultDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const md = [
      '---',
      `title: "${finalTitle.replaceAll('"', '\\"')}"`,
      'type: note',
      `tags: [brief, ${project}]`,
      `read_when: "When working on ${finalTitle.replaceAll('"', '\\"')}"`,
      'status: active',
      `last_reviewed: ${today}`,
      '---',
      '',
      finalBody,
      ...(acceptance.length > 0
        ? ['', '## Acceptance Criteria', ...acceptance.map((a) => `- ${a}`)]
        : []),
      '',
    ].join('\n');
    fs.writeFileSync(absPath, md, 'utf8');

    db.prepare(
      "UPDATE inbox SET status = 'approved', title = ?, body_md = ?, reviewed_at = datetime('now') WHERE id = ?",
    ).run(finalTitle, finalBody, id);
    indexVault(db, vaultDir);

    return { inboxId: id, status: 'approved', createdBriefId: briefId, createdDocPath: relPath };
  }

  const docType = meta.type ?? 'note';
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  const sources = Array.isArray(meta.sources) ? meta.sources : [];
  const folder = folderForDocType(docType, item.project);
  const relPath = `${folder}/${slugifyTitle(finalTitle)}.md`;
  const absPath = path.join(vaultDir, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  const today = new Date().toISOString().slice(0, 10);
  const md = [
    '---',
    `title: "${finalTitle.replaceAll('"', '\\"')}"`,
    `type: ${docType}`,
    `tags: [${tags.join(', ')}]`,
    `read_when: "When working on ${finalTitle.replaceAll('"', '\\"')}"`,
    'status: active',
    `last_reviewed: ${today}`,
    `sources: [${sources.join(', ')}]`,
    '---',
    '',
    finalBody,
    '',
  ].join('\n');
  fs.writeFileSync(absPath, md, 'utf8');

  db.prepare(
    "UPDATE inbox SET status = 'approved', title = ?, body_md = ?, reviewed_at = datetime('now') WHERE id = ?",
  ).run(finalTitle, finalBody, id);
  indexVault(db, vaultDir);

  return { inboxId: id, status: 'approved', createdDocPath: relPath };
}

export function rejectInboxItem(
  db: DatabaseSync,
  id: string,
): { inboxId: string; status: 'rejected' } {
  const res = db
    .prepare(
      "UPDATE inbox SET status = 'rejected', reviewed_at = datetime('now') WHERE id = ? AND status = 'pending_review'",
    )
    .run(id);
  if (res.changes === 0) {
    throw new Error(`Pending inbox item '${id}' not found.`);
  }
  return { inboxId: id, status: 'rejected' };
}
