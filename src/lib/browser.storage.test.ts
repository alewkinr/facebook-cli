import { afterEach, describe, expect, test } from 'bun:test';
import { spawnSync } from 'child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  lstatSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { config } from '../config';
import { BrowserManager } from './browser';

const originalSessionDir = config.facebook.sessionDir;
const temporaryRoots: string[] = [];
const testOnDarwin = process.platform === 'darwin' ? test : test.skip;

function addAcl(path: string, entry: string): void {
  const result = spawnSync('/bin/chmod', ['+a', entry, path], { encoding: 'utf-8' });
  expect(result.status, result.stderr).toBe(0);
}

function readAcl(path: string): string {
  const result = spawnSync('/bin/ls', ['-lde', path], { encoding: 'utf-8' });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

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

  testOnDarwin('removes extended ACLs before loading cookies', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    writeFileSync(sessionPath, '[]', { mode: 0o600 });
    addAcl(sessionDir, 'everyone allow read,search,file_inherit,directory_inherit');
    addAcl(sessionPath, 'everyone allow read');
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
    expect(readAcl(sessionDir)).not.toContain(' allow ');
    expect(readAcl(sessionPath)).not.toContain(' allow ');
  });

  testOnDarwin('removes inheritable ACLs before saving cookies', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    addAcl(
      sessionDir,
      'everyone allow read,search,add_file,file_inherit,directory_inherit',
    );
    config.facebook.sessionDir = sessionDir;

    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          cookies: async () => [{ name: 'session', value: 'secret' }],
        }),
      },
    });

    await manager.saveCookies();

    expect(readAcl(sessionDir)).not.toContain(' allow ');
    expect(readAcl(sessionPath)).not.toContain(' allow ');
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

  test('does not load cookies through a symbolic link', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    const targetPath = join(root, 'attacker-owned.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    writeFileSync(targetPath, '[]', { mode: 0o644 });
    chmodSync(targetPath, 0o644);
    symlinkSync(targetPath, sessionPath);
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

    expect(loadedCookies).toBeUndefined();
    expect(readFileSync(targetPath, 'utf-8')).toBe('[]');
    expect(statSync(targetPath).mode & 0o777).toBe(0o644);
  });

  test('does not save cookies through a symbolic link', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    const targetPath = join(root, 'attacker-owned.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    writeFileSync(targetPath, 'unchanged', { mode: 0o644 });
    chmodSync(targetPath, 0o644);
    symlinkSync(targetPath, sessionPath);
    config.facebook.sessionDir = sessionDir;

    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          cookies: async () => [{ name: 'session', value: 'secret' }],
        }),
      },
    });

    await manager.saveCookies();

    expect(readFileSync(targetPath, 'utf-8')).toBe('unchanged');
    expect(statSync(targetPath).mode & 0o777).toBe(0o644);
    expect(lstatSync(sessionPath).isSymbolicLink()).toBe(true);
  });

  test('loads and saves cookies through a symbolic-link session directory', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const linkedSessionDir = join(root, 'linked-sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    symlinkSync(sessionDir, linkedSessionDir);
    writeFileSync(sessionPath, '[{"name":"session","value":"old"}]', { mode: 0o600 });
    config.facebook.sessionDir = linkedSessionDir;

    let loadedCookies: unknown;
    const freshCookies = [{ name: 'session', value: 'fresh' }];
    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          addCookies: async (cookies: unknown) => {
            loadedCookies = cookies;
          },
          cookies: async () => freshCookies,
        }),
      },
    });

    await manager.loadCookies();
    await manager.saveCookies();

    expect(loadedCookies).toEqual([{ name: 'session', value: 'old' }]);
    expect(JSON.parse(readFileSync(sessionPath, 'utf-8'))).toEqual(freshCookies);
    expect(lstatSync(linkedSessionDir).isSymbolicLink()).toBe(true);
    expect(statSync(sessionPath).mode & 0o777).toBe(0o600);
  });

  test('atomically replaces a permissive cookie file and finishes with owner-only permissions', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-'));
    temporaryRoots.push(root);
    const sessionDir = join(root, 'sessions');
    const sessionPath = join(sessionDir, 'cookies.json');
    mkdirSync(sessionDir, { mode: 0o700 });
    writeFileSync(sessionPath, 'stale', { mode: 0o644 });
    chmodSync(sessionPath, 0o644);
    config.facebook.sessionDir = sessionDir;

    expect(statSync(sessionPath).mode & 0o777).toBe(0o644);
    const originalInode = statSync(sessionPath).ino;

    const cookies = [{ name: 'session', value: 'fresh' }];
    const manager = new BrowserManager();
    Object.assign(manager, {
      page: {
        context: () => ({
          cookies: async () => cookies,
        }),
      },
    });

    await manager.saveCookies();

    expect(JSON.parse(readFileSync(sessionPath, 'utf-8'))).toEqual(cookies);
    expect(lstatSync(sessionPath).isFile()).toBe(true);
    expect(statSync(sessionPath).ino).not.toBe(originalInode);
    expect(statSync(sessionPath).mode & 0o777).toBe(0o600);
    expect(readdirSync(sessionDir)).toEqual(['cookies.json']);
  });
});
