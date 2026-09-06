import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, statSync } from 'node:fs';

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
  const originalSessionDir = config.facebook.sessionDir;

  beforeEach(() => {
    config.runtime.headless = true;
    config.runtime.disableDelays = true;
    ensureSessionDir();
  });

  afterAll(async () => {
    config.runtime.headless = originalHeadless;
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
    const cookies = [{ name: 'session', value: 'fresh' }];
    const adapter = fakeAdapter(cookies);
    const manager = new BrowserManager(() => adapter as AgentBrowserAdapter);

    await manager.launch();
    await manager.close();
    expect(existsSync(getSessionPath())).toBe(true);
    expect(JSON.parse(await Bun.file(getSessionPath()).text())).not.toEqual(cookies);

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
  const manager = new AuthManager();
  await manager.ensureLoggedIn();
  expect(manager.isAuthenticated()).toBe(true);
}, 120000);
