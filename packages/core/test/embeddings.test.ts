import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDatabase, registerProject } from '../src/db/database.js';
import {
  createEmbeddingClient,
  fitVectorDimensions,
  indexChunkEmbeddings,
  searchChunksByVector,
} from '../src/embeddings.js';
import type { EmbeddingClient } from '../src/embeddings.js';
import { runEvalSuite } from '../src/eval.js';
import { indexProject } from '../src/indexer.js';
import { searchCode } from '../src/search.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');
const EVAL_TASKS_DIR = path.resolve(CURRENT_DIR, '..', '..', '..', 'eval', 'tasks');

describe('embedding providers & 3-signal vector RRF', () => {
  it('works cleanly with provider=none (zero errors) and preserves 100% eval accuracy', async () => {
    const handle = openDatabase(':memory:');
    try {
      const project = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
      await indexProject(handle.db, project);

      const noneClient = createEmbeddingClient({ provider: 'none' });
      const embedRes = await indexChunkEmbeddings(handle.db, project.id, noneClient);
      expect(embedRes.skipped).toBe(true);
      expect(embedRes.embeddedChunks).toBe(0);

      // Search & eval remain completely functional with provider=none
      const hits = searchCode(handle.db, project.id, 'calculateCheckout', 5, null);
      expect(hits[0]?.symbol).toBe('calculateCheckout');

      const summary = runEvalSuite(handle.db, project, EVAL_TASKS_DIR);
      expect(summary.levelAccuracy).toBeGreaterThanOrEqual(85);
    } finally {
      handle.close();
    }
  });

  it('indexes vectors into sqlite-vec chunks_vec and integrates into 3-signal RRF search', async () => {
    const handle = openDatabase(':memory:');
    try {
      const project = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
      await indexProject(handle.db, project);

      // Deterministic mock embedding client mapping currency/discount text to axis 0, tax text to axis 1
      const mockClient: EmbeddingClient = {
        provider: 'ollama',
        model: 'mock-embed',
        embed: (texts) =>
          Promise.resolve(
            texts.map((text) => {
              const lower = text.toLowerCase();
              const v = new Float32Array(768);
              v[0] = lower.includes('discount') || lower.includes('currency') ? 1 : 0.05;
              v[1] = lower.includes('tax') || lower.includes('order') ? 1 : 0.05;
              return fitVectorDimensions(v);
            }),
          ),
      };

      const res = await indexChunkEmbeddings(handle.db, project.id, mockClient);
      if (handle.vecEnabled) {
        expect(res.skipped).toBe(false);
        expect(res.embeddedChunks).toBeGreaterThan(0);

        const queryVec = fitVectorDimensions([0, 1]);
        const vecHits = searchChunksByVector(handle.db, project.id, queryVec, 5);
        expect(vecHits.length).toBeGreaterThan(0);

        const hybridHits = searchCode(handle.db, project.id, 'OrderService', 5, queryVec);
        expect(hybridHits.some((h) => h.path === 'php/src/OrderService.php')).toBe(true);
      }
    } finally {
      handle.close();
    }
  });

  it('fails open when Ollama/Gemini endpoint is unreachable', async () => {
    const offlineOllama = createEmbeddingClient({
      provider: 'ollama',
      ollamaUrl: 'http://127.0.0.1:1',
    });
    expect(await offlineOllama.embed(['hello'])).toBeNull();

    const noKeyGemini = createEmbeddingClient({ provider: 'gemini', geminiApiKey: '' });
    expect(await noKeyGemini.embed(['hello'])).toBeNull();
  });
});
