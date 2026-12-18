import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { AgentBrowserAdapter } from './agent-browser';
import { cardCoverage, marketplaceManager, MarketplaceManager, SCAN_BUDGET, titleHasWord } from './marketplace';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';
import { authManager, type AuthManager } from './auth';
import { config } from '../config';

type SearchSnapshot = {
  href: string;
  text: string;
  imgAlt?: string | null;
  imgSrc?: unknown;
  ariaLabel?: string | null;
  parts?: string[];
};

class FakeMarketplacePage {
  readonly navigatedTo: string[] = [];
  readonly selectedRadius: string[] = [];
  readonly filled: Record<string, string> = {};
  readonly clicked: string[] = [];
  readonly focused: string[] = [];
  readonly pressed: string[] = [];
  readonly evaluated: string[] = [];
  locationValue = '';
  /** Whether Apply changes the page's location label and closes the dialog. */
  locationApplies = true;
  currentUrl = 'about:blank';
  navigationError = false;

  constructor(
    private readonly searchSnapshots: SearchSnapshot[] = [],
    private readonly details: unknown = undefined,
    private readonly hasResults = true,
    private readonly radiusControl: 'select' | 'button' | 'none' = 'select',
    private readonly explicitlyEmpty = false,
    private readonly hasSuggestions = true,
    private readonly hasRadiusOption = true,
  ) {}

  async navigate(url: string): Promise<void> {
    this.navigatedTo.push(url);
    if (this.navigationError) throw new Error('navigation failed');
    this.currentUrl = url;
  }

  async getUrl(): Promise<string> {
    return this.currentUrl;
  }

  async waitForSelector(selector: string): Promise<void> {
    if (selector.includes('/marketplace/item/') && !this.hasResults) throw new Error('no results');
  }

  async getCount(selector: string): Promise<number> {
    if (selector === 'h1' || selector.includes('[role="main"], div[role="dialog"]')) return this.details === undefined ? 0 : 1;
    if (selector.includes('/marketplace/item/') || selector === '[role="main"]') return this.hasResults ? 1 : 0;
    if (selector.includes('[role="option"]') || selector.includes('ul li')) return this.hasSuggestions ? 1 : 0;
    if (selector.includes('select')) return this.radiusControl === 'select' ? 1 : 0;
    if (selector.includes('[role="combobox"]:not(input)')) return this.radiusControl === 'button' ? 1 : 0;
    if (selector.includes('aria-label="Apply"')) return 1;
    return 0;
  }

  async evaluate<T>(expression: string): Promise<T> {
    this.evaluated.push(expression);
    if (expression.includes('imgAlt')) return this.searchSnapshots as T;
    if (expression.includes('no listings found')) return this.explicitlyEmpty as T;
    if (expression.includes('appliedLocation')) return (this.locationApplies
      ? { appliedLocation: `Location: ${this.locationValue}, Within 20 mi`, dialogOpen: false }
      : { appliedLocation: 'Location: Berkeley, California, Within 20 mi', dialogOpen: true }) as T;
    if (expression.includes('const main')) return this.details as T;
    if (expression.includes('const wanted')) return (this.hasRadiusOption ? 0 : -1) as T;
    if (expression.includes('const element = document.querySelector')) return this.hasSuggestions as T;
    return true as T;
  }

  async fill(selector: string, value: string): Promise<void> {
    this.filled[selector] = value;
    if (selector.includes('input[role="combobox"]')) this.locationValue = value;
  }

  async click(selector: string): Promise<void> {
    this.clicked.push(selector);
  }

  async focus(selector: string): Promise<void> {
    this.focused.push(selector);
  }

  async press(...keys: string[]): Promise<void> {
    this.pressed.push(...keys);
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
    confirm: authManager.confirm,
    launch: browserManager.launch,
    humanDelay: browserManager.humanDelay,
    humanScroll: browserManager.humanScroll,
  };

  Object.assign(authManager, { confirm: async () => undefined });
  Object.assign(browserManager, {
    launch: async () => page,
    humanDelay: async () => undefined,
    humanScroll: async () => undefined,
  });

  return () => {
    Object.assign(authManager, { confirm: original.confirm });
    Object.assign(browserManager, {
      launch: original.launch,
      humanDelay: original.humanDelay,
      humanScroll: original.humanScroll,
    });
  };
}

const originalDisableDelays = config.runtime.disableDelays;
const originalMinimumDelay = config.delays.min;
const originalMaximumDelay = config.delays.max;

beforeEach(() => {
  config.runtime.disableDelays = true;
});

afterEach(() => {
  config.runtime.disableDelays = originalDisableDelays;
  config.delays.min = originalMinimumDelay;
  config.delays.max = originalMaximumDelay;
});

describe('MarketplaceManager with adapter-shaped page doubles', () => {
  test('navigates, applies location and radius, parses cards, normalizes missing fields, and removes duplicates', async () => {
    const page = new FakeMarketplacePage([
      { href: '/marketplace/item/101?ref=search', text: '1 250 € Vintage Bike San Francisco, CA', imgAlt: 'Vintage Bike dans San Francisco, CA' },
      { href: '/marketplace/item/102', text: '75 € Oakland, CA', imgAlt: ' dans Oakland, CA', ariaLabel: 'Desk dans Oakland, CA' },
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
      expect(Object.values(page.filled)).toContain('San Francisco, CA');
      expect(page.selectedRadius).toEqual(['50']);
      expect(listings).toHaveLength(2);
      expect(listings[0]).toMatchObject({ id: '101', title: 'Vintage Bike', price: 1250, location: 'San Francisco, CA', url: 'https://facebook.com/marketplace/item/101', scrapedAt: now.toISOString() });
      expect(listings[1]).toMatchObject({ id: '102', title: 'Desk', price: 75, currency: 'EUR', location: 'Oakland, CA' });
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
      const listings = await new MarketplaceManager().search({ query: 'desk', minPrice: 125, maxPrice: 125 });
      expect(page.navigatedTo[0]).toContain("minPrice=125&maxPrice=125");
      expect(listings).toHaveLength(1);
      expect(listings[0]).toMatchObject({ id: '1', price: 125, currency: 'USD' });
    } finally {
      restore();
    }
  });

  test('uses the radius button fallback when a select is unavailable', async () => {
    const page = new FakeMarketplacePage([
      { href: '/marketplace/item/1', text: '$125 Desk Oakland, CA', ariaLabel: 'Desk dans Oakland, CA' },
    ], undefined, true, 'button');
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await new MarketplaceManager().search({ query: 'desk', location: 'Oakland, CA', radius: 50 });
      expect(page.focused.some(s => s.endsWith(' [role="combobox"]:not(input)'))).toBe(true);
      expect(page.pressed).toContain('Home');
      expect(page.evaluated.some((expression) => expression.includes('const wantedKm = 80.4672'))).toBe(true);
    } finally {
      restore();
    }
  });

  test('returns an empty array only when the page reports an explicit empty state', async () => {
    const page = new FakeMarketplacePage([], undefined, false, 'select', true);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().search({ query: 'no such item' })).resolves.toEqual([]);
    } finally {
      restore();
    }
  });

  test('propagates a results wait failure when no explicit empty state is present', async () => {
    const page = new FakeMarketplacePage([], undefined, false);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().search({ query: 'unavailable' })).rejects.toThrow('Marketplace layout');
    } finally {
      restore();
    }
  });

  test('fails when a requested location suggestion cannot be selected', async () => {
    const page = new FakeMarketplacePage([], undefined, true, 'select', false, false);
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().search({ query: 'desk', location: 'Oakland, CA' }))
        .rejects.toMatchObject({ code: 'LOCATION', message: 'Failed to set Marketplace location filter' });
    } finally {
      restore();
    }
  });

  test('fails when Marketplace keeps its previous location after Apply', async () => {
    const page = new FakeMarketplacePage([{ href: '/marketplace/item/1', text: '$5' }]);
    page.locationApplies = false;
    const restore = stubManagers(pageAsBrowserPage(page));
    try {
      await expect(new MarketplaceManager().search({ query: 'desk', location: 'Oakland, CA' }))
        .rejects.toMatchObject({ code: 'LOCATION' });
    } finally {
      restore();
    }
  });

  test('fails when a requested radius control or option is unavailable', async () => {
    const missingControl = new FakeMarketplacePage([], undefined, true, 'none');
    const restoreMissingControl = stubManagers(pageAsBrowserPage(missingControl));

    try {
      await expect(new MarketplaceManager().search({ query: 'desk', location: 'Oakland, CA', radius: 25 }))
        .rejects.toThrow('Failed to set Marketplace location filter');
    } finally {
      restoreMissingControl();
    }

    const missingOption = new FakeMarketplacePage([], undefined, true, 'button', false, true, false);
    const restoreMissingOption = stubManagers(pageAsBrowserPage(missingOption));

    try {
      await expect(new MarketplaceManager().search({ query: 'desk', location: 'Oakland, CA', radius: 25 }))
        .rejects.toThrow('Failed to set Marketplace location filter');
    } finally {
      restoreMissingOption();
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
      await expect(new MarketplaceManager().getListing('999')).rejects.toThrow('non-object result');
    } finally {
      restore();
    }
  });

  test('rejects when listing navigation leaves the browser on stale content', async () => {
    const page = new FakeMarketplacePage([], { title: 'Stale Home Content' });
    page.currentUrl = 'https://www.facebook.com/marketplace/item/7778';
    page.navigationError = true;
    const restore = stubManagers(pageAsBrowserPage(page));

    try {
      await expect(new MarketplaceManager().getListing('777')).rejects.toThrow('navigation failed');
      expect(page.evaluated).toEqual([]);
    } finally {
      restore();
    }
  });
});

test('extracts a local HTML fixture through the real agent-browser adapter', async () => {
  const html = `<!doctype html><main role="main">
    <a href="/marketplace/item/901"><img alt="Desk dans Oakland, CA">125 EUR Desk Oakland, CA</a>
    <a href="/marketplace/item/902"><span>Gratuit</span> Chair Oakland, CA</a>
    <a href="/marketplace/item/not-a-number">invalid href</a>
  </main>`;
  const fixtureUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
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
    launch: async () => fixturePage,
    humanDelay: async () => undefined,
    humanScroll: async () => {
      scrollCount += 1;
      await adapter.evaluate('window.scrollBy(0, 100)');
    },
  } as unknown as BrowserManager;
  const fixtureAuth = { confirm: async () => undefined } as unknown as AuthManager;

  try {
    await adapter.launch();
    const listings = await new MarketplaceManager(fixtureBrowser, fixtureAuth).search({ query: 'ignored', minPrice: 100, maxPrice: 200, limit: 2 });
    expect(scrollCount).toBe(2);
    expect(listings).toHaveLength(1);
    expect(listings[0]).toMatchObject({ id: '901', title: 'Desk', price: 125, location: 'Oakland, CA' });
  } finally {
    await adapter.close();
  }
}, 120000);

test('recognizes an explicit empty-result page through the real agent-browser adapter', async () => {
  const html = '<!doctype html><main role="main"><div>Aucune annonce</div></main>';
  let fixtureUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `empty-fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      if (property === 'waitForSelector') {
        return async (selector: string, timeoutMs?: number) => {
          if (selector.includes('/marketplace/item/')) throw new Error('results selector timed out');
          return target.waitForSelector(selector, timeoutMs);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  const fixtureBrowser = {
    launch: async () => fixturePage,
    humanDelay: async () => undefined,
    humanScroll: async () => undefined,
  } as unknown as BrowserManager;
  const fixtureAuth = { confirm: async () => undefined } as unknown as AuthManager;

  try {
    await adapter.launch();
    await expect(new MarketplaceManager(fixtureBrowser, fixtureAuth).search({ query: 'missing' }))
      .resolves.toEqual([]);
    const manager = new MarketplaceManager(fixtureBrowser,fixtureAuth);
    fixtureUrl = 'data:text/html,' + encodeURIComponent('<main role="main"><section>Unknown cards</section></main>');
    await expect(manager.search({query:'missing'})).rejects.toThrow('Marketplace layout');
    fixtureUrl = 'data:text/html,' + encodeURIComponent('<form action="/login"><input name="pass"></form>');
    await expect(manager.search({query:'missing'})).rejects.toThrow('facebook-cli login');
  } finally {
    await adapter.close();
  }
}, 120000);

test('applies location and radius through the real agent-browser adapter', async () => {
  const html = `<!doctype html>
    <script>
      // Like Facebook's dialog, the options react to real keys only; script clicks do nothing.
      function createLocationOption() {
        if (document.querySelector('#location-option')) return;
        const option = document.createElement('li');
        option.id = 'location-option';
        option.setAttribute('role', 'option');
        option.textContent = 'Los Angeles, CA';
        document.querySelector('ul').appendChild(option);
      }
      function placeKey(event) {
        const option = document.querySelector('#location-option');
        if (event.key === 'ArrowDown' && option) option.setAttribute('aria-selected', 'true');
        if (event.key === 'Enter' && option && option.getAttribute('aria-selected') === 'true') {
          event.target.value = 'Los Angeles, California';
          document.body.dataset.suggestion = 'selected';
          option.remove();
        }
      }
      let radiusIndex = -1;
      function radiusKey(event) {
        const options = document.querySelector('#radius-options');
        if (!options.children.length) {
          if (event.key !== 'Enter') return;
          for (const radius of ['500', '50', '20']) {
            const option = document.createElement('div');
            option.dataset.radius = radius;
            option.setAttribute('role', 'option');
            option.textContent = {500: '500 km', 50: '50 kilomètres', 20: '20 miles'}[radius];
            options.appendChild(option);
          }
          return;
        }
        if (event.key === 'Home') radiusIndex = 0;
        if (event.key === 'ArrowDown') radiusIndex += 1;
        if (event.key === 'Enter') {
          document.body.dataset.radius = options.children[radiusIndex].dataset.radius;
          options.replaceChildren();
        }
      }
      function applyLocation() {
        document.body.dataset.applied = document.querySelector('input').value;
        if (document.body.dataset.ignoreApply) return;
        document.querySelector('[aria-label^="Location:"]').setAttribute('aria-label', 'Location: Los Angeles, California, Within 20 mi');
        document.querySelector('[role="dialog"]').remove();
      }
    </script>
    <main role="main">
      <div role="button" aria-label="Location: Berkeley, Within 20 mi">Berkeley · Within 20 mi</div>
      <div role="dialog" aria-label="Change location">
        <input role="combobox" oninput="createLocationOption()" onkeydown="placeKey(event)">
        <ul></ul>
        <label role="combobox" tabindex="0" onkeydown="radiusKey(event)">Radius 20 miles</label>
        <div id="radius-options"></div>
        <div role="button" aria-label="Apply" onclick="applyLocation()">Apply</div>
      </div>
      <meta http-equiv="Content-Security-Policy" content="img-src data:">
      <a href="/marketplace/item/903"><img alt="Desk dans Los Angeles, CA" src="https://scontent.example.fbcdn.net/desk.jpg">125 USD Desk Los Angeles, CA</a>
    </main>`;
  const fixtureUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `location-fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  const fixtureBrowser = {
    launch: async () => fixturePage,
    humanDelay: async () => undefined,
    humanScroll: async () => undefined,
  } as unknown as BrowserManager;
  const fixtureAuth = { confirm: async () => undefined } as unknown as AuthManager;

  try {
    await adapter.launch();
    const listings = await new MarketplaceManager(fixtureBrowser, fixtureAuth).search({
      query: 'ignored',
      location: 'Los Angeles, CA',
      radius: 25,
      limit: 1,
    });
    const state = await adapter.evaluate<{ suggestion: string; radius: string; applied: string }>(
      '({ suggestion: document.body.dataset.suggestion, radius: document.body.dataset.radius, applied: document.body.dataset.applied })',
    );

    // 25 mi is 40.2 km: 20 miles (32.2 km) is nearer than 50 km, so mile labels are understood.
    expect(state).toEqual({ suggestion: 'selected', radius: '20', applied: 'Los Angeles, California' });
    expect(listings).toHaveLength(1);
    expect(listings[0]).toMatchObject({ id: '903', price: 125, currency: 'USD', location: 'Los Angeles, CA',
      images: ['https://scontent.example.fbcdn.net/desk.jpg'] });

    // When Apply leaves the dialog open and the old location in place, the search fails.
    await adapter.navigate(fixtureUrl);
    await adapter.evaluate('document.body.dataset.ignoreApply = "1"');
    const stubborn = new Proxy(fixturePage, { get(target, key) {
      return key === 'navigate' ? async () => {} : Reflect.get(target, key);
    }});
    fixtureBrowser.launch = async () => stubborn;
    await expect(new MarketplaceManager(fixtureBrowser, fixtureAuth).search({ query: 'ignored', location: 'Los Angeles, CA', limit: 1 }))
      .rejects.toMatchObject({ code: 'LOCATION' });
  } finally {
    await adapter.close();
  }
}, 120000);

test('maps a local listing-details fixture through the real agent-browser adapter', async () => {
  const html = `<!doctype html><nav><span>12 €</span></nav><main role="main">
    <a href="/marketplace/item/555"><span>45 €</span></a>
    <div><h1>Oak Table</h1>This wrapper is deliberately long enough that it must not be mistaken for the listing description text.</div>
    <a href="/marketplace/ Oakland, CA">Oakland, CA</a>
    <a href="/marketplace/profile/42">Alex Seller</a>
    <a href="/marketplace/item/556"><span>60 EUR</span><span>Sponsored chair</span></a>
    <div><span>Alex Seller · Joined 2019 · Responds within an hour</span><span>Solid oak table in excellent condition with a durable finish and hardware, paid 450 € new.</span></div>
    <meta http-equiv="Content-Security-Policy" content="img-src data:">
    <img src="https://static.example.fbcdn.net/table.jpg">
    <div>300 EUR</div>
  </main>`;
  const fixtureUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `details-fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      if (property === 'getUrl') return async () => 'https://www.facebook.com/marketplace/item/777';
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  const fixtureBrowser = {
    launch: async () => fixturePage,
    humanDelay: async () => undefined,
  } as unknown as BrowserManager;
  const fixtureAuth = { confirm: async () => undefined } as unknown as AuthManager;

  try {
    await adapter.launch();
    const listing = await new MarketplaceManager(fixtureBrowser, fixtureAuth).getListing('777');
    expect(listing).toMatchObject({
      id: '777',
      title: 'Oak Table',
      price: 300,
      currency: 'EUR',
      description: 'Solid oak table in excellent condition with a durable finish and hardware, paid 450 € new.',
      images: ['https://static.example.fbcdn.net/table.jpg'],
      seller: { id: '42', name: 'Alex Seller' },
      status: null,
    });
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><div role="heading" aria-level="1">Chaise</div></main>'`);
    const alternate = new Proxy(fixturePage,{get(target,key) {
      return key === 'navigate' ? async () => {} : Reflect.get(target,key);
    }});
    fixtureBrowser.launch = async () => alternate;
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({title:'Chaise',price:null,images:[]});
    // A standalone Sold or Pending label after the title sets the status; one inside or after a
    // related item, or inside longer text, does not.
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><h1>Bike</h1><span>40 €</span><span> Sold </span><a href="/marketplace/item/9"><span>Pending</span></a></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({title:'Bike',status:'sold'});
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><h1>Vélo</h1><span>En attente</span><a href="/marketplace/paris/">Paris, France</a></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({status:'pending',location:'Paris, France'});
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><h1>Desk</h1><span>Not sold yet</span><a href="/marketplace/item/9">Bed</a><span>Sold</span></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({status:null});
    // Without a standalone price element, read main text but never a related item's price.
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><a href="/marketplace/item/9"><span>20 €</span></a><h1>Lamp</h1><div>Price 80 € firm</div></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({title:'Lamp',price:80,currency:'EUR'});
    // A padded standalone price after the title beats earlier text; Free is recognised there too.
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><div>Delivery 5 € extra</div><h1>Rug</h1><span> 35 € </span></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({title:'Rug',price:35,currency:'EUR'});
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><div>Delivery 5 € extra</div><h1>Box</h1><span> Free </span></main>'`);
    expect(await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))
      .toMatchObject({title:'Box',price:0});
    // A collapsed description is expanded; "See more" outside it (a link, or among related items) is never pressed.
    const tail = 'and the rest of a long description revealed only after expanding it.';
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><h1>Sofa</h1><span>90 €</span>`
      + `<div><span id="d">Comfortable three seat sofa in grey fabric, barely used, from a smoke free home </span>`
      + `<div role="button" onclick="document.getElementById(\\'d\\').textContent += \\'${tail}\\'; this.remove()">See more</div></div>`
      + `<a href="/marketplace/item/5"><div role="button" onclick="document.title = \\'wrong\\'">See more</div></a>`
      + `<div role="button" onclick="document.title = \\'wrong\\'">See more</div></main>'`);
    expect((await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))?.description).toContain(tail);
    expect(await adapter.evaluate<string>('document.title')).not.toBe('wrong');
    // Long descriptions survive whole and line breaks are kept.
    const long = 'Mid-century walnut dresser with six drawers and original brass pulls. '.repeat(12).trim();
    await adapter.evaluate(`document.body.innerHTML = '<main role="main"><h1>Dresser</h1><span>120 €</span><div><span>${long}<br>Pickup only,   no delivery.</span></div></main>'`);
    expect((await new MarketplaceManager(fixtureBrowser,fixtureAuth).getListing('777'))?.description)
      .toBe(long + '\nPickup only, no delivery.');
  } finally {
    await adapter.close();
  }
}, 120000);

describe('MarketplaceManager live coverage', () => {
  const liveEnabled = process.env.FACEBOOK_LIVE_TESTS === '1';
  const liveTest = liveEnabled ? test : test.skip;
  const skipReason = liveEnabled ? '' : ' [skipped: requires FACEBOOK_LIVE_TESTS=1 and manual login]';
  beforeEach(async () => {
    await browserManager.close();
    config.runtime.disableDelays = false;
  });

  afterEach(async () => { await browserManager.close(); });

  liveTest(`searches Facebook Marketplace${skipReason}`, async () => {
    const listings = await marketplaceManager.search({ query: 'laptop', limit: 5 });
    expect(Array.isArray(listings)).toBe(true);
  }, 120000);

  liveTest(`gets Facebook Marketplace listing details${skipReason}`, async () => {
    const listings = await marketplaceManager.search({ query: 'furniture', limit: 1 });
    expect(listings.length).toBeGreaterThan(0);
    const details = await marketplaceManager.getListing(listings[0]!.id);
    expect(details).toMatchObject({ id: listings[0]!.id });
  }, 120000);

  liveTest(`handles an empty Facebook Marketplace result${skipReason}`, async () => {
    await expect(marketplaceManager.search({ query: 'xyznonexistent12345', limit: 5 })).resolves.toEqual([]);
  }, 120000);
});

test('card pieces give title and place in any format through the real agent-browser adapter', async () => {
  const card = (id: number, ...spans: string[]) =>
    `<a href="/marketplace/item/${id}"><div>${spans.map(text => `<span>${text}</span>`).join('')}</div></a>`;
  const html = `<!doctype html><main role="main">
    ${card(1, '£45', 'Brass lamp', 'London, United Kingdom')}
    ${card(2, '1 200 €', '1 500 €', 'Vélo 2 roues', 'Paris, France')}
    ${card(3, '8.500 €', 'VW Golf', 'Köln', '120K km')}
    ${card(4, 'Gratuit', 'Chaise', 'Lyon')}
    ${card(5, '$125', 'Desk')}
  </main><div role="banner"><div role="dialog" aria-label="Notifications">${card(6, 'Unread', 'Lamp listed for $5')}</div></div>`;
  const fixtureUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  const adapter = new AgentBrowserAdapter({ session: `cards-fixture-${Date.now()}` });
  const fixturePage = new Proxy(adapter, {
    get(target, property, receiver) {
      if (property === 'navigate') return async () => target.navigate(fixtureUrl);
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as BrowserPage;
  const fixtureBrowser = {
    launch: async () => fixturePage,
    humanDelay: async () => undefined,
    humanScroll: async () => undefined,
  } as unknown as BrowserManager;
  const fixtureAuth = { confirm: async () => undefined } as unknown as AuthManager;
  try {
    await adapter.launch();
    const rows = await new MarketplaceManager(fixtureBrowser, fixtureAuth).search({ query: 'x', limit: 10 });
    expect(rows.map(row => [row.title, row.location, row.price])).toEqual([
      ['Brass lamp', 'London, United Kingdom', 45],
      ['Vélo 2 roues', 'Paris, France', 1200],
      ['VW Golf', 'Köln', 8500],
      ['Chaise', 'Lyon', 0],
      [null, null, 125],
    ]);
  } finally {
    await adapter.close();
  }
}, 120000);

test('card titles split on the last English or French location connector', async () => {
  const cards = [
    {imgAlt: 'Bike in great condition in Oakland, CA'},
    {ariaLabel: 'Bureau dans Lyon, ARA'},
    {imgAlt: 'Desk in Berkeley, CA'},
  ];
  const page = new FakeMarketplacePage(cards.map((card,i) => ({text: '10 €', href: '/marketplace/item/'+i, ...card})));
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const rows = await new MarketplaceManager().search({query:'desk'});
    expect(rows.map(r => [r.title, r.location])).toEqual([
      ['Bike in great condition','Oakland, CA'], ['Bureau','Lyon, ARA'], ['Desk','Berkeley, CA'],
    ]);
  } finally { restore(); }
});

test('currencies come from symbols or ISO codes and stay null when absent', async () => {
  const cards = ['£45 Lamp London, UK', 'CA$80 Chair Toronto, ON', '1 200 zł Sofa Krakow, MA', '90 CHF Bike Bern, BE', '300'];
  const page = new FakeMarketplacePage(cards.map((text,i) => ({text, href: '/marketplace/item/'+i})));
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const rows = await new MarketplaceManager().search({query:'desk'});
    expect(rows.map(r => [r.price, r.currency])).toEqual([[45,'GBP'],[80,'CAD'],[1200,'PLN'],[90,'CHF'],[300,null]]);
    expect(toMarkdownListings(rows.slice(4))).toContain('**Price:** 300\n');
  } finally { restore(); }
});

test('search cards keep Facebook CDN thumbnails and drop other image sources', async () => {
  const sources = ['https://scontent.xx.fbcdn.net/v/t45/desk.jpg', 'data:image/gif;base64,R0lGOD', 42, '  '];
  const page = new FakeMarketplacePage(sources.map((imgSrc,i) => ({text: '10 € Desk', href: '/marketplace/item/'+i, imgSrc})));
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const rows = await new MarketplaceManager().search({query:'desk'});
    expect(rows.map(r => r.images)).toEqual([['https://scontent.xx.fbcdn.net/v/t45/desk.jpg'],[],[],[]]);
  } finally { restore(); }
});

test('unknown price stays null and explicit Free stays zero', async () => {
  const page = new FakeMarketplacePage(['Desk','Free Chair'].map((text,i) => ({text, href: '/marketplace/item/'+i})));
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const manager = new MarketplaceManager();
    const rows = await manager.search({query:'desk'});
    expect(JSON.parse(JSON.stringify(rows)).map((r: Listing) => r.price)).toEqual([null,0]);
    expect(toMarkdownListings(rows)).toContain('**Price:** Unknown');
    expect(toMarkdownListings(rows)).toContain('**Price:** Free');
    expect(await manager.search({query:'desk',maxPrice:0})).toHaveLength(1);
  } finally { restore(); }
});
import { toMarkdownListings } from './utils';
import type { Listing } from '../types';

test('batch collection keeps disappearing matches and skips duplicates', async () => {
  const page = new FakeMarketplacePage([]);
  const batches = [[1,2],[2],[3]];
  page.evaluate = async <T>() => batches.shift()!.map(id => ({
    href: '/marketplace/item/'+id, text: '$'+id,
  })) as T;
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const rows = await new MarketplaceManager().search({query:'x',minPrice:2,limit:2});
    expect(rows.map(row => row.id)).toEqual(['2','3']);
  } finally { restore(); }
});

test('excluded IDs do not count toward the limit and scanning stops at the budget', async () => {
  const cards = (ids:number[]) => ids.map(id => ({ href: '/marketplace/item/'+id, text: '$'+id }));
  const run = async (batches:number[][], exclude:Set<string>, limit:number) => {
    const page = new FakeMarketplacePage([]);
    let scrolls = 0;
    page.evaluate = async <T>() => cards(batches[Math.min(scrolls++, batches.length - 1)]!) as T;
    const restore = stubManagers(pageAsBrowserPage(page));
    try { return { rows: await new MarketplaceManager().search({query:'x',limit,exclude}), scrolls }; }
    finally { restore(); }
  };
  const found = await run([[1,2],[3],[4]], new Set(['1','2']), 1);
  expect(found.rows.map(row => row.id)).toEqual(['3','1','2']);
  const allSeen = Array.from({length:SCAN_BUDGET * 2 + 4},(_,i)=>[i]);
  const budget = await run(allSeen, new Set(allSeen.flat().map(String)), 2);
  expect(budget.rows).toHaveLength(SCAN_BUDGET * 2);
  expect(budget.scrolls).toBe(SCAN_BUDGET * 2);
});

test('category must be available and verified before reading results', async () => {
  const page = new FakeMarketplacePage([]);
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    for (const steps of [[false],[true,false],[true,true,[{href:'/marketplace/item/1',text:'Desk'}]]]) {
      const success = steps.length === 3;
      page.evaluate = async <T>() => steps.shift() as T;
      const search = new MarketplaceManager().search({query:'desk', category:'Furniture',limit:1});
      if (success) expect(await search).toHaveLength(1);
      else await expect(search).rejects.toThrow(/category/);
    }
  } finally { restore(); }
});

test('sort keeps price ties stable and drops unknown last before slicing', async () => {
  const page = new FakeMarketplacePage(['Desk','$5','$2','$2'].map((text,i) => ({text,href:'/marketplace/item/'+i})));
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const manager = new MarketplaceManager();
    expect((await manager.search({query:'x',sort:'cheapest',limit:2})).map(r=>r.id)).toEqual(['2','3']);
    await manager.search({query:'x',sort:'newest',limit:1});
    expect(page.navigatedTo[1]).toContain('creation_time_descend');
  } finally { restore(); }
});

test('category links preserve the query, price bounds and order and reject lost selection', async () => {
  const page = new FakeMarketplacePage([]);
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    page.evaluate = async <T>(expression: string) => (expression.includes('category_id=')
      ? '123' : [{href:'/marketplace/item/1',text:'Desk $10'}]) as T;
    const search = () => new MarketplaceManager().search({
      query:'desk', category:'Furniture', minPrice:1, maxPrice:20, sort:'newest', limit:1,
    });
    await search();
    expect(Object.fromEntries(new URL(page.currentUrl).searchParams)).toEqual({
      query:'desk', minPrice:'1', maxPrice:'20', sortBy:'creation_time_descend', category_id:'123',
    });
    page.getUrl = async () => 'https://www.facebook.com/marketplace/search/?query=desk';
    await expect(search()).rejects.toThrow(/category/);
  } finally { restore(); }
});

test('missing fields are null in JSON and Unknown only in Markdown', async () => {
  const page = new FakeMarketplacePage(
    [{ href: '/marketplace/item/5', text: '$10' }],
    { title: '', price: '', location: '', seller: { id: '', name: '' } },
  );
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    const manager = new MarketplaceManager();
    const [card] = await manager.search({ query: 'lamp', limit: 1 });
    expect(card).toMatchObject({ title: null, location: null, seller: null });
    const detail = await manager.getListing('5');
    expect(detail).toMatchObject({ title: null, price: null, location: null, seller: null });
    const markdown = toMarkdownListings([detail!]);
    expect(markdown).toContain('Untitled listing');
    expect(markdown).toContain('**Location:** Unknown');
    expect(markdown).toContain('**Seller:** Unknown');
    expect(JSON.stringify(detail)).not.toContain('Unknown');
  } finally { restore(); }
});

test('a seller without a profile ID keeps its name with a null id', async () => {
  const page = new FakeMarketplacePage([], { title: 'Chair', seller: { id: '', name: 'Sam' } });
  const restore = stubManagers(pageAsBrowserPage(page));
  try {
    expect((await new MarketplaceManager().getListing('6'))?.seller).toEqual({ id: null, name: 'Sam' });
  } finally { restore(); }
});

test('card coverage reports the share of cards with each field', async () => {
  const page = new FakeMarketplacePage([
    { href: '/marketplace/item/1', text: '$10LampOakland, CA', parts: ['$10', 'Lamp', 'Oakland, CA'], imgSrc: 'https://scontent.fbcdn.net/1.jpg' },
    { href: '/marketplace/item/2', text: 'Lamp' },
    { href: '/marketplace/item/1', text: '$10 Lamp Oakland, CA' },
    { href: '/marketplace/item/3', text: '$5' },
    { href: '/marketplace/item/4', text: '$7ChairBerkeley, CA', parts: ['$7', 'Chair', 'Berkeley, CA'] },
  ]);
  expect(await cardCoverage(pageAsBrowserPage(page))).toEqual({ cards: 4, title: 0.5, price: 0.75, location: 0.5, image: 0.25 });
  expect(await cardCoverage(pageAsBrowserPage(new FakeMarketplacePage([])))).toEqual({ cards: 0, title: 0, price: 0, location: 0, image: 0 });
});

test('excluded words match whole words or phrases in titles, ignoring case', () => {
  expect(titleHasWord('Standing Desk CASE', ['case'])).toBe(true);
  expect(titleHasWord('Bookcase, oak', ['case'])).toBe(false);
  expect(titleHasWord('Monitor (for parts)', ['for parts'])).toBe(true);
  expect(titleHasWord('Lamp c++ edition', ['c++'])).toBe(true);
  expect(titleHasWord('Étagère', ['étagère'])).toBe(true);
  expect(titleHasWord(null, ['case'])).toBe(false);
  expect(titleHasWord('Desk', [])).toBe(false);
});
