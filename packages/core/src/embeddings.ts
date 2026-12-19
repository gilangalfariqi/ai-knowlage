import type { DatabaseSync } from 'node:sqlite';
import type { EmbeddingProvider } from '@ai-knowledge/shared';

export const VECTOR_DIMENSIONS = 768;

export interface EmbeddingClient {
  readonly provider: EmbeddingProvider;
  readonly model: string;
  embed(texts: string[]): Promise<Float32Array[] | null>;
}

/**
 * Normalizes any vector to `VECTOR_DIMENSIONS` (768) for `chunks_vec` compatibility.
 */
export function fitVectorDimensions(vec: ArrayLike<number>): Float32Array {
  const out = new Float32Array(VECTOR_DIMENSIONS);
  const len = Math.min(vec.length, VECTOR_DIMENSIONS);
  let normSq = 0;
  for (let i = 0; i < len; i++) {
    const v = vec[i] ?? 0;
    out[i] = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < len; i++) {
      out[i] = (out[i] ?? 0) / norm;
    }
  }
  return out;
}

export class NoneEmbeddingClient implements EmbeddingClient {
  readonly provider: EmbeddingProvider = 'none';
  readonly model = 'none';

  embed(_texts: string[]): Promise<Float32Array[] | null> {
    return Promise.resolve(null);
  }
}

export class OllamaEmbeddingClient implements EmbeddingClient {
  readonly provider: EmbeddingProvider = 'ollama';
  readonly model: string;
  private readonly baseUrl: string;

  constructor(options?: { model?: string; baseUrl?: string }) {
    this.model = options?.model ?? 'nomic-embed-text';
    this.baseUrl = (options?.baseUrl ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
  }

  async embed(texts: string[]): Promise<Float32Array[] | null> {
    if (texts.length === 0) return [];
    try {
      const res = await fetch(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model, input: texts }),
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { embeddings?: number[][] };
      if (!Array.isArray(data.embeddings)) {
        return null;
      }
      return data.embeddings.map((v) => fitVectorDimensions(v));
    } catch {
      // Fail-open when Ollama is offline
      return null;
    }
  }
}

export class GeminiEmbeddingClient implements EmbeddingClient {
  readonly provider: EmbeddingProvider = 'gemini';
  readonly model: string;
  private readonly apiKey: string | undefined;

  constructor(options?: { model?: string; apiKey?: string }) {
    this.model = options?.model ?? 'text-embedding-004';
    this.apiKey = options?.apiKey ?? process.env['GEMINI_API_KEY'];
  }

  async embed(texts: string[]): Promise<Float32Array[] | null> {
    if (!this.apiKey || texts.length === 0) {
      return null;
    }
    try {
      const results: Float32Array[] = [];
      for (const text of texts) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:embedContent?key=${encodeURIComponent(this.apiKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            content: { parts: [{ text }] },
          }),
        });
        if (!res.ok) {
          return null;
        }
        const data = (await res.json()) as { embedding?: { values?: number[] } };
        if (!Array.isArray(data.embedding?.values)) {
          return null;
        }
        results.push(fitVectorDimensions(data.embedding.values));
      }
      return results;
    } catch {
      // Fail-open on network/API errors
      return null;
    }
  }
}

export function createEmbeddingClient(options?: {
  provider?: EmbeddingProvider;
  model?: string;
  ollamaUrl?: string;
  geminiApiKey?: string;
}): EmbeddingClient {
  const provider = options?.provider ?? 'none';
  if (provider === 'ollama') {
    return new OllamaEmbeddingClient({
      ...(options?.model ? { model: options.model } : {}),
      ...(options?.ollamaUrl ? { baseUrl: options.ollamaUrl } : {}),
    });
  }
  if (provider === 'gemini') {
    return new GeminiEmbeddingClient({
      ...(options?.model ? { model: options.model } : {}),
      ...(options?.geminiApiKey ? { apiKey: options.geminiApiKey } : {}),
    });
  }
  return new NoneEmbeddingClient();
}

export async function indexChunkEmbeddings(
  db: DatabaseSync,
  projectId: number,
  client: EmbeddingClient,
): Promise<{ embeddedChunks: number; skipped: boolean }> {
  if (client.provider === 'none') {
    return { embeddedChunks: 0, skipped: true };
  }

  const rows = db
    .prepare('SELECT id, content FROM chunks WHERE project_id = ? ORDER BY id')
    .all(projectId) as Array<{ id: number; content: string }>;

  if (rows.length === 0) {
    return { embeddedChunks: 0, skipped: false };
  }

  const vectors = await client.embed(rows.map((r) => r.content));
  if (!vectors || vectors.length !== rows.length) {
    return { embeddedChunks: 0, skipped: true };
  }

  try {
    const deleteStmt = db.prepare('DELETE FROM chunks_vec WHERE chunk_id = ?');
    const insertStmt = db.prepare('INSERT INTO chunks_vec (chunk_id, embedding) VALUES (?, ?)');
    db.exec('BEGIN');
    try {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const vec = vectors[i];
        if (!row || !vec) continue;
        deleteStmt.run(BigInt(row.id));
        insertStmt.run(BigInt(row.id), new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength));
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { embeddedChunks: rows.length, skipped: false };
  } catch {
    // Graceful degradation if chunks_vec / sqlite-vec is unavailable
    return { embeddedChunks: 0, skipped: true };
  }
}

export function searchChunksByVector(
  db: DatabaseSync,
  projectId: number,
  queryVector: Float32Array,
  limit = 20,
): number[] {
  try {
    const fitted = fitVectorDimensions(queryVector);
    const bytes = new Uint8Array(fitted.buffer, fitted.byteOffset, fitted.byteLength);
    const rows = db
      .prepare(
        `SELECT v.chunk_id
         FROM chunks_vec v
         JOIN chunks c ON c.id = v.chunk_id
         WHERE c.project_id = ? AND v.embedding MATCH ? AND k = ?
         ORDER BY v.distance`,
      )
      .all(projectId, bytes, limit) as Array<{ chunk_id: number }>;
    return rows.map((r) => r.chunk_id);
  } catch {
    return [];
  }
}
