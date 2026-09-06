import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { AgentBrowserAdapter } from './agent-browser';
import { marketplaceManager, MarketplaceManager } from './marketplace';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';
import { authManager, type AuthManager } from './auth';
import { config } from '../config';

type SearchSnapshot = {
  href: string;
  text: string;
  imgAlt?: string | null;
  ariaLabel?: string | null;
};

class FakeMarketplacePage {
  readonly navigatedTo: string[] = [];
  readonly selectedRadius: string[] = [];
  readonly filled: Record<string, string> = {};
  readonly clicked: string[] = [];
  readonly evaluated: string[] = [];
  locationValue = '';

  constructor(
    private readonly searchSnapshots: SearchSnapshot[] = [],
    private readonly details: unknown = undefined,
    private readonly hasResults = true,
  ) {}

  async navigate(url: string): Promise<void> {
    this.navigatedTo.push(url);
  }

  async waitForSelector(selector: string): Promise<void> {
    if (selector.includes('/marketplace/item/') && !this.hasResults) throw new Error('no results');
  }

  async getCount(selector: string): Promise<number> {
    if (selector === 'h1' || selector.includes('[role="main"], div[role="dialog"]')) return this.details === undefined ? 0 : 1;
    if (selector.includes('/marketplace/item/') || selector === '[role="main"]') return this.hasResults ? 1 : 0;
    if (selector.includes('[role="option"]') || selector.includes('ul li')) return 1;
    if (selector.includes('select')) return 1;
    return 0;
  }

  async evaluate<T>(expression: string): Promise<T> {
    this.evaluated.push(expression);
    if (expression.includes('imgAlt')) return this.searchSnapshots as T;
    if (expression.includes('?.value')) return this.locationValue as T;
    if (expression.includes('const main')) return this.details as T;
    return true as T;
  }

  async fill(selector: string, value: string): Promise<void> {
    this.filled[selector] = value;
    if (selector.includes('input[role="combobox"]')) this.locationValue = value;
  }

  async click(selector: string): Promise<void> {
    this.clicked.push(selector);
  }

  async select(_selector: string, value: string): Promise<void> {
    this.selectedRadius.push(value);
  }
}

function pageAsBrowserPage(page: FakeMarketplacePage): BrowserPage {
  return page as unknown as BrowserPage;
}

function stubManagers(page: BrowserPage) {
  const original = {
    ensureLoggedIn: authManager.ensureLoggedIn,
    getPage: browserManager.getPage,
    humanScroll: browserManager.humanScroll,
  };

  Object.assign(authManager, { ensureLoggedIn: async () => undefined });
  Object.assign(browserManager, {
    getPage: () => page,
    humanScroll: async () => undefined,
  });

  return () => {
    Object.assign(authManager, { ensureLoggedIn: original.ensureLoggedIn });
    Object.assign(browserManager, { getPage: original.getPage, humanScroll: original.humanScroll });
  };
}

beforeEach(() => {
  config.runtime.disableDelays = true;
  config.delays.min = 0;
  config.delays.max = 0;
});

afterEach(() => {
  config.runtime.disableDelays = false;
});

describe('MarketplaceManager with adapter-shaped page doubles', () => {
  test('navigates, applies location and radius, parses cards, normalizes missing fields, and removes duplicates', async () => {
    const page = new FakeMarketplacePage([
      { href: '/marketplace/item/101?ref=search', text: '1 250 € Vintage Bike San Francisco, CA', imgAlt: 'Vintage Bike dans San Francisco, CA' },
      { href: '/marketplace/item/102', text: '75 € Oakland, CA', imgAlt: ' dans Oakland, CA' },
      { href: '/marketplace/item/101', text: '1 250 € Vintage Bike San Francisco, CA', imgAlt: 'Vintage Bike dans San Francisco, CA' },
      { href: '/marketplace/item/not-a-number', text: 'bad card' },
    ]);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      const now = new Date('2026-09-05T12:00:00.000Z');
      const listings = await new MarketplaceManager(browserManager, authManager, () => now).search({
        query: 'vintage bike & helmet',
        location: 'San Francisco, CA',
        radius: 25,
        limit: 5,
      });

      expect(page.navigatedTo).toEqual(['https://www.facebook.com/marketplace/search/?query=vintage%20bike%20%26%20helmet']);
      expect(page.filled).toMatchObject({ 'div[role="dialog"] input[role="combobox"]': 'San Francisco, CA' });
      expect(page.selectedRadius).toEqual(['25']);
      expect(listings).toHaveLength(2);
      expect(listings[0]).toMatchObject({ id: '101', title: 'Vintage Bike', price: 1250, location: 'San Francisco, CA', url: 'https://facebook.com/marketplace/item/101', postedAt: now });
      expect(listings[1]).toMatchObject({ id: '102', title: null, price: 75, location: 'Oakland, CA' });
    } finally {
      restore();
    }
  });

  test('applies price filters and ignores malformed page data', async () => {
    const page = new FakeMarketplacePage([
      { href: '/marketplace/item/1', text: '$125 Desk Oakland, CA', ariaLabel: 'Desk dans Oakland, CA' },
      { href: '/marketplace/item/2', text: 'not-a-price Desk Oakland, CA' },
      { href: '', text: 'invalid href' },
    ]);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      const listings = await new MarketplaceManager().search({ query: 'desk', minPrice: 100, maxPrice: 200 });
      expect(listings).toHaveLength(1);
      expect(listings[0]).toMatchObject({ id: '1', price: 125 });
    } finally {
      restore();
    }
  });

  test('returns an empty array when the bounded results wait fails', async () => {
    const page = new FakeMarketplacePage([], undefined, false);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().search({ query: 'no such item' })).resolves.toEqual([]);
    } finally {
      restore();
    }
  });

  test('rejects a malformed search evaluation instead of silently returning data', async () => {
    const page = new FakeMarketplacePage();
    page.evaluate = async <T>() => ({ malformed: true } as T);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().search({ query: 'malformed' })).rejects.toThrow('non-array result');
    } finally {
      restore();
    }
  });

  test('maps listing details and returns null when page content is absent', async () => {
    const details = {
      title: 'Oak Table',
      price: '300',
      currency: 'EUR',
      location: 'Oakland, CA',
      description: 'Solid oak table in good condition.',
      images: ['https://example.com/table.jpg', '', 42],
      seller: { id: 'seller-1', name: 'Alex' },
    };
    const page = new FakeMarketplacePage([], details);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      const listing = await new MarketplaceManager(browserManager, authManager, () => new Date('2026-09-05T12:00:00.000Z')).getListing('777');
      expect(listing).toMatchObject({ id: '777', ...details, price: 300, images: ['https://example.com/table.jpg'] });
      expect(listing?.url).toBe('https://www.facebook.com/marketplace/item/777');

      const emptyPage = new FakeMarketplacePage();
      const restoreEmpty = stubManagers(pageAsBrowserPage(emptyPage));
      try {
        await expect(new MarketplaceManager().getListing('missing')).resolves.toBeNull();
      } finally {
        restoreEmpty();
      }
    } finally {
      restore();
    }
  });

  test('rejects a malformed listing evaluation instead of fabricating details', async () => {
    const page = new FakeMarketplacePage([], 'malformed details');
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().getListing('bad-details')).rejects.toThrow('non-object result');
    } finally {
      restore();
    }
  });
});

test('extracts a local HTML fixture through the real agent-browser adapter', async () => {
  const html = `<!doctype html><main role="main">
    <a href="/marketplace/item/901"><img alt="Desk dans Oakland, CA">125 EUR Desk Oakland, CA</a>
    <a href="/marketplace/item/902">not-a-price Chair Oakland, CA</a>
    <a href="/marketplace/item/not-a-number">invalid href</a>
  </main>`;
  const fixtureUrl = `data:text/html,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  let scrollCount = 0;
  const fixtureBrowser = {
    getPage: () => fixturePage,
    humanScroll: async () => {
      scrollCount += 1;
      await adapter.evaluate('window.scrollBy(0, 100)');
    },
  } as unknown as BrowserManager;
  const fixtureAuth = { ensureLoggedIn: async () => undefined } as unknown as AuthManager;

  try {
    const listings = await new MarketplaceManager(fixtureBrowser, fixtureAuth).search({ query: 'ignored', minPrice: 100, maxPrice: 200, limit: 2 });
    expect(scrollCount).toBe(3);
    expect(listings).toHaveLength(1);
    expect(listings[0]).toMatchObject({ id: '901', title: 'Desk', price: 125, location: 'Oakland, CA' });
  } finally {
    await adapter.close();
  }
}, 120000);

test('maps a local listing-details fixture through the real agent-browser adapter', async () => {
  const html = `<!doctype html><main role="main">
    <h1>Oak Table</h1>
    <a href="/marketplace/ Oakland, CA">Oakland, CA</a>
    <a href="/marketplace/profile/42">Alex Seller</a>
    <p>Solid oak table in excellent condition with a durable finish.</p>
    <img src="https://example.com/table.jpg">
    <div>300 EUR</div>
  </main>`;
  const fixtureUrl = `data:text/html,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `details-fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  const fixtureBrowser = { getPage: () => fixturePage } as unknown as BrowserManager;
  const fixtureAuth = { ensureLoggedIn: async () => undefined } as unknown as AuthManager;

  try {
    const listing = await new MarketplaceManager(fixtureBrowser, fixtureAuth).getListing('777');
    expect(listing).toMatchObject({ id: '777', title: 'Oak Table', price: 300, seller: { id: '42', name: 'Alex Seller' } });
  } finally {
    await adapter.close();
  }
}, 120000);

describe('MarketplaceManager live coverage', () => {
  const hasCredentials = Boolean(config.facebook.email && config.facebook.password);
  const credentialedTest = hasCredentials ? test : test.skip;
  const skipReason = hasCredentials ? '' : ' [skipped: FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent]';

  credentialedTest(`searches Facebook Marketplace${skipReason}`, async () => {
    const listings = await marketplaceManager.search({ query: 'laptop', limit: 5 });
    expect(Array.isArray(listings)).toBe(true);
  }, 120000);

  credentialedTest(`gets Facebook Marketplace listing details${skipReason}`, async () => {
    const listings = await marketplaceManager.search({ query: 'furniture', limit: 1 });
    expect(listings.length).toBeGreaterThan(0);
    const details = await marketplaceManager.getListing(listings[0]!.id);
    expect(details).toMatchObject({ id: listings[0]!.id });
  }, 120000);

  credentialedTest(`handles an empty Facebook Marketplace result${skipReason}`, async () => {
    await expect(marketplaceManager.search({ query: 'xyznonexistent12345', limit: 5 })).resolves.toEqual([]);
  }, 120000);
});
