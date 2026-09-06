import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { marketplaceManager, MarketplaceManager } from './marketplace';
import { browserManager } from './browser';
import { authManager } from './auth';
import { config } from '../config';

type LocatorOptions = {
  count?: number;
  visible?: boolean;
  text?: string;
  attributes?: Record<string, string | undefined>;
  value?: string;
  onClick?: () => void;
  onFill?: (value: string) => void;
  onSelect?: (value: string) => void;
};

class FakeLocator {
  constructor(private readonly options: LocatorOptions = {}) {}

  first(): FakeLocator {
    return this;
  }

  filter(): FakeLocator {
    return this;
  }

  locator(selector: string): FakeLocator {
    if (selector === 'img') {
      return new FakeLocator(this.options.attributes?.alt ? {
        count: 1,
        attributes: { alt: this.options.attributes.alt },
      } : {});
    }
    if (selector === 'input[role="combobox"]') {
      return new FakeLocator(this.options);
    }
    if (selector === 'select') {
      return new FakeLocator({ count: this.options.attributes?.radiusSelect === 'true' ? 1 : 0 });
    }
    if (selector === 'button[role="combobox"]') {
      return new FakeLocator({ count: 0 });
    }
    if (selector === 'ul li') {
      return new FakeLocator({ count: 1, visible: true, onClick: this.options.onClick });
    }
    return new FakeLocator();
  }

  async all(): Promise<FakeLocator[]> {
    return [];
  }

  async count(): Promise<number> {
    return this.options.count ?? 0;
  }

  async getAttribute(name: string): Promise<string | null> {
    return this.options.attributes?.[name] ?? null;
  }

  async textContent(): Promise<string | null> {
    return this.options.text ?? null;
  }

  async isVisible(): Promise<boolean> {
    return this.options.visible ?? false;
  }

  async click(): Promise<void> {
    this.options.onClick?.();
  }

  async fill(value: string): Promise<void> {
    this.options.value = value;
    this.options.onFill?.(value);
  }

  async inputValue(): Promise<string> {
    return this.options.value ?? '';
  }

  async selectOption(value: string): Promise<void> {
    this.options.value = value;
    this.options.onSelect?.(value);
  }

  async waitFor(): Promise<void> {}
}

type ListingLink = {
  href: string;
  text: string;
  alt?: string;
};

class FakeMarketplacePage {
  readonly navigatedTo: string[] = [];
  readonly selectedRadius: string[] = [];
  locationValue = '';

  constructor(
    private readonly links: ListingLink[] = [],
    private readonly details?: Record<string, unknown>,
    private readonly hasResults = true,
  ) {}

  async goto(url: string): Promise<void> {
    this.navigatedTo.push(url);
  }

  url(): string {
    return this.navigatedTo.at(-1) ?? 'about:blank';
  }

  async waitForSelector(selector: string): Promise<void> {
    if (selector.includes('/marketplace/item/') && !this.hasResults) {
      throw new Error('no results');
    }
  }

  locator(selector: string): FakeLocator {
    if (selector === 'a[href*="/marketplace/item/"]') {
      const links = this.links.map((link) => new FakeLocator({
        count: 1,
        text: link.text,
        attributes: { href: link.href, alt: link.alt },
      }));
      const collection = new FakeLocator({ count: links.length });
      collection.all = async () => links;
      return collection;
    }

    if (selector === '[role="main"] a[href*="/marketplace/item/"]') {
      return new FakeLocator({ count: this.hasResults ? 1 : 0 });
    }

    if (selector === 'h1') {
      return new FakeLocator({ count: this.details ? 1 : 0 });
    }

    if (selector === '[role="main"], div[role="dialog"]') {
      return new FakeLocator({ count: this.details ? 1 : 0 });
    }

    if (selector === 'div[role="dialog"]:has(h2:has-text("Changer le lieu"))') {
      const dialog = new FakeLocator({ count: 1 });
      dialog.locator = (nestedSelector: string) => {
        if (nestedSelector === 'input[role="combobox"]') {
          return new FakeLocator({
            count: 1,
            value: this.locationValue,
            onFill: (value) => { this.locationValue = value; },
          });
        }
        if (nestedSelector === 'select') {
          return new FakeLocator({
            count: 1,
            attributes: { radiusSelect: 'true' },
            onSelect: (value) => { this.selectedRadius.push(value); },
          });
        }
        return new FakeLocator({ count: 0 });
      };
      return dialog;
    }

    if (selector === '[role="option"]') {
      return new FakeLocator({ count: 1, visible: true });
    }

    return new FakeLocator();
  }

  getByRole(role: string, options?: { name?: RegExp }): FakeLocator {
    if (role !== 'button') return new FakeLocator();
    const name = options?.name?.source ?? '';
    if (name.includes('Appliquer|Apply')) return new FakeLocator({ count: 1 });
    return new FakeLocator({ count: 1, visible: true });
  }

  async evaluate(): Promise<unknown> { return undefined; }
}

beforeEach(() => {
  config.runtime.disableDelays = true;
  config.delays.min = 0;
  config.delays.max = 0;
});

function stubManagers(page: FakeMarketplacePage) {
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
    Object.assign(authManager, original);
    Object.assign(browserManager, { getPage: original.getPage, humanScroll: original.humanScroll });
  };
}

describe('MarketplaceManager with deterministic page and locator doubles', () => {
  test('navigates, applies location and radius, parses cards, normalizes fields, and removes duplicates', async () => {
    const page = new FakeMarketplacePage([
      {
        href: '/marketplace/item/101?ref=search',
        text: '1 250 € Vintage Bike San Francisco, CA',
        alt: 'Vintage Bike dans San Francisco, CA',
      },
      {
        href: '/marketplace/item/102',
        text: '75 € Oakland, CA',
        alt: ' dans Oakland, CA',
      },
      {
        href: '/marketplace/item/101',
        text: '1 250 € Vintage Bike San Francisco, CA',
        alt: 'Vintage Bike dans San Francisco, CA',
      },
    ]);
    const restore = stubManagers(page);

    try {
      const listings = await new MarketplaceManager().search({
        query: 'vintage bike & helmet',
        location: 'San Francisco, CA',
        radius: 25,
        limit: 5,
      });

      expect(page.navigatedTo).toEqual([
        'https://www.facebook.com/marketplace/search/?query=vintage%20bike%20%26%20helmet',
      ]);
      expect(page.locationValue).toBe('San Francisco, CA');
      expect(page.selectedRadius).toEqual(['25']);
      expect(listings).toHaveLength(2);
      expect(listings[0]).toMatchObject({
        id: '101',
        title: 'Vintage Bike',
        price: 1250,
        location: 'San Francisco, CA',
        url: 'https://facebook.com/marketplace/item/101',
      });
      expect(listings[1]).toMatchObject({
        id: '102',
        title: null,
        price: 75,
        location: 'Oakland, CA',
      });
    } finally {
      restore();
    }
  });

  test('returns an empty array when the results selector times out', async () => {
    const page = new FakeMarketplacePage([], undefined, false);
    const restore = stubManagers(page);

    try {
      await expect(new MarketplaceManager().search({ query: 'no such item' })).resolves.toEqual([]);
    } finally {
      restore();
    }
  });

  test('maps listing details and returns null when page content is absent', async () => {
    const details = {
      title: 'Oak Table',
      price: 300,
      currency: 'EUR',
      location: 'Oakland, CA',
      description: 'Solid oak table in good condition.',
      images: ['https://example.com/table.jpg'],
      seller: { id: 'seller-1', name: 'Alex' },
    };
    const page = new FakeMarketplacePage([], details);
    page.evaluate = async () => details;
    const restore = stubManagers(page);

    try {
      const listing = await new MarketplaceManager().getListing('777');
      expect(listing).toMatchObject({ id: '777', ...details });
      expect(listing?.url).toBe('https://www.facebook.com/marketplace/item/777');

      const emptyPage = new FakeMarketplacePage();
      const restoreEmpty = stubManagers(emptyPage);
      try {
        await expect(new MarketplaceManager().getListing('missing')).resolves.toBeNull();
      } finally {
        restoreEmpty();
      }
    } finally {
      restore();
    }
  });
});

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
