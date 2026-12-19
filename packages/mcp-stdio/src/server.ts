import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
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

export const STDIO_SERVER_INFO = {
  name: 'ai-knowledge-stdio',
  version: '0.1.0',
} as const;

export const DEFAULT_DAEMON_URL = 'http://127.0.0.1:4317';

export interface StdioShimOptions {
  daemonUrl?: string;
}

async function forwardToolCall(daemonUrl: string, name: string, args: Record<string, unknown>) {
  const endpoint = new URL('/mcp', daemonUrl);
  const client = new Client({
    name: 'ai-knowledge-stdio-shim',
    version: '0.1.0',
  });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: {
      headers: {
        'x-aik-client': 'claude-desktop',
      },
    },
  });

  try {
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: args });
    return {
      ...(result.isError ? { isError: true } : {}),
      content: Array.isArray(result.content)
        ? (result.content as Array<{ type: 'text'; text: string }>)
        : [{ type: 'text' as const, text: JSON.stringify(result) }],
    };
  } catch (err) {
    // Fail-open per brief Section 3.3: never crash the stdio bridge when daemon is offline.
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: 'AI Knowledge daemon is unreachable (fail-open).',
              daemonUrl: endpoint.toString(),
              hint: "Start the local daemon with 'aik serve' and retry.",
              detail: message,
            },
            null,
            2,
          ),
        },
      ],
    };
  } finally {
    try {
      await client.close();
    } catch {
      // Ignore close errors if connection never established
    }
  }
}

/**
 * Stdio → Daemon HTTP shim exposing the exact deterministic `MCP_TOOL_ORDER`.
 */
export function createStdioMcpServer(options?: StdioShimOptions): McpServer {
  const daemonUrl = options?.daemonUrl ?? process.env['AIK_DAEMON_URL'] ?? DEFAULT_DAEMON_URL;
  const server = new McpServer(STDIO_SERVER_INFO, {
    capabilities: { tools: {} },
  });

  server.registerTool(
    'route_context',
    {
      description:
        'Call this FIRST for any coding task in a registered project, before reading or searching multiple files. Returns a deterministic plan of what to read.',
      inputSchema: RouteContextInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'route_context', input),
  );

  server.registerTool(
    'escalate_context',
    {
      description:
        'Escalate an existing context plan one level up (L0->L1->L2->L3->L4) when planned context is insufficient.',
      inputSchema: EscalateContextInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'escalate_context', input),
  );

  server.registerTool(
    'read_range',
    {
      description:
        'Read a specific symbol or line range from a file inside a registered project, truncated to max_file_tokens.',
      inputSchema: ReadRangeInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'read_range', input),
  );

  server.registerTool(
    'repo_map',
    {
      description:
        'Return a compact, centrality-ranked file and symbol map of a registered project truncated to max_tokens.',
      inputSchema: RepoMapInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'repo_map', input),
  );

  server.registerTool(
    'search_code',
    {
      description:
        'Run hybrid search (BM25 + exact symbol match via RRF) over indexed code chunks in a registered project.',
      inputSchema: SearchCodeInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'search_code', input),
  );

  server.registerTool(
    'search_knowledge',
    {
      description:
        'Search the Markdown knowledge vault (conventions, ADRs, concepts, playbooks, project notes) using BM25 and optional filters.',
      inputSchema: SearchKnowledgeInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'search_knowledge', input),
  );

  server.registerTool(
    'get_doc',
    {
      description:
        'Read a canonical knowledge document (or a specific heading section) from the vault by numeric id or relative path.',
      inputSchema: GetDocInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'get_doc', input),
  );

  server.registerTool(
    'get_brief',
    {
      description: 'Fetch an approved project brief by its ID.',
      inputSchema: GetBriefInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'get_brief', input),
  );

  server.registerTool(
    'list_briefs',
    {
      description: 'List approved briefs associated with a registered project.',
      inputSchema: ListBriefsInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'list_briefs', input),
  );

  server.registerTool(
    'save_brief',
    {
      description:
        'Save a planning brief or specification for a project into the AI Knowledge Inbox for human review.',
      inputSchema: SaveBriefInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'save_brief', input),
  );

  server.registerTool(
    'propose_entry',
    {
      description:
        'Propose a new knowledge entry (convention, ADR, concept, playbook, note) into the Inbox for human review. Never writes directly to canonical docs.',
      inputSchema: ProposeEntryInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'propose_entry', input),
  );

  server.registerTool(
    'web_cache_get',
    {
      description:
        'Look up cached web summaries by URL or query before searching the web. Untrusted entries are tagged [UNTRUSTED WEB CONTENT].',
      inputSchema: WebCacheGetInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'web_cache_get', input),
  );

  server.registerTool(
    'web_cache_put',
    {
      description:
        'Store a web research summary in local web_cache (tagged UNTRUSTED) and queue it in Inbox for human review.',
      inputSchema: WebCachePutInputSchema,
    },
    (input) => forwardToolCall(daemonUrl, 'web_cache_put', input),
  );

  return server;
}
