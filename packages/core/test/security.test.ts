import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PathTraversalError,
  assertPathInsideRoot,
  containsSecret,
  isDeniedPath,
} from '../src/security.js';

describe('security guardrails', () => {
  let tempRoot: string;
  let outsideDir: string;
  let insideFile: string;
  let outsideFile: string;

  beforeAll(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-sec-root-'));
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-sec-outside-'));
    insideFile = path.join(tempRoot, 'safe.ts');
    outsideFile = path.join(outsideDir, 'secret.txt');
    fs.writeFileSync(insideFile, 'export const ok = true;\n', 'utf8');
    fs.writeFileSync(outsideFile, 'top-secret\n', 'utf8');
  });

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  });

  it('allows valid files inside root', () => {
    const resolved = assertPathInsideRoot(tempRoot, 'safe.ts');
    expect(resolved).toBe(fs.realpathSync(insideFile));
  });

  it('blocks relative parent directory traversal (..)', () => {
    const relEscape = path.relative(tempRoot, outsideFile);
    expect(() => assertPathInsideRoot(tempRoot, relEscape)).toThrow(PathTraversalError);
  });

  it('blocks absolute paths outside root', () => {
    expect(() => assertPathInsideRoot(tempRoot, outsideFile)).toThrow(PathTraversalError);
  });

  it('blocks symlink escaping project root when symlinks are supported', () => {
    const linkPath = path.join(tempRoot, 'escape-link.txt');
    let created = false;
    try {
      fs.symlinkSync(outsideFile, linkPath);
      created = true;
    } catch {
      // Windows without Developer Mode may disallow symlink creation
    }
    if (created) {
      expect(() => assertPathInsideRoot(tempRoot, 'escape-link.txt')).toThrow(PathTraversalError);
    }
  });

  it('enforces deny-list for sensitive files and ignored directories', () => {
    expect(isDeniedPath('.env')).toBe(true);
    expect(isDeniedPath('.env.local')).toBe(true);
    expect(isDeniedPath('config/.env.production')).toBe(true);
    expect(isDeniedPath('.env.example')).toBe(false);
    expect(isDeniedPath('certs/server.pem')).toBe(true);
    expect(isDeniedPath('keys/private.key')).toBe(true);
    expect(isDeniedPath('id_rsa')).toBe(true);
    expect(isDeniedPath('credentials.json')).toBe(true);
    expect(isDeniedPath('my_secret_config.yaml')).toBe(true);
    expect(isDeniedPath('node_modules/pkg/index.js')).toBe(true);
    expect(isDeniedPath('.git/config')).toBe(true);
    expect(isDeniedPath('vendor/autoload.php')).toBe(true);
    expect(isDeniedPath('src/features/checkout/checkout.ts')).toBe(false);
  });

  it('detects common secret patterns in content chunks', () => {
    expect(containsSecret('const aws = "AKIA1234567890ABCDEF";')).toBe(true);
    expect(containsSecret('-----BEGIN RSA PRIVATE KEY-----\nMIIE...')).toBe(true);
    expect(containsSecret('const token = "ghp_1234567890abcdefghijklmnopqrstuvwxyz";')).toBe(true);
    expect(containsSecret('api_key = "super_long_secret_value_123456"')).toBe(true);
    expect(containsSecret('export function add(a: number, b: number) { return a + b; }')).toBe(
      false,
    );
  });
});
