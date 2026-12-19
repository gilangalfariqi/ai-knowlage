import type { DatabaseSync } from 'node:sqlite';
import { McpServer } from '@modelcontextprotocol/server';
import {
  buildRepoMap,
  escalateContext,
  estimateTokens,
  getBrief,
  getDoc,
  getProjectByName,
  listBriefs,
  logMcpCall,
  proposeEntryToInbox,
  readFileRange,
  routeContext,
  saveBriefToInbox,
  searchCode,
  searchKnowledge,
  webCacheGet,
  webCachePut,
} from '@ai-knowledge/core';
import {
  EscalateContextInputSchema,
  GetBriefInputSchema,
  GetDocInputSchema,
  ListBriefsInputSchema,
  ProposeEntryInputSchema,
  ReadRangeInputSchema,
  RepoMapInputSchema,
  RouteContextInputSchema,
  SaveBriefInputSchema,
  SearchCodeInputSchema,
  SearchKnowledgeInputSchema,
  WebCacheGetInputSchema,
  WebCachePutInputSchema,
} from '@ai-knowledge/shared';

export const MCP_SERVER_INFO = {
  name: 'ai-knowledge',
  version: '0.1.0',
} as const;

export interface DaemonMcpRuntime {
  db: DatabaseSync;
  vaultDir: string;
  clientName?: string;
}

function respondJson(
  runtime: DaemonMcpRuntime,
  tool: string,
  payload: unknown,
  options?: { planId?: string | undefined; isError?: boolean },
) {
  const text = JSON.stringify(payload, null, 2);
  logMcpCall(runtime.db, {
    client: runtime.clientName ?? 'mcp-http',
    tool,
    planId: options?.planId ?? null,
    estTokensOut: estimateTokens(text),
  });
  return {
    ...(options?.isError ? { isError: true } : {}),
    content: [{ type: 'text' as const, text }],
  };
}

/**
 * Registers MCP tools in strict deterministic order (`MCP_TOOL_ORDER`):
 * 1. route_context
 * 2. repo_map
 * 3. search_code
 * 4. search_knowledge
 * 5. get_doc
 * 6. get_brief
 * 7. list_briefs
 * 8. save_brief
 * 9. propose_entry
 */
export function createMcpServer(runtime: DaemonMcpRuntime): McpServer {
  const server = new McpServer(MCP_SERVER_INFO, {
    capabilities: { tools: {} },
  });

  // 1. route_context
  server.registerTool(
    'route_context',
    {
      description:
        'Call this FIRST for any coding task in a registered project, before reading or searching multiple files. Returns a deterministic plan of what to read.',
      inputSchema: RouteContextInputSchema,
    },
    (input) => {
      const proj = getProjectByName(runtime.db, input.project);
      if (!proj) {
        return respondJson(
          runtime,
          'route_context',
          { error: `Project '${input.project}' is not registered.` },
          { isError: true },
        );
      }
      const plan = routeContext(runtime.db, proj, input, runtime.clientName ?? 'antigravity');
      return respondJson(runtime, 'route_context', plan, { planId: plan.plan_id });
    },
  );

  // 2. escalate_context
  server.registerTool(
    'escalate_context',
    {
      description:
        'Escalate an existing context plan one level up (L0->L1->L2->L3->L4) when planned context is insufficient. Never jumps to L4 without needs_confirmation.',
      inputSchema: EscalateContextInputSchema,
    },
    (input) => {
      const logRow = runtime.db
        .prepare(
          `SELECT project FROM router_log
           WHERE plan_json LIKE ?
           ORDER BY id DESC
           LIMIT 1`,
        )
        .get(`%"plan_id":"${input.plan_id}"%`) as { project: string } | undefined;

      if (!logRow) {
        return respondJson(
          runtime,
          'escalate_context',
          { error: `Plan '${input.plan_id}' not found.` },
          { planId: input.plan_id, isError: true },
        );
      }

      const proj = getProjectByName(runtime.db, logRow.project);
      if (!proj) {
        return respondJson(
          runtime,
          'escalate_context',
          { error: `Project '${logRow.project}' is no longer registered.` },
          { planId: input.plan_id, isError: true },
        );
      }

      const nextPlan = escalateContext(
        runtime.db,
        proj,
        input.plan_id,
        input.reason,
        runtime.clientName ?? 'antigravity',
      );
      return respondJson(runtime, 'escalate_context', nextPlan, { planId: nextPlan.plan_id });
    },
  );

  // 3. read_range
  server.registerTool(
    'read_range',
    {
      description:
        'Read a specific symbol or line range from a file inside a registered project, truncated to max_file_tokens and protected against path traversal/secrets.',
      inputSchema: ReadRangeInputSchema,
    },
    (input) => {
      const proj = getProjectByName(runtime.db, input.project);
      if (!proj) {
        return respondJson(
          runtime,
          'read_range',
          { error: `Project '${input.project}' is not registered.` },
          { planId: input.plan_id, isError: true },
        );
      }
      try {
        const result = readFileRange(runtime.db, proj, input, runtime.clientName ?? 'antigravity');
        return respondJson(runtime, 'read_range', result, { planId: input.plan_id });
      } catch (err) {
        return respondJson(
          runtime,
          'read_range',
          { error: err instanceof Error ? err.message : String(err) },
          { planId: input.plan_id, isError: true },
        );
      }
    },
  );

  // 2. repo_map
  server.registerTool(
    'repo_map',
    {
      description:
        'Return a compact, centrality-ranked file and symbol map of a registered project truncated to max_tokens.',
      inputSchema: RepoMapInputSchema,
    },
    (input) => {
      const proj = getProjectByName(runtime.db, input.project);
      if (!proj) {
        return respondJson(
          runtime,
          'repo_map',
          { error: `Project '${input.project}' is not registered.` },
          { planId: input.plan_id, isError: true },
        );
      }
      const options = {
        ...(input.max_tokens !== undefined ? { maxTokens: input.max_tokens } : {}),
        ...(input.scope !== undefined ? { scope: input.scope } : {}),
      };
      const result = buildRepoMap(runtime.db, proj.id, options);
      return respondJson(runtime, 'repo_map', result, { planId: input.plan_id });
    },
  );

  // 3. search_code
  server.registerTool(
    'search_code',
    {
      description:
        'Run hybrid search (BM25 + exact symbol match via RRF) over indexed code chunks in a registered project.',
      inputSchema: SearchCodeInputSchema,
    },
    (input) => {
      const proj = getProjectByName(runtime.db, input.project);
      if (!proj) {
        return respondJson(
          runtime,
          'search_code',
          { error: `Project '${input.project}' is not registered.` },
          { planId: input.plan_id, isError: true },
        );
      }
      const hits = searchCode(runtime.db, proj.id, input.query, input.limit ?? 10);
      return respondJson(
        runtime,
        'search_code',
        { project: proj.name, query: input.query, hits },
        { planId: input.plan_id },
      );
    },
  );

  // 4. search_knowledge
  server.registerTool(
    'search_knowledge',
    {
      description:
        'Search the Markdown knowledge vault (conventions, ADRs, concepts, playbooks, project notes) using BM25 and optional filters.',
      inputSchema: SearchKnowledgeInputSchema,
    },
    (input) => {
      const hits = searchKnowledge(runtime.db, input.query, input.filters, input.limit ?? 10);
      return respondJson(runtime, 'search_knowledge', { query: input.query, hits });
    },
  );

  // 5. get_doc
  server.registerTool(
    'get_doc',
    {
      description:
        'Read a canonical knowledge document (or a specific heading section) from the vault by numeric id or relative path.',
      inputSchema: GetDocInputSchema,
    },
    (input) => {
      const doc = getDoc(runtime.db, runtime.vaultDir, input.id_or_path, input.section);
      if (!doc) {
        return respondJson(
          runtime,
          'get_doc',
          {
            error: `Document '${input.id_or_path}' (section=${input.section ?? 'full'}) not found.`,
          },
          { isError: true },
        );
      }
      return respondJson(runtime, 'get_doc', doc);
    },
  );

  // 6. get_brief
  server.registerTool(
    'get_brief',
    {
      description: 'Fetch an approved project brief by its ID.',
      inputSchema: GetBriefInputSchema,
    },
    (input) => {
      const brief = getBrief(runtime.db, input.id);
      if (!brief) {
        return respondJson(
          runtime,
          'get_brief',
          { error: `Brief '${input.id}' not found.` },
          { isError: true },
        );
      }
      return respondJson(runtime, 'get_brief', brief);
    },
  );

  // 7. list_briefs
  server.registerTool(
    'list_briefs',
    {
      description: 'List approved briefs associated with a registered project.',
      inputSchema: ListBriefsInputSchema,
    },
    (input) => {
      const briefs = listBriefs(runtime.db, input.project);
      return respondJson(runtime, 'list_briefs', { project: input.project, briefs });
    },
  );

  // 8. save_brief
  server.registerTool(
    'save_brief',
    {
      description:
        'Save a planning brief or specification for a project into the AI Knowledge Inbox for human review.',
      inputSchema: SaveBriefInputSchema,
    },
    (input) => {
      const result = saveBriefToInbox(runtime.db, input);
      return respondJson(runtime, 'save_brief', result);
    },
  );

  // 11. propose_entry
  server.registerTool(
    'propose_entry',
    {
      description:
        'Propose a new knowledge entry (convention, ADR, concept, playbook, note) into the Inbox for human review. Never writes directly to canonical docs.',
      inputSchema: ProposeEntryInputSchema,
    },
    (input) => {
      const result = proposeEntryToInbox(runtime.db, input);
      return respondJson(runtime, 'propose_entry', result);
    },
  );

  // 12. web_cache_get
  server.registerTool(
    'web_cache_get',
    {
      description:
        'Look up cached web summaries by URL or query before searching the web. Untrusted entries are explicitly tagged [UNTRUSTED WEB CONTENT].',
      inputSchema: WebCacheGetInputSchema,
    },
    (input) => {
      const entries = webCacheGet(runtime.db, input);
      return respondJson(runtime, 'web_cache_get', { entries });
    },
  );

  // 13. web_cache_put
  server.registerTool(
    'web_cache_put',
    {
      description:
        'Store a web research summary in local web_cache (tagged UNTRUSTED) and queue it in Inbox for human review.',
      inputSchema: WebCachePutInputSchema,
    },
    (input) => {
      const result = webCachePut(runtime.db, input);
      return respondJson(runtime, 'web_cache_put', result);
    },
  );

  return server;
}
