import { z } from 'zod';

export const EmbeddingProviderSchema = z.enum(['none', 'ollama', 'gemini']);
export type EmbeddingProvider = z.infer<typeof EmbeddingProviderSchema>;

export const AntigravityAdapterPathsSchema = z.object({
  rules: z.string().default('AGENTS.md'),
  skillsDir: z.string().default('.agents/skills'),
  mcpConfig: z.string().default('~/.gemini/config/mcp_config.json'),
});

export const AikConfigSchema = z.object({
  version: z.literal(1).default(1),
  vaultDir: z.string(),
  daemon: z
    .object({
      host: z.literal('127.0.0.1').default('127.0.0.1'),
      port: z.number().int().min(1).max(65535).default(4317),
    })
    .default({ host: '127.0.0.1', port: 4317 }),
  embedding: z
    .object({
      provider: EmbeddingProviderSchema.default('none'),
      model: z.string().default('nomic-embed-text'),
    })
    .default({ provider: 'none', model: 'nomic-embed-text' }),
  adapters: z
    .object({
      antigravity: z
        .object({
          paths: AntigravityAdapterPathsSchema.default({
            rules: 'AGENTS.md',
            skillsDir: '.agents/skills',
            mcpConfig: '~/.gemini/config/mcp_config.json',
          }),
        })
        .default({
          paths: {
            rules: 'AGENTS.md',
            skillsDir: '.agents/skills',
            mcpConfig: '~/.gemini/config/mcp_config.json',
          },
        }),
    })
    .default({
      antigravity: {
        paths: {
          rules: 'AGENTS.md',
          skillsDir: '.agents/skills',
          mcpConfig: '~/.gemini/config/mcp_config.json',
        },
      },
    }),
});
export type AikConfig = z.infer<typeof AikConfigSchema>;

export const ProjectRecordSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  root_path: z.string().min(1),
  created_at: z.string(),
  last_indexed_at: z.string().nullable(),
});
export type ProjectRecord = z.infer<typeof ProjectRecordSchema>;

export const IndexReportSchema = z.object({
  project: z.string(),
  rootPath: z.string(),
  totalScanned: z.number().int().nonnegative(),
  indexedFiles: z.number().int().nonnegative(),
  unchangedFiles: z.number().int().nonnegative(),
  deletedFiles: z.number().int().nonnegative(),
  skippedDeniedFiles: z.number().int().nonnegative(),
  skippedBinaryOrLargeFiles: z.number().int().nonnegative(),
  skippedSecretChunks: z.number().int().nonnegative(),
  totalChunks: z.number().int().nonnegative(),
  totalSymbols: z.number().int().nonnegative(),
  totalEdges: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
});
export type IndexReport = z.infer<typeof IndexReportSchema>;
