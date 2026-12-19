import { z } from 'zod';
import { ContextLevelSchema, ScopeSchema, TaskTypeSchema } from './schemas.js';

export const ClientProfileSchema = z.object({
  budget_tokens: z.number().int().positive(),
  max_file_tokens: z.number().int().positive(),
});
export type ClientProfile = z.infer<typeof ClientProfileSchema>;

export const PolicyConditionSchema = z.object({
  task_type: TaskTypeSchema.optional(),
  task_type_in: z.array(TaskTypeSchema).optional(),
  no_project_symbols: z.boolean().optional(),
  has_stack_trace: z.boolean().optional(),
  explicit_paths_min: z.number().int().nonnegative().optional(),
  resolved_symbols_min: z.number().int().nonnegative().optional(),
  resolved_symbols_max: z.number().int().nonnegative().optional(),
  scope: ScopeSchema.optional(),
});
export type PolicyCondition = z.infer<typeof PolicyConditionSchema>;

export const PolicyRuleSchema = z.object({
  name: z.string().min(1),
  when: PolicyConditionSchema,
  level: ContextLevelSchema,
});
export type PolicyRule = z.infer<typeof PolicyRuleSchema>;

export const WebTriggerSchema = z.enum(['freshness_terms', 'missing_dep_docs', 'unknown_error']);
export type WebTrigger = z.infer<typeof WebTriggerSchema>;

export const PolicyConfigSchema = z.object({
  profiles: z.record(z.string(), ClientProfileSchema),
  rules: z.array(PolicyRuleSchema),
  default_level: ContextLevelSchema.default('L2'),
  web: z
    .object({
      triggers: z
        .array(WebTriggerSchema)
        .default(['freshness_terms', 'missing_dep_docs', 'unknown_error']),
      cache_ttl_days: z.number().int().positive().default(30),
      allow_domains: z.array(z.string()).default([]),
    })
    .default({
      triggers: ['freshness_terms', 'missing_dep_docs', 'unknown_error'],
      cache_ttl_days: 30,
      allow_domains: [],
    }),
  full_scan: z
    .object({
      confirm: z.boolean().default(true),
    })
    .default({ confirm: true }),
});
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

export const DEFAULT_POLICY: PolicyConfig = PolicyConfigSchema.parse({
  profiles: {
    antigravity: { budget_tokens: 20000, max_file_tokens: 4000 },
    'claude-desktop': { budget_tokens: 8000, max_file_tokens: 2000 },
  },
  rules: [
    {
      name: 'pure-question',
      when: { task_type: 'question', no_project_symbols: true },
      level: 'L0',
    },
    {
      name: 'has-trace',
      when: { has_stack_trace: true },
      level: 'L1',
    },
    {
      name: 'explicit-path',
      when: { explicit_paths_min: 1 },
      level: 'L1',
    },
    {
      name: 'repo-wide',
      when: { scope: 'repo_wide' },
      level: 'L4',
    },
    {
      name: 'audit-migrate',
      when: { task_type_in: ['migration', 'audit', 'onboarding'] },
      level: 'L4',
    },
    {
      name: 'cross-module',
      when: { scope: 'cross_module' },
      level: 'L3',
    },
    {
      name: 'resolved-symbols',
      when: { resolved_symbols_min: 1, resolved_symbols_max: 3 },
      level: 'L1',
    },
  ],
  default_level: 'L2',
  web: {
    triggers: ['freshness_terms', 'missing_dep_docs', 'unknown_error'],
    cache_ttl_days: 30,
    allow_domains: [],
  },
  full_scan: { confirm: true },
});
