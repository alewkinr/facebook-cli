import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { config } from '../config';
import { AuthManager } from './auth';
import { BrowserManager, type BrowserPage } from './browser';

type Outcome = 'authenticated' | 'checkpoint' | 'failed' | 'missing-form';

class FakeLoginPage {
  readonly filled: Record<string, string> = {};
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

    this.urlValue = this.outcome === 'authenticated' && !this.startsAtLogin
      ? 'https://facebook.com/'
      : 'https://facebook.com/login';
  }

  async getUrl(): Promise<string> {
    return this.urlValue;
  }

  async getCount(selector: string): Promise<number> {
    if (selector === '#email' || selector === '#pass') {
      return this.outcome === 'missing-form' ? 0 : this.urlValue.includes('/login') ? 1 : 0;
    }
    if (selector.includes('[role="navigation"]') || selector.includes('[role="main"]')) {
      return this.outcome === 'authenticated' && !this.urlValue.includes('/login') ? 1 : 0;
    }
    return selector === 'button[name="login"]' && this.urlValue.includes('/login') ? 1 : 0;
  }

  async fill(selector: string, value: string): Promise<void> {
    this.filled[selector] = value;
  }

  async click(selector: string): Promise<void> {
    this.clicked.push(selector);
    if (selector !== 'button[name="login"]') return;
    this.urlValue = this.outcome === 'authenticated'
      ? 'https://facebook.com/'
      : this.outcome === 'checkpoint'
        ? 'https://facebook.com/checkpoint/challenge'
        : 'https://facebook.com/login';
  }

  async humanDelay(): Promise<void> {}
  async setCookies(): Promise<number> { return 0; }
  async getCookies(): Promise<unknown[]> { return []; }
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
}

const originalCredentials = {
  email: config.facebook.email,
  password: config.facebook.password,
};

beforeEach(() => {
  config.runtime.disableDelays = true;
  config.facebook.email = 'test@example.invalid';
  config.facebook.password = 'test-password';
});

afterEach(() => {
  config.facebook.email = originalCredentials.email;
  config.facebook.password = originalCredentials.password;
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
    expect(page.filled).toEqual({ '#email': config.facebook.email, '#pass': config.facebook.password });
    expect(page.clicked).toEqual(['button[name="login"]']);
  });

  test('rejects checkpoint challenges without marking the session authenticated', async () => {
    const page = new FakeLoginPage('checkpoint', true);
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);

    await expect(manager.ensureLoggedIn()).rejects.toThrow('2FA or security check required');
    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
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

  test('clears the authenticated marker on logout', async () => {
    const page = new FakeLoginPage('authenticated');
    const browser = new FakeBrowser(page);
    const manager = new AuthManager(browser as unknown as BrowserManager, 5);
    await manager.ensureLoggedIn();

    await manager.logout();

    expect(manager.isAuthenticated()).toBe(false);
    expect(browser.authenticated).toBe(false);
  });
});
