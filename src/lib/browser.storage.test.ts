import { expect, test } from 'bun:test';
import { mkdirSync, lstatSync, mkdtempSync, rmSync, statSync, symlinkSync, realpathSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachChrome, connectChrome, verifyListener } from './chrome-connection';
import { AgentBrowserAdapter, buildChildEnvironment } from './agent-browser';
import { installedChrome, marketplaceChrome, prepareChrome } from './chrome';

test('profile is private, persistent and refuses dangling Chrome locks', async () => {
  const home = mkdtempSync(join(tmpdir(), 'facebook-cli-'));
  try {
    const prepare = () => prepareChrome(home, '/test/Google Chrome');
    const { profile } = prepare();
    expect(profile).toBe(join(realpathSync(home), '.facebook-cli/chrome-profile'));
    expect(statSync(profile).mode & 0o777).toBe(0o700);
    expect(prepare().profile).toBe(profile);
    symlinkSync('host-123', join(profile, 'SingletonLock'));
    expect(prepare).toThrow('locked');
    const options = marketplaceChrome(home, '/test/Google Chrome');
    await expect(connectChrome(options, false, {})).rejects.toThrow('locked');
    expect(prepare).toThrow('locked');
  } finally {
    rmSync(home, { recursive: true });
  }
});

test('refuses redirects to personal Chrome', () => {
  const home = mkdtempSync(join(tmpdir(), 'facebook-cli-'));
  try {
    symlinkSync(home, join(home, '.facebook-cli'));
    expect(() => prepareChrome(home, '/test/Google Chrome')).toThrow('symbolic link');
  } finally {
    rmSync(home, { recursive: true });
  }
});

const available = (() => {
  try { return installedChrome(); } catch { return undefined; }
})();

test.skipIf(!available)(`regular Chrome opens a local fixture with a dedicated profile${available ? '' : ' [skipped: Google Chrome unavailable]'}`, async () => {
  const home = mkdtempSync(join(tmpdir(), 'facebook-cli-smoke-'));
  try {
    const chrome = prepareChrome(home, available);
    const adapter = new AgentBrowserAdapter({ chrome, headed: false });
    try {
      await adapter.launch();
      await adapter.navigate('data:text/html,<title>Offline</title>');
      expect(await adapter.evaluate<string>('document.title')).toBe('Offline');
      expect(statSync(join(chrome.profile, 'Default')).isDirectory()).toBe(true);
    } finally {
      await adapter.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}, 120000);

test.skipIf(!available)('attach selects a fresh tab and preserves the existing browser and its tab', async () => {
  const home = mkdtempSync(join(tmpdir(), 'facebook-cli-attach-'));
  try {
    const chrome = prepareChrome(home, available);
    const owner = await connectChrome(chrome, false, buildChildEnvironment());
    try {
      const port = Number(new URL(owner.endpoint).port);
      expect(await attachChrome(chrome, port)).toBe(owner.endpoint);
      expect(() => verifyListener({ ...chrome, profile: home }, String(process.pid), port)).toThrow('locked');
      const list = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as Promise<{ id: string; title: string; type: string }[]>;
      const pageIds = async () => (await list()).filter(tab => tab.type === 'page').map(tab => tab.id).sort();
      const original = await pageIds();
      const attached = new AgentBrowserAdapter({ chrome }, (options, headed, env) =>
        connectChrome(options, headed, env, port));
      try {
        await attached.launch();
        await attached.navigate('data:text/html,<title>Attached</title>');
        expect(await attached.evaluate<string>('document.title')).toBe('Attached');
        const pages = (await list()).filter(tab => tab.type === 'page');
        expect(pages).toHaveLength(original.length + 1);
        expect(pages.find(tab => !original.includes(tab.id))?.title).toBe('Attached');
      } finally {
        await attached.close();
      }
      expect(original).toContain(owner.target);
      expect(await pageIds()).toEqual(original);
    } finally {
      await owner.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}, 120000);

test('Chrome may recover a dead local lock while live locks remain protected', () => {
  const home = mkdtempSync(join(tmpdir(), 'facebook-cli-lock-'));
  try {
    for (const pid of [process.pid, 2147483647]) {
      const prepare = () => prepareChrome(join(home, String(pid)), '/test/Chrome');
      const root = join(home, String(pid));
      mkdirSync(root);
      const { profile } = prepare();
      const lock = join(profile, 'SingletonLock');
      symlinkSync(`${hostname()}-${pid}`, lock);
      if (pid === process.pid) expect(prepare).toThrow('locked');
      else expect(prepare().profile).toBe(profile);
      expect(lstatSync(lock).isSymbolicLink()).toBe(true);
    }
  } finally {
    rmSync(home, { recursive: true });
  }
});
