import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ensureSessionDir } from './config';

const temporaryRoots: string[] = [];

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('session storage', () => {
  test('creates the session directory with owner-only permissions', () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-config-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'nested', 'sessions');

    ensureSessionDir(sessionDir);

    expect(statSync(sessionDir).mode & 0o777).toBe(0o700);
  });

  test('hardens permissions on an existing session directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-config-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    mkdirSync(sessionDir, { mode: 0o755 });
    chmodSync(sessionDir, 0o755);

    ensureSessionDir(sessionDir);

    expect(statSync(sessionDir).mode & 0o777).toBe(0o700);
  });

  test('does not chmod an existing owner-only session directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-config-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    mkdirSync(sessionDir, { mode: 0o500 });
    chmodSync(sessionDir, 0o500);

    ensureSessionDir(sessionDir);

    expect(statSync(sessionDir).mode & 0o777).toBe(0o500);
  });
});
