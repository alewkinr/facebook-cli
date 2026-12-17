import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { config } from '../config';
import { AgentBrowserAdapter, type AgentBrowserLaunchOptions } from './agent-browser';
import { BrowserManager, browserManager } from './browser';

const chrome = { executable: '/test/Google Chrome', profile: '/test/profile' };
function fakeAdapter() {
  return {
    launch: async () => {},
    close: async () => {},
    evaluate: async () => undefined as never,
  };
}

describe('BrowserManager', () => {
  const originalDisableDelays = config.runtime.disableDelays;
  const originalSlowMo = config.facebook.slowMo;
  const originalMinimumDelay = config.delays.min;
  const originalMaximumDelay = config.delays.max;

  beforeEach(() => {
    config.runtime.disableDelays = true;
  });

  afterEach(() => {
    config.runtime.disableDelays = originalDisableDelays;
    config.facebook.slowMo = originalSlowMo;
    config.delays.min = originalMinimumDelay;
    config.delays.max = originalMaximumDelay;
  });

  afterAll(async () => {
    config.runtime.disableDelays = originalDisableDelays;
    await browserManager.close();
  });

  test('starts a unique headed or headless adapter with explicit browser settings', async () => {
    const launchOptions: AgentBrowserLaunchOptions[] = [];
    const adapter = fakeAdapter();
    const manager = new BrowserManager((options) => {
      launchOptions.push(options);
      return adapter as unknown as AgentBrowserAdapter;
    }, () => chrome);

    await manager.launch();
    expect(launchOptions).toHaveLength(1);
    expect(launchOptions[0]).toMatchObject({
      headed: false,
      chrome,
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

  test('reuses an active adapter and closes it deterministically', async () => {
    let factoryCount = 0;
    let closeCount = 0;
    const adapter = fakeAdapter();
    adapter.close = async () => { closeCount += 1; };
    const manager = new BrowserManager(() => {
      factoryCount += 1;
      return adapter as unknown as AgentBrowserAdapter;
    }, () => chrome);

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
    const manager = new BrowserManager(() => adapter as unknown as AgentBrowserAdapter, () => chrome);

    await manager.launch();
    manager.markAuthenticated();
    await expect(manager.close()).rejects.toThrow('temporary close failure');
    expect(manager.getPage()).toBe(adapter as unknown as AgentBrowserAdapter);
    expect(manager.isAuthenticated()).toBe(true);

    await manager.close();
    expect(closeCount).toBe(2);
    expect(manager.isAuthenticated()).toBe(false);
    expect(() => manager.getPage()).toThrow('Browser not initialized');
  });

  test('headed mode belongs to its manager, not shared module state', async () => {
    const headed: (boolean | undefined)[] = [];
    const factory = (options: AgentBrowserLaunchOptions) => {
      headed.push(options.headed);
      return fakeAdapter() as unknown as AgentBrowserAdapter;
    };
    const visible = new BrowserManager(factory, () => chrome);
    const hidden = new BrowserManager(factory, () => chrome);
    visible.setHeadless(false);
    await visible.launch();
    await hidden.launch();
    expect(headed).toEqual([true, false]);
  });

  test('does not mark an adapter authenticated before AuthManager confirms the page', () => {
    const manager = new BrowserManager(() => fakeAdapter() as unknown as AgentBrowserAdapter, () => chrome);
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
    const manager = new BrowserManager(() => fakeAdapter() as unknown as AgentBrowserAdapter, () => chrome);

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
