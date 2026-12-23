export const CORE_VERSION = '0.1.0';

export { resolveAikPaths, initializeAikState, VAULT_SUBDIRS } from './paths.js';
export type { AikPaths, InitStateResult } from './paths.js';

export { estimateTokens } from './tokens.js';

export {
  DENIED_DIRS,
  PathTraversalError,
  assertPathInsideRoot,
  isDeniedPath,
  containsSecret,
  containsPii,
} from './security.js';

export { MIGRATIONS } from './db/migrations.js';
export type { Migration } from './db/migrations.js';

export { openDatabase, registerProject, getProjectByName, listProjects } from './db/database.js';
export type { DatabaseHandle } from './db/database.js';

export {
  DEFAULT_MAX_FILE_BYTES,
  detectLanguage,
  isProbablyBinary,
  hashContent,
  readProjectFileSafe,
  scanProjectFiles,
} from './scanner.js';
export type { ScannedFile, ScanResult } from './scanner.js';

export { parseSourceFile } from './parser.js';
export type { ExtractedSymbol, ExtractedChunk, ParsedFile } from './parser.js';

export { indexProject, indexSingleFile, reindexProject } from './indexer.js';

export { buildRepoMap } from './repo-map.js';
export type { RepoMapOptions, RepoMapResult } from './repo-map.js';

export { watchProject } from './watcher.js';
export type { WatchCallbacks, ProjectWatcherHandle } from './watcher.js';

export {
  parseMarkdownFrontmatter,
  chunkMarkdownByHeading,
  indexVault,
  getDoc,
  listDocs,
  saveDoc,
} from './vault.js';
export type {
  ParsedFrontmatterResult,
  VaultIndexError,
  VaultIndexReport,
  DocResult,
  DocListItem,
} from './vault.js';

export { sanitizeFtsQuery, reciprocalRankFusion, searchCode, searchKnowledge } from './search.js';
export type { CodeSearchHit, KnowledgeSearchHit } from './search.js';

export {
  saveBriefToInbox,
  proposeEntryToInbox,
  listBriefs,
  getBrief,
  logMcpCall,
  listInboxItems,
  approveInboxItem,
  rejectInboxItem,
} from './inbox.js';
export type { BriefRecord, InboxRecord, ApproveInboxResult } from './inbox.js';

export {
  loadProjectPolicy,
  resolveClientProfile,
  readProjectPolicyYaml,
  saveProjectPolicyYaml,
} from './policy.js';

export { getDashboardMetrics, getProjectAdapterHealth } from './dashboard.js';
export type { DashboardMetrics, AdapterHealthCheck, ProjectAdapterHealth } from './dashboard.js';

export { extractSignals } from './signals.js';
export type { StackTraceLocation, ExtractedSignals } from './signals.js';

export {
  evaluatePolicyLevel,
  routeContext,
  escalateContext,
  clearRouteCache,
  getRouteCacheStats,
} from './router.js';

export { readFileRange } from './read-range.js';

export { EvalTaskSchema, loadEvalTasks, runEvalSuite } from './eval.js';
export type { EvalTask, EvalTaskResult, EvalSummary } from './eval.js';

export {
  VECTOR_DIMENSIONS,
  fitVectorDimensions,
  NoneEmbeddingClient,
  OllamaEmbeddingClient,
  GeminiEmbeddingClient,
  createEmbeddingClient,
  indexChunkEmbeddings,
  searchChunksByVector,
} from './embeddings.js';
export type { EmbeddingClient } from './embeddings.js';

export {
  UNTRUSTED_WEB_BANNER,
  webCachePut,
  webCacheGet,
  listWebCache,
  approveWebCacheEntry,
  deleteWebCacheEntry,
} from './web-cache.js';
export type { WebCacheRecord, WebCachePutResult } from './web-cache.js';

export { parseLockfileDependencies, auditProjectDependencyDocs } from './deps.js';
export type { PinnedDependency, DependencyDocAuditItem, DependencyDocAuditReport } from './deps.js';

export {
  MAX_DOC_LINES,
  MAX_AGENTS_LINES,
  STALE_DOC_DAYS,
  detectDocDrift,
  checkSizeGuards,
  computeKnowledgeHealth,
  suggestKnowledgeTopics,
  generateWeeklyDigest,
  generateAutomationInsights,
  runAutomationJob,
  listJobs,
  renderPostCommitHookScript,
  getSessionsLog,
} from './automation.js';
export type {
  DriftFinding,
  SizeGuardWarning,
  WeeklyDigest,
  HealthStatus,
  KnowledgeHealthFactor,
  KnowledgeHealthSummary,
  KnowledgeSuggestion,
  AutomationInsights,
  JobRecord,
  SessionLogEntry,
  AutomationJobKind,
} from './automation.js';

export { RetrievalCache } from './cache.js';

export { computeJaccardSimilarity, validateVault } from './validator.js';
export type { ValidationIssue, VaultValidationReport } from './validator.js';

export { withStateLock, syncVaultRepo, publishVaultChanges } from './team-git.js';
export type { VaultSyncResult, PublishVaultOptions, PublishVaultResult } from './team-git.js';

export {
  estimateModelCostUsd,
  recordAiUsageEvent,
  getAiTelemetrySummary,
  listInstalledSkills,
} from './telemetry.js';
export type {
  AiUsageEventInput,
  AiUsageEventRecord,
  ModelUsageAggregate,
  AiTelemetrySummary,
  SkillCatalogEntry,
} from './telemetry.js';
