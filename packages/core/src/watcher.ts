import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import chokidar from 'chokidar';
import type { ProjectRecord } from '@ai-knowledge/shared';
import { indexSingleFile } from './indexer.js';
import { isDeniedPath } from './security.js';

export interface WatchCallbacks {
  onChange?: (event: {
    relPath: string;
    status: 'indexed' | 'unchanged' | 'removed' | 'skipped';
    durationMs: number;
  }) => void;
  onError?: (error: Error) => void;
}

export interface ProjectWatcherHandle {
  close: () => Promise<void>;
}

export function watchProject(
  db: DatabaseSync,
  project: ProjectRecord,
  callbacks?: WatchCallbacks,
): ProjectWatcherHandle {
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const watcher = chokidar.watch(project.root_path, {
    ignoreInitial: true,
    persistent: true,
    ignored: (targetPath: string) => {
      const rel = path.relative(project.root_path, targetPath).replaceAll('\\', '/');
      if (rel === '' || rel.startsWith('..')) {
        return false;
      }
      return isDeniedPath(rel);
    },
  });

  const scheduleUpdate = (absPath: string) => {
    const relPath = path.relative(project.root_path, absPath).replaceAll('\\', '/');
    if (relPath === '' || relPath.startsWith('..') || isDeniedPath(relPath)) {
      return;
    }

    const prevTimer = pendingTimers.get(relPath);
    if (prevTimer) {
      clearTimeout(prevTimer);
    }

    const timer = setTimeout(() => {
      pendingTimers.delete(relPath);
      void indexSingleFile(db, project, relPath)
        .then((res) => {
          callbacks?.onChange?.({ relPath, ...res });
        })
        .catch((err: unknown) => {
          callbacks?.onError?.(err instanceof Error ? err : new Error(String(err)));
        });
    }, 150);

    pendingTimers.set(relPath, timer);
  };

  watcher.on('add', scheduleUpdate);
  watcher.on('change', scheduleUpdate);
  watcher.on('unlink', scheduleUpdate);
  watcher.on('error', (err: unknown) => {
    callbacks?.onError?.(err instanceof Error ? err : new Error(String(err)));
  });

  return {
    close: async () => {
      for (const timer of pendingTimers.values()) {
        clearTimeout(timer);
      }
      pendingTimers.clear();
      await watcher.close();
    },
  };
}
