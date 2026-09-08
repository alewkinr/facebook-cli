import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { config } from '../config';
import { AuthManager } from './auth';
import { BrowserManager, type BrowserPage } from './browser';

type Outcome = 'authenticated' | 'checkpoint' | 'checkpoint-resolved' | 'failed' | 'logged-out-main' | 'missing-form';

class FakeLoginPage {
  readonly filled: Record<string, string> = {};
  readonly sensitiveFills: Array<{ selector: string; sensitive: boolean }> = [];
  readonly clicked: string[] = [];
  private urlValue = 'about:blank';

  constructor(private readonly outcome: Outcome, private readonly startsAtLogin = false) {}

  async launch(): Promise<void> {}
  async close(): Promise<void> {}

  async navigate(url: string): Promise<void> {
    if (url.endsWith('/login')) {
      this.urlValue = 'https://facebook.com/login';
      return;
    }

    this.urlValue = (this.outcome === 'authenticated' && !this.startsAtLogin) || this.outcome === 'logged-out-main'
      ? 'https://facebook.com/'
      : 'https://facebook.com/login';
  }

  async getUrl(): Promise<string> {
    const currentUrl = this.urlValue;
    if (this.outcome === 'checkpoint-resolved' && currentUrl.includes('/checkpoint')) {
      this.urlValue = 'https://facebook.com/';
    }
    return currentUrl;
  }

  async getCount(selector: string): Promise<number> {
    if (selector.includes('form[action*="/login"]')) {
      return this.outcome === 'logged-out-main' || this.urlValue.includes('/login') ? 1 : 0;
    }
    if (selector.includes('input[name="email"]') || selector.includes('input[name="pass"]')) {
      return this.outcome === 'missing-form' ? 0 : this.urlValue.includes('/login') ? 1 : 0;
    }
    if (selector.includes('[role="navigation"]') || selector.includes('[role="main"]')) {
      return (this.outcome === 'authenticated' || this.outcome === 'logged-out-main')
        && !this.urlValue.includes('/login') ? 1 : 0;
    }
    return selector === 'button[name="login"]' && this.urlValue.includes('/login') ? 1 : 0;
  }

  async fill(selector: string, value: string, sensitive = false): Promise<void> {
    this.filled[selector] = value;
    this.sensitiveFills.push({ selector, sensitive });
  }

  async click(selector: string): Promise<void> {
    this.clicked.push(selector);
    if (!selector.includes('button[name="login"]')) return;
    this.urlValue = this.outcome === 'authenticated'
      ? 'https://facebook.com/'
      : this.outcome === 'checkpoint' || this.outcome === 'checkpoint-resolved'
        ? 'https://facebook.com/checkpoint/challenge'
        : 'https://facebook.com/login';
  }

  async humanDelay(): Promise<void> {}
  async setCookies(): Promise<number> { return 0; }
  async getCookies(): Promise<Array<{ name: string; value: string }>> {
    return (this.outcome === 'authenticated' || this.outcome === 'checkpoint-resolved')
      && !this.urlValue.includes('/login') && !this.urlValue.includes('/checkpoint')
      ? [{ name: 'c_user', value: 'test-user' }]
      : [];
  }
  async evaluate<T>(): Promise<T> { return undefined as T; }
}

class FakeBrowser {
  authenticated = false;
  launched = false;

  constructor(readonly page: FakeLoginPage) {}

  async launch(): Promise<BrowserPage> {
    this.launched = true;
    return this.page as unknown as BrowserPage;
  }

  getPage(): BrowserPage {
    return this.page as unknown as BrowserPage;
  }

  async humanDelay(): Promise<void> {}
  markAuthenticated(): void { this.authenticated = true; }
  clearAuthenticated(): void { this.authenticated = false; }
  isAuthenticated(): boolean { return this.authenticated; }
}

const originalCredentials = {
  email: config.facebook.email,
  password: config.facebook.password,
};
const originalDisableDelays = config.runtime.disableDelays;
const originalHeadless = config.runtime.headless;

beforeEach(() => {
  config.runtime.disableDelays = true;
  config.runtime.headless = true;
  config.facebook.email = 'test@example.invalid';
  config.facebook.password = 'test-password';
});

afterEach(() => {
  config.facebook.email = originalCredentials.email;
  config.facebook.password = originalCredentials.password;
  config.runtime.disableDelays = originalDisableDelays;
  config.runtime.headless = originalHeadless;
});

describe('AuthManager with deterministic adapter doubles', () => {
  test('detects an existing authenticated session from bounded content checks', async () => {
    const page = new FakeLoginPage('authenticated');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await manager.ensureLoggedIn();

    expect(manager.isAuthenticated()).toBe(true);
    expect(browser.authenticated).toBe(true);
    expect(page.clicked).toEqual([]);
  });

  test('completes a successful login and marks the browser after confirmation', async () => {
    const page = new FakeLoginPage('authenticated', true);
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await manager.ensureLoggedIn();

    expect(manager.isAuthenticated()).toBe(true);
    expect(browser.authenticated).toBe(true);
    expect(page.filled).toEqual({
      '#email, input[name="email"]': config.facebook.email,
      '#pass, input[name="pass"]': config.facebook.password,
    });
    expect(page.sensitiveFills).toEqual([
      { selector: '#email, input[name="email"]', sensitive: true },
      { selector: '#pass, input[name="pass"]', sensitive: true },
    ]);
    expect(page.clicked).toEqual([
      'button[name="login"], button[type="submit"], [role="button"][aria-label="Log In"], [role="button"][aria-label="Se connecter"]',
    ]);
  });

  test('rejects checkpoint challenges without marking the session authenticated', async () => {
    const page = new FakeLoginPage('checkpoint', true);
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await expect(manager.ensureLoggedIn()).rejects.toThrow('2FA or security check required');
    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
  });

  test('allows a headed checkpoint challenge to resolve within the polling window', async () => {
    config.runtime.headless = false;
    const page = new FakeLoginPage('checkpoint-resolved', true);
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 50);

    await manager.ensureLoggedIn();

    expect(manager.isAuthenticated()).toBe(true);
    expect(browser.authenticated).toBe(true);
  });

  test('reports failed authentication after the bounded polling window', async () => {
    const page = new FakeLoginPage('failed', true);
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 1);

    await expect(manager.ensureLoggedIn()).rejects.toThrow('Login failed');
    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
  });

  test('reports a missing login form instead of assuming authentication', async () => {
    const page = new FakeLoginPage('missing-form');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await expect(manager.ensureLoggedIn()).rejects.toThrow('Login form not found');
    expect(browser.authenticated).toBe(false);
  });

  test('does not authenticate a logged-out landing page with generic main content', async () => {
    const page = new FakeLoginPage('logged-out-main');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await expect(manager.ensureLoggedIn()).rejects.toThrow('Login failed');
    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
  });

  test('clears the authenticated marker on logout', async () => {
    const page = new FakeLoginPage('authenticated');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);
    await manager.ensureLoggedIn();

    await manager.logout();

    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
  });

  test('uses BrowserManager as the single authenticated-session state', async () => {
    const page = new FakeLoginPage('authenticated');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await manager.ensureLoggedIn();
    expect(manager.isAuthenticated()).toBe(true);
    browser.clearAuthenticated();
    expect(manager.isAuthenticated()).toBe(false);
  });
});
