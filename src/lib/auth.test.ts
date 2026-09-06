import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { AuthManager } from './auth';
import { browserManager } from './browser';
import { config } from '../config';

type LocatorState = {
  count?: number;
  visible?: boolean;
  value?: string;
  onClick?: () => void;
};

class FakeLocator {
  constructor(private readonly state: LocatorState = {}) {}

  first(): FakeLocator {
    return this;
  }

  async count(): Promise<number> {
    return this.state.count ?? 0;
  }

  async isVisible(): Promise<boolean> {
    return this.state.visible ?? false;
  }

  async fill(value: string): Promise<void> {
    this.state.value = value;
  }

  async inputValue(): Promise<string> {
    return this.state.value ?? '';
  }

  async click(): Promise<void> {
    this.state.onClick?.();
  }
}

class FakeLoginPage {
  urlValue = 'https://facebook.com/';
  readonly filled: Record<string, string> = {};
  readonly clicked: string[] = [];

  constructor(
    private readonly outcome: 'authenticated' | 'checkpoint' | 'failed',
    private readonly startsAtLogin = false,
  ) {}

  async goto(url: string): Promise<void> {
    if (url.endsWith('/login')) {
      this.urlValue = 'https://facebook.com/login';
      return;
    }

    this.urlValue = this.outcome === 'authenticated' && !this.startsAtLogin
      ? 'https://facebook.com/'
      : 'https://facebook.com/login';
  }

  url(): string {
    return this.urlValue;
  }

  locator(selector: string): FakeLocator {
    if (selector === '#email') {
      return new FakeLocator({
        count: 1,
        onClick: () => undefined,
      });
    }

    if (selector === '#pass') {
      return new FakeLocator({ count: 1 });
    }

    if (selector.includes('[role="navigation"]') || selector.includes('[role="main"]')) {
      return new FakeLocator({ count: this.outcome === 'authenticated' && !this.urlValue.includes('login') ? 1 : 0 });
    }

    if (selector === 'button[name="login"]') {
      return new FakeLocator({
        count: 1,
        onClick: () => {
          this.clicked.push(selector);
          this.urlValue = this.outcome === 'authenticated'
            ? 'https://facebook.com/'
            : this.outcome === 'checkpoint'
              ? 'https://facebook.com/checkpoint/challenge'
              : 'https://facebook.com/login';
        },
      });
    }

    return new FakeLocator();
  }

  async fill(selector: string, value: string): Promise<void> {
    this.filled[selector] = value;
  }

  async click(selector: string): Promise<void> {
    this.locator(selector).click();
  }

  async waitForURL(pattern: RegExp): Promise<void> {
    if (!pattern.test(this.urlValue)) {
      throw new Error(`URL did not match ${pattern}`);
    }
  }
}

const originalCredentials = {
  email: config.facebook.email,
  password: config.facebook.password,
};

beforeEach(() => {
  config.runtime.disableDelays = true;
  config.delays.min = 0;
  config.delays.max = 0;
  config.facebook.email = 'test@example.invalid';
  config.facebook.password = 'test-password';
});

afterEach(() => {
  config.facebook.email = originalCredentials.email;
  config.facebook.password = originalCredentials.password;
});

function stubBrowser(page: FakeLoginPage, saveCookies: () => Promise<void>) {
  const original = {
    launch: browserManager.launch,
    getPage: browserManager.getPage,
    saveCookies: browserManager.saveCookies,
  };

  Object.assign(browserManager, {
    launch: async () => page,
    getPage: () => page,
    saveCookies,
  });

  return () => Object.assign(browserManager, original);
}

describe('AuthManager with deterministic page doubles', () => {
  test('detects an existing authenticated session from navigation content', async () => {
    config.delays.min = 0;
    config.delays.max = 0;
    const page = new FakeLoginPage('authenticated');
    let saveCount = 0;
    const restore = stubBrowser(page, async () => { saveCount += 1; });

    try {
      const manager = new AuthManager();
      await manager.ensureLoggedIn();

      expect(manager.isAuthenticated()).toBe(true);
      expect(page.clicked).toEqual([]);
      expect(saveCount).toBe(0);
    } finally {
      restore();
    }
  });

  test('completes a successful login and replaces authentication cookies', async () => {
    config.delays.min = 0;
    config.delays.max = 0;
    const page = new FakeLoginPage('authenticated', true);
    let saveCount = 0;
    const restore = stubBrowser(page, async () => { saveCount += 1; });

    try {
      const manager = new AuthManager();
      await manager.ensureLoggedIn();

      expect(manager.isAuthenticated()).toBe(true);
      expect(page.filled).toEqual({ '#email': config.facebook.email, '#pass': config.facebook.password });
      expect(page.clicked).toEqual(['button[name="login"]']);
      expect(saveCount).toBe(1);
    } finally {
      restore();
    }
  });

  test('rejects checkpoint challenges instead of marking the session authenticated', async () => {
    config.delays.min = 0;
    config.delays.max = 0;
    const page = new FakeLoginPage('checkpoint');
    const restore = stubBrowser(page, async () => undefined);

    try {
      const manager = new AuthManager();
      await expect(manager.ensureLoggedIn()).rejects.toThrow('2FA or security check required');
      expect(manager.isAuthenticated()).toBe(false);
    } finally {
      restore();
    }
  });

  test('reports a failed authentication when the login page remains active', async () => {
    config.delays.min = 0;
    config.delays.max = 0;
    const page = new FakeLoginPage('failed');
    const restore = stubBrowser(page, async () => undefined);

    try {
      const manager = new AuthManager();
      await expect(manager.ensureLoggedIn()).rejects.toThrow('Login failed');
      expect(manager.isAuthenticated()).toBe(false);
    } finally {
      restore();
    }
  });

  test('reports a missing login form instead of assuming authentication', async () => {
    config.delays.min = 0;
    config.delays.max = 0;
    const page = new FakeLoginPage('failed');
    const originalLocator = page.locator.bind(page);
    page.locator = (selector: string) => selector === '#email' ? new FakeLocator() : originalLocator(selector);
    const restore = stubBrowser(page, async () => undefined);

    try {
      const manager = new AuthManager();
      await expect(manager.ensureLoggedIn()).rejects.toThrow('Login form not found');
      expect(manager.isAuthenticated()).toBe(false);
    } finally {
      restore();
    }
  });
});
