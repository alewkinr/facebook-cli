import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { config, ensureSessionDir, getSessionPath } from '../config';
import { AgentBrowserAdapter, type AgentBrowserLaunchOptions } from './agent-browser';
import { AuthManager } from './auth';
import { BrowserManager, browserManager } from './browser';

type FakeAdapter = Pick<AgentBrowserAdapter, 'launch' | 'close' | 'setCookies' | 'getCookies' | 'evaluate'>;

function fakeAdapter(cookies: unknown[] = []): FakeAdapter {
  return {
    launch: async () => undefined,
    close: async () => undefined,
    setCookies: async () => 0,
    getCookies: async () => cookies as any,
    evaluate: async () => undefined as never,
  };
}

describe('BrowserManager', () => {
  const originalHeadless = config.runtime.headless;
  const originalDisableDelays = config.runtime.disableDelays;
  const originalSlowMo = config.facebook.slowMo;
  const originalMinimumDelay = config.delays.min;
  const originalMaximumDelay = config.delays.max;
  const originalSessionDir = config.facebook.sessionDir;
  let temporarySessionRoot = '';

  beforeEach(() => {
    config.runtime.headless = true;
    config.runtime.disableDelays = true;
    temporarySessionRoot = mkdtempSync(join(tmpdir(), 'facebook-cli-browser-manager-'));
    config.facebook.sessionDir = join(temporarySessionRoot, 'sessions');
    ensureSessionDir();
  });

  afterEach(() => {
    config.runtime.disableDelays = originalDisableDelays;
    config.facebook.slowMo = originalSlowMo;
    config.delays.min = originalMinimumDelay;
    config.delays.max = originalMaximumDelay;
    config.facebook.sessionDir = originalSessionDir;
    if (temporarySessionRoot) rmSync(temporarySessionRoot, { recursive: true, force: true });
    temporarySessionRoot = '';
  });

  afterAll(async () => {
    config.runtime.headless = originalHeadless;
    config.runtime.disableDelays = originalDisableDelays;
    config.facebook.sessionDir = originalSessionDir;
    await browserManager.close();
  });

  test('starts a unique headed or headless adapter with explicit browser settings', async () => {
    const launchOptions: AgentBrowserLaunchOptions[] = [];
    const adapter = fakeAdapter();
    const manager = new BrowserManager((options) => {
      launchOptions.push(options);
      return adapter as AgentBrowserAdapter;
    });

    await manager.launch();
    expect(launchOptions).toHaveLength(1);
    expect(launchOptions[0]).toMatchObject({
      headed: false,
      userAgent: config.browser.userAgent,
      viewport: config.browser.viewport,
      timeoutMs: config.browser.timeout,
    });
    expect(launchOptions[0]?.session).toMatch(/^facebook-cli-[A-Za-z0-9]+$/);

    manager.setHeadless(false);
    await manager.close();
    await manager.launch();
    expect(launchOptions[1]?.headed).toBe(true);
    expect(launchOptions[1]?.session).not.toBe(launchOptions[0]?.session);
    await manager.close();
  });

  test('loads canonical cookies without replacing the source file during initialization', async () => {
    const cookies = [{ name: 'session', value: 'old' }];
    await Bun.write(getSessionPath(), JSON.stringify(cookies));
    const before = await Bun.file(getSessionPath()).text();
    let loaded: unknown;
    const adapter = fakeAdapter();
    adapter.setCookies = async (value) => {
      loaded = value;
      return 0;
    };
    const manager = new BrowserManager(() => adapter as AgentBrowserAdapter);

    await manager.launch();

    expect(loaded).toEqual(cookies);
    expect(await Bun.file(getSessionPath()).text()).toBe(before);
    await manager.close();
  });

  test('reports only an aggregate count for partitioned cookies omitted by the adapter', async () => {
    const cookies = [
      { name: 'regular', value: 'regular-value' },
      { name: 'partitioned-secret-name', value: 'partitioned-secret-value', partitionKey: 'https://facebook.com' },
    ];
    await Bun.write(getSessionPath(), JSON.stringify(cookies));
    let received: unknown;
    const adapter = fakeAdapter();
    adapter.setCookies = async (value) => {
      received = value;
      return 1;
    };
    const manager = new BrowserManager(() => adapter as AgentBrowserAdapter);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.join(' '));

    try {
      await manager.launch();
    } finally {
      console.warn = originalWarn;
      await manager.close();
    }

    expect(received).toEqual(cookies);
    expect(warnings.join('\n')).toContain('Omitted 1 partitioned');
    expect(warnings.join('\n')).not.toContain('partitioned-secret-name');
    expect(warnings.join('\n')).not.toContain('partitioned-secret-value');
  });

  test('only exports authenticated cookies on close and writes owner-only storage', async () => {
    const originalCookies = [{ name: 'session', value: 'old' }];
    const cookies = [{ name: 'session', value: 'fresh' }];
    await Bun.write(getSessionPath(), JSON.stringify(originalCookies));
    const adapter = fakeAdapter(cookies);
    const manager = new BrowserManager(() => adapter as AgentBrowserAdapter);

    await manager.launch();
    await manager.close();
    expect(existsSync(getSessionPath())).toBe(true);
    expect(JSON.parse(await Bun.file(getSessionPath()).text())).toEqual(originalCookies);

    await manager.launch();
    manager.markAuthenticated();
    await manager.close();
    expect(JSON.parse(await Bun.file(getSessionPath()).text())).toEqual(cookies);
    expect(statSync(getSessionPath()).mode & 0o777).toBe(0o600);
  });

  test('reuses an active adapter and closes it deterministically', async () => {
    let factoryCount = 0;
    let closeCount = 0;
    const adapter = fakeAdapter();
    adapter.close = async () => { closeCount += 1; };
    const manager = new BrowserManager(() => {
      factoryCount += 1;
      return adapter as AgentBrowserAdapter;
    });

    const first = await manager.launch();
    const second = await manager.launch();
    expect(first).toBe(second);
    await manager.close();
    await manager.close();
    expect(factoryCount).toBe(1);
    expect(closeCount).toBe(1);
    expect(() => manager.getPage()).toThrow('Browser not initialized');
  });

  test('retains the active adapter so a failed close can be retried', async () => {
    let closeCount = 0;
    const adapter = fakeAdapter();
    adapter.close = async () => {
      closeCount += 1;
      if (closeCount === 1) throw new Error('temporary close failure');
    };
    const manager = new BrowserManager(() => adapter as AgentBrowserAdapter);

    await manager.launch();
    manager.markAuthenticated();
    await expect(manager.close()).rejects.toThrow('temporary close failure');
    expect(manager.getPage()).toBe(adapter as AgentBrowserAdapter);
    expect(manager.isAuthenticated()).toBe(true);

    await manager.close();
    expect(closeCount).toBe(2);
    expect(manager.isAuthenticated()).toBe(false);
    expect(() => manager.getPage()).toThrow('Browser not initialized');
  });

  test('propagates headed mode to runtime configuration', () => {
    browserManager.setHeadless(false);
    expect(config.runtime.headless).toBe(false);
    browserManager.setHeadless(true);
    expect(config.runtime.headless).toBe(true);
  });

  test('does not mark an adapter authenticated before AuthManager confirms the page', () => {
    const manager = new BrowserManager(() => fakeAdapter() as AgentBrowserAdapter);
    expect(manager.isAuthenticated()).toBe(false);
    manager.markAuthenticated();
    expect(manager.isAuthenticated()).toBe(true);
    manager.clearAuthenticated();
    expect(manager.isAuthenticated()).toBe(false);
  });

  test('applies slow motion and requested pacing unless delays are disabled', async () => {
    const timeoutSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void) => {
      callback();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    const manager = new BrowserManager(() => fakeAdapter() as AgentBrowserAdapter);

    try {
      config.runtime.disableDelays = false;
      config.facebook.slowMo = 40;
      await manager.humanDelay(15);
      expect(timeoutSpy.mock.calls.map((call) => call[1])).toEqual([40, 15]);

      timeoutSpy.mockClear();
      config.runtime.disableDelays = true;
      await manager.humanDelay(15);
      expect(timeoutSpy).not.toHaveBeenCalled();
    } finally {
      timeoutSpy.mockRestore();
    }
  });
});

describe('credential validation', () => {
  test('requires both Facebook credentials before launching a browser', async () => {
    const originalEmail = config.facebook.email;
    const originalPassword = config.facebook.password;
    config.facebook.email = '';
    config.facebook.password = '';

    await expect(new AuthManager().ensureLoggedIn()).rejects.toThrow(
      'FACEBOOK_EMAIL and FACEBOOK_PASSWORD must be set',
    );

    config.facebook.email = originalEmail;
    config.facebook.password = originalPassword;
  });
});

const hasCredentials = Boolean(config.facebook.email && config.facebook.password);
const credentialedTest = hasCredentials ? test : test.skip;
const skipReason = hasCredentials ? '' : ' [skipped: FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent]';

credentialedTest(`authenticates with configured credentials${skipReason}`, async () => {
  const originalSessionDir = config.facebook.sessionDir;
  const temporarySessionRoot = mkdtempSync(join(tmpdir(), 'facebook-cli-auth-live-'));
  config.facebook.sessionDir = join(temporarySessionRoot, 'sessions');

  try {
    await browserManager.close();
    const manager = new AuthManager();
    await manager.ensureLoggedIn();
    expect(manager.isAuthenticated()).toBe(true);
  } finally {
    try {
      await browserManager.close();
    } finally {
      config.facebook.sessionDir = originalSessionDir;
      rmSync(temporarySessionRoot, { recursive: true, force: true });
    }
  }
}, 120000);
