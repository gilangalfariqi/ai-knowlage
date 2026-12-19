import crypto from 'node:crypto';
import fs from 'node:fs';
import { resolveAikPaths } from '@ai-knowledge/core';

export function loadOrCreateBearerToken(explicitToken?: string): string {
  if (explicitToken && explicitToken.trim().length > 0) {
    return explicitToken.trim();
  }
  const paths = resolveAikPaths();
  if (fs.existsSync(paths.tokenPath)) {
    const existing = fs.readFileSync(paths.tokenPath, 'utf8').trim();
    if (existing.length > 0) {
      return existing;
    }
  }
  return crypto.randomBytes(32).toString('hex');
}

export function verifyBearerHeader(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
