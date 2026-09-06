import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { BrowserManager, browserManager } from './browser';
import { authManager } from './auth';
import { config, ensureSessionDir, getSessionPath } from '../config';
import { existsSync, statSync } from 'fs';

describe('BrowserManager', () => {
  beforeAll(() => {
    ensureSessionDir();
  });

  afterAll(async () => {
    await browserManager.close();
  });

  test('should launch browser', async () => {
    const launchOptions: Record<string, unknown>[] = [];
    const contextOptions: Record<string, unknown>[] = [];
    const page = { context: () => context };
    const context = {
      // The page retains its owning context just like Playwright's Page.
      newPage: async () => page,
      addCookies: async () => undefined,
      cookies: async () => [],
    };
    const manager = new BrowserManager({
      launch: async (options) => {
        launchOptions.push(options as Record<string, unknown>);
        return {
          newContext: async (options: unknown) => {
            contextOptions.push(options as Record<string, unknown>);
            return context;
          },
          close: async () => undefined,
        } as any;
      },
    });

    const launchedPage = await manager.launch();
    expect(launchedPage).toBeDefined();
    expect(manager.getPage()).toBe(launchedPage);
    expect(launchOptions).toEqual([{
      headless: config.runtime.headless,
      slowMo: config.facebook.slowMo,
    }]);
    expect(contextOptions).toEqual([{
      viewport: config.browser.viewport,
      userAgent: config.browser.userAgent,
    }]);
    await manager.close();
  });

  test('should restrict session directory permissions', () => {
    expect(statSync(config.facebook.sessionDir).mode & 0o777).toBe(0o700);
  });

  test('should save and load cookies', async () => {
    const cookies = [{ name: 'session', value: 'fresh' }];
    const context = {
      newPage: async () => ({ context: () => context, goto: async () => undefined }),
      addCookies: async () => undefined,
      cookies: async () => cookies,
    };
    const manager = new BrowserManager({
      launch: async () => ({
        newContext: async () => context,
        close: async () => undefined,
      }) as any,
    });

    await manager.launch();
    await manager.saveCookies();
    
    // Check that cookies file was created
    expect(existsSync(getSessionPath())).toBe(true);
    expect(statSync(getSessionPath()).mode & 0o777).toBe(0o600);
    await manager.close();
  });

  test('should reuse browser instance', async () => {
    const context = {
      newPage: async () => page,
      addCookies: async () => undefined,
      cookies: async () => [],
    };
    const page = { context: () => context };
    const manager = new BrowserManager({
      launch: async () => ({
        newContext: async () => context,
        close: async () => undefined,
      }) as any,
    });
    const page1 = await manager.launch();
    const page2 = await manager.launch();
    expect(page1).toBe(page2);
    await manager.close();
  });

  test('propagates headed mode to runtime configuration', () => {
    browserManager.setHeadless(false);
    expect(config.runtime.headless).toBe(false);

    browserManager.setHeadless(true);
    expect(config.runtime.headless).toBe(true);
  });

  test('closes the browser once and clears its page deterministically', async () => {
    const manager = new BrowserManager();
    let saveCount = 0;
    let closeCount = 0;
    Object.assign(manager, {
      page: {},
      browser: { close: async () => { closeCount += 1; } },
      saveCookies: async () => { saveCount += 1; },
    });

    await manager.close();
    await manager.close();

    expect(saveCount).toBe(1);
    expect(closeCount).toBe(1);
    expect(() => manager.getPage()).toThrow('Browser not initialized');
  });
});

describe('AuthManager', () => {
  beforeAll(() => {
    ensureSessionDir();
  });

  afterAll(async () => {
    await browserManager.close();
  });

  test('should throw error if credentials not configured', async () => {
    // Temporarily clear credentials
    const originalEmail = config.facebook.email;
    const originalPassword = config.facebook.password;
    
    (config.facebook as any).email = '';
    (config.facebook as any).password = '';
    
    await expect(authManager.ensureLoggedIn()).rejects.toThrow('FACEBOOK_EMAIL and FACEBOOK_PASSWORD must be set');
    
    // Restore credentials
    (config.facebook as any).email = originalEmail;
    (config.facebook as any).password = originalPassword;
  });

  const hasCredentials = Boolean(config.facebook.email && config.facebook.password);
  const credentialedTest = hasCredentials ? test : test.skip;
  const skipReason = hasCredentials ? '' : ' [skipped: FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent]';

  credentialedTest(`should authenticate with configured credentials${skipReason}`, async () => {
    await authManager.ensureLoggedIn();
    expect(authManager.isAuthenticated()).toBe(true);
  }, 120000);
});
