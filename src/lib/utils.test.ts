import { afterEach, beforeEach, describe, test, expect, spyOn } from 'bun:test';
import { randomDelay, formatDate, toMarkdownListings } from './utils';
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

    test('should handle empty listings', () => {
      const markdown = toMarkdownListings([]);
      expect(markdown).toContain('No listings found');
    });
  });
});
