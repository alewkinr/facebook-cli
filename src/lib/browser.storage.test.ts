import { afterEach, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { config } from '../config';
import { BrowserManager } from './browser';

const originalSessionDir = config.facebook.sessionDir;
const temporaryRoots: string[] = [];

afterEach(() => {
  config.facebook.sessionDir = originalSessionDir;

  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('BrowserManager session storage', () => {
  test('hardens legacy session storage before loading cookies', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    mkdirSync(sessionDir, { mode: 0o755 });
    chmodSync(sessionDir, 0o755);
    writeFileSync(sessionPath, '[]', { mode: 0o644 });
    chmodSync(sessionPath, 0o644);
    config.facebook.sessionDir = sessionDir;

    let loadedCookies: unknown;
    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          addCookies: async (cookies: unknown) => {
            loadedCookies = cookies;
          },
        }),
      },
    });

    await manager.loadCookies();

    expect(loadedCookies).toEqual([]);
    expect(statSync(sessionDir).mode & 0o777).toBe(0o700);
    expect(statSync(sessionPath).mode & 0o777).toBe(0o600);
  });

  test('does not throw when session storage cannot be secured', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const invalidSessionDir = join(root, 'not-a-directory');
    writeFileSync(invalidSessionDir, 'occupied');
    config.facebook.sessionDir = invalidSessionDir;

    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          cookies: async () => [],
        }),
      },
    });

    await expect(manager.saveCookies()).resolves.toBeUndefined();
  });
});
