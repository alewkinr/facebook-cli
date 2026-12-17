import { afterEach, beforeEach, describe, test, expect, spyOn } from 'bun:test';
import { randomDelay, formatDate, formatPrice, toMarkdownListings, toMarkdownResults } from './utils';
import type { Listing } from '../types';
import { config } from '../config';

const originalDisableDelays = config.runtime.disableDelays;
const originalMinimumDelay = config.delays.min;
const originalMaximumDelay = config.delays.max;

beforeEach(() => {
  config.runtime.disableDelays = false;
});

afterEach(() => {
  config.runtime.disableDelays = originalDisableDelays;
  config.delays.min = originalMinimumDelay;
  config.delays.max = originalMaximumDelay;
});

describe('Utils', () => {
  describe('randomDelay', () => {
    test('should return a promise', () => {
      const result = randomDelay();
      expect(result).toBeInstanceOf(Promise);
    });

    test('should resolve after a delay', async () => {
      const timeoutSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void) => {
        callback();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout);
      config.delays.min = 25;
      config.delays.max = 25;

      try {
        await randomDelay();
        await randomDelay(10);
        expect(timeoutSpy.mock.calls.map((call) => call[1])).toEqual([25, 10]);

        timeoutSpy.mockClear();
        config.runtime.disableDelays = true;
        await randomDelay(10);
        expect(timeoutSpy).not.toHaveBeenCalled();
      } finally {
        timeoutSpy.mockRestore();
      }
    });
  });

  describe('formatDate', () => {
    test('should format date to ISO string', () => {
      const date = new Date('2026-01-15T10:30:00Z');
      const formatted = formatDate(date);
      expect(formatted).toBe('2026-01-15T10:30:00.000Z');
    });
  });

  describe('toMarkdownListings', () => {
    test('should convert listings to markdown', () => {
      const listings: Listing[] = [
        {
          id: '123',
          title: 'Vintage Bike',
          price: 150,
          currency: 'USD',
          location: 'San Francisco, CA',
          description: 'A nice vintage bike in great condition',
          images: ['http://example.com/img1.jpg'],
          seller: { id: '456', name: 'John Doe' },
          url: 'https://facebook.com/marketplace/item/123',
          scrapedAt: '2026-01-15T00:00:00.000Z',
        },
      ];

      const markdown = toMarkdownListings(listings);
      expect(markdown).toContain('# Facebook Marketplace Search');
      expect(markdown).toContain('Vintage Bike');
      expect(markdown).toContain('$150');
      expect(markdown).toContain('San Francisco, CA');
      expect(markdown).toContain('John Doe');
      expect(markdown).not.toContain('Posted');
    });

    test('formats titles, prices, price changes and descriptions consistently', () => {
      const base: Listing = {
        id: '9', title: null, price: 300, currency: 'EUR', location: 'Lyon, ARA', images: [],
        seller: { id: '', name: 'Unknown' }, url: 'https://facebook.com/marketplace/item/9',
        scrapedAt: '2026-12-17T00:00:00.000Z', description: 'x'.repeat(250),
        priceChange: { previous: 320, since: '2026-12-10T09:00:00.000Z', delta: -20, dropped: true },
      };
      const preview = toMarkdownListings([base]);
      expect(preview).toContain('## 1. Untitled listing');
      expect(preview).toContain('**Price:** €300\n');
      expect(preview).toContain('**Price drop:** -€20 (from €320 on 2026-12-10)');
      expect(preview).toContain('x'.repeat(200) + '...');
      const full = toMarkdownListings([{ ...base, title: 'Lamp' }], { heading: 'Facebook Marketplace Listing', fullDescription: true });
      expect(full).toStartWith('# Facebook Marketplace Listing\n');
      expect(full).toContain('\n' + 'x'.repeat(250) + '\n');
      expect(formatPrice(45.5, 'GBP')).toBe('£45.50');
      expect(formatPrice(80, 'CAD')).toBe('CA$80');
      expect(formatPrice(12, 'ZZZ')).toBe('ZZZ\u00a012');
    });

    test('renders batch results as one numbered document with errors inline', () => {
      const listing: Listing = {
        id: '1', title: 'Desk', price: 125, currency: 'USD', location: 'Oakland, CA', images: [],
        seller: { id: '', name: 'Alex' }, url: 'https://facebook.com/marketplace/item/1', scrapedAt: '2026-12-17T00:00:00.000Z',
      };
      const markdown = toMarkdownResults([
        { id: '1', listing },
        { id: '2', error: { code: 'MISSING', message: 'Listing not found', recovery: 'Check the listing ID and availability.' } },
      ]);
      expect(markdown.match(/^# /gm)).toHaveLength(1);
      expect(markdown).toContain('## 1. Desk');
      expect(markdown).toContain('## 2. Listing 2\n- **Error:** MISSING: Listing not found. Check the listing ID and availability.');
    });

    test('should handle empty listings', () => {
      const markdown = toMarkdownListings([]);
      expect(markdown).toContain('No listings found');
    });
  });
});
