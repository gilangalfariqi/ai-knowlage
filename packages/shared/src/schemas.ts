import { z } from 'zod';

/**
 * Legacy Phase 0 tool order constant (retained for backward compatibility).
 */
export const PHASE0_TOOL_ORDER = ['route_context', 'save_brief'] as const;

/**
 * Deterministic tool ordering for MCP `tools/list` (per brief Section 4 & 9).
 * Changing order breaks prompt caching in MCP clients.
 */
export const MCP_TOOL_ORDER = [
  'route_context',
  'escalate_context',
  'read_range',
  'repo_map',
  'search_code',
  'search_knowledge',
  'get_doc',
  'get_brief',
  'list_briefs',
  'save_brief',
  'propose_entry',
  'web_cache_get',
  'web_cache_put',
] as const;

export type McpToolName = (typeof MCP_TOOL_ORDER)[number];

export const ContextLevelSchema = z.enum(['L0', 'L1', 'L2', 'L3', 'L4']);
export type ContextLevel = z.infer<typeof ContextLevelSchema>;

export const TaskTypeSchema = z.enum([
  'bug',
  'feature',
  'refactor',
  'question',
  'review',
  'deploy',
  'docs',
  'migration',
  'audit',
  'onboarding',
]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const ScopeSchema = z.enum(['single_file', 'single_module', 'cross_module', 'repo_wide']);
export type Scope = z.infer<typeof ScopeSchema>;

export const DocTypeSchema = z.enum([
  'concept',
  'convention',
  'adr',
  'playbook',
  'prompt',
  'dep',
  'note',
]);
export type DocType = z.infer<typeof DocTypeSchema>;

export const DocStatusSchema = z.enum([
  'draft',
  'proposed',
  'verified',
  'approved',
  'active',
  'deprecated',
]);
export type DocStatus = z.infer<typeof DocStatusSchema>;

export const DocFrontmatterSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1, 'title is required'),
  type: DocTypeSchema,
  tags: z.array(z.string()).default([]),
  applies_to: z.array(z.string()).default([]),
  read_when: z.string().min(1, 'read_when is required'),
  status: DocStatusSchema.default('active'),
  owner: z.string().default(''),
  verified_by: z.string().optional(),
  supersedes: z.string().nullable().optional(),
  last_reviewed: z.string().nullable().optional(),
  sources: z.array(z.string()).default([]),
});
export type DocFrontmatter = z.infer<typeof DocFrontmatterSchema>;

export const RouteContextHintsSchema = z.object({
  files: z.array(z.string()).optional(),
  stack_trace: z.string().optional(),
});

export const RouteContextInputSchema = z.object({
  task: z.string().min(1, 'task must not be empty'),
  project: z.string().min(1, 'project must not be empty'),
  hints: RouteContextHintsSchema.optional(),
});
export type RouteContextInput = z.infer<typeof RouteContextInputSchema>;

export const ReadEntrySchema = z.object({
  path: z.string(),
  ranges: z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])),
  why: z.string(),
});

export const KnowledgeEntrySchema = z.object({
  doc: z.string(),
  section: z.string().optional(),
  why: z.string(),
});

export const WebDecisionSchema = z.object({
  needed: z.boolean(),
  reason: z.string().nullable(),
  cache_hits: z.array(z.string()),
});

export const ContextPlanSchema = z.object({
  plan_id: z.string(),
  level: ContextLevelSchema,
  reason: z.string(),
  signals: z.object({
    task_type: TaskTypeSchema,
    scope: ScopeSchema,
    explicit_paths: z.array(z.string()),
    symbols: z.array(z.string()),
  }),
  read: z.array(ReadEntrySchema),
  knowledge: z.array(KnowledgeEntrySchema),
  skip: z.array(z.string()),
  web: WebDecisionSchema,
  budget_tokens: z.number().int().nonnegative(),
  estimated_tokens: z.number().int().nonnegative(),
  needs_confirmation: z.boolean(),
  escalate_if: z.array(z.string()),
});
export type ContextPlan = z.infer<typeof ContextPlanSchema>;

export const EscalateContextInputSchema = z.object({
  plan_id: z.string().min(1, 'plan_id must not be empty'),
  reason: z.string().min(1, 'reason must not be empty'),
});
export type EscalateContextInput = z.infer<typeof EscalateContextInputSchema>;

export const ReadRangeInputSchema = z.object({
  project: z.string().min(1, 'project must not be empty'),
  path: z.string().min(1, 'path must not be empty'),
  symbol: z.string().optional(),
  start: z.number().int().positive().optional(),
  end: z.number().int().positive().optional(),
  context_lines: z.number().int().min(0).max(50).optional(),
  plan_id: z.string().optional(),
});
export type ReadRangeInput = z.infer<typeof ReadRangeInputSchema>;

export const ReadRangeOutputSchema = z.object({
  project: z.string(),
  path: z.string(),
  symbol: z.string().nullable(),
  start_line: z.number().int().positive(),
  end_line: z.number().int().positive(),
  total_lines: z.number().int().nonnegative(),
  truncated: z.boolean(),
  estimated_tokens: z.number().int().nonnegative(),
  content: z.string(),
});
export type ReadRangeOutput = z.infer<typeof ReadRangeOutputSchema>;

export const RepoMapInputSchema = z.object({
  project: z.string().min(1, 'project must not be empty'),
  scope: z.string().optional(),
  max_tokens: z.number().int().positive().max(32000).optional(),
  plan_id: z.string().optional(),
});
export type RepoMapInput = z.infer<typeof RepoMapInputSchema>;

export const SearchCodeInputSchema = z.object({
  project: z.string().min(1, 'project must not be empty'),
  query: z.string().min(1, 'query must not be empty'),
  limit: z.number().int().min(1).max(50).optional(),
  plan_id: z.string().optional(),
});
export type SearchCodeInput = z.infer<typeof SearchCodeInputSchema>;

export const SearchKnowledgeFiltersSchema = z.object({
  type: DocTypeSchema.optional(),
  status: DocStatusSchema.optional(),
  tags: z.array(z.string()).optional(),
  project: z.string().optional(),
});
export type SearchKnowledgeFilters = z.infer<typeof SearchKnowledgeFiltersSchema>;

export const SearchKnowledgeInputSchema = z.object({
  query: z.string().min(1, 'query must not be empty'),
  filters: SearchKnowledgeFiltersSchema.optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type SearchKnowledgeInput = z.infer<typeof SearchKnowledgeInputSchema>;

export const GetDocInputSchema = z.object({
  id_or_path: z.string().min(1, 'id_or_path must not be empty'),
  section: z.string().optional(),
});
export type GetDocInput = z.infer<typeof GetDocInputSchema>;

export const GetBriefInputSchema = z.object({
  id: z.string().min(1, 'id must not be empty'),
});
export type GetBriefInput = z.infer<typeof GetBriefInputSchema>;

export const ListBriefsInputSchema = z.object({
  project: z.string().min(1, 'project must not be empty'),
});
export type ListBriefsInput = z.infer<typeof ListBriefsInputSchema>;

export const SaveBriefInputSchema = z.object({
  project: z.string().min(1, 'project must not be empty'),
  title: z.string().min(1, 'title must not be empty'),
  body_md: z.string().min(1, 'body_md must not be empty'),
  acceptance: z.array(z.string()).default([]),
});
export type SaveBriefInput = z.infer<typeof SaveBriefInputSchema>;

export const SaveBriefOutputSchema = z.object({
  inbox_id: z.string(),
  project: z.string(),
  title: z.string(),
  status: z.literal('pending_review'),
  acceptance_count: z.number().int().nonnegative(),
  stored: z.boolean(),
  note: z.string(),
});
export type SaveBriefOutput = z.infer<typeof SaveBriefOutputSchema>;

export const ProposeEntryInputSchema = z.object({
  type: DocTypeSchema,
  title: z.string().min(1, 'title must not be empty'),
  body_md: z.string().min(1, 'body_md must not be empty'),
  tags: z.array(z.string()).default([]),
  sources: z.array(z.string()).default([]),
  project: z.string().optional(),
});
export type ProposeEntryInput = z.infer<typeof ProposeEntryInputSchema>;

export const ProposeEntryOutputSchema = z.object({
  inbox_id: z.string(),
  type: DocTypeSchema,
  title: z.string(),
  status: z.literal('pending_review'),
  stored: z.boolean(),
  note: z.string(),
});
export type ProposeEntryOutput = z.infer<typeof ProposeEntryOutputSchema>;

export const WebCacheGetInputSchema = z.object({
  url: z.string().optional(),
  query: z.string().optional(),
});
export type WebCacheGetInput = z.infer<typeof WebCacheGetInputSchema>;

export const WebCachePutInputSchema = z.object({
  url: z.string().min(1, 'url must not be empty'),
  title: z.string().min(1, 'title must not be empty'),
  summary: z.string().min(1, 'summary must not be empty'),
  source: z.string().min(1, 'source must not be empty'),
});
export type WebCachePutInput = z.infer<typeof WebCachePutInputSchema>;

export function buildStubContextPlan(input: RouteContextInput): ContextPlan {
  const explicitPaths = input.hints?.files ?? [];
  return ContextPlanSchema.parse({
    plan_id: `pl_stub_${Date.now().toString(36)}`,
    level: explicitPaths.length > 0 ? 'L1' : 'L2',
    reason:
      explicitPaths.length > 0
        ? `Stub router (Phase 3 pending): explicit paths provided for project '${input.project}'`
        : `Stub router (Phase 3 pending): default L2 plan for project '${input.project}'`,
    signals: {
      task_type: 'feature',
      scope: explicitPaths.length > 0 ? 'single_file' : 'single_module',
      explicit_paths: explicitPaths,
      symbols: [],
    },
    read: explicitPaths.map((filePath) => ({
      path: filePath,
      ranges: [[1, 80]],
      why: 'explicitly provided in hints (stub)',
    })),
    knowledge: [],
    skip: ['node_modules/**', 'dist/**', '.git/**'],
    web: {
      needed: false,
      reason: null,
      cache_hits: [],
    },
    budget_tokens: 20000,
    estimated_tokens: explicitPaths.length > 0 ? explicitPaths.length * 600 : 1200,
    needs_confirmation: false,
    escalate_if: [
      'symbol not found in planned ranges',
      'tests fail due to missing imports or context',
    ],
  });
}

export function buildStubSaveBriefResult(input: SaveBriefInput): SaveBriefOutput {
  return SaveBriefOutputSchema.parse({
    inbox_id: `ibx_stub_${Date.now().toString(36)}`,
    project: input.project,
    title: input.title,
    status: 'pending_review',
    acceptance_count: input.acceptance.length,
    stored: false,
    note: 'Stub result: not persisted to SQLite.',
  });
}
