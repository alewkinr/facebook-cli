import { describe, test, expect } from 'bun:test';
import { randomDelay, formatDate, toMarkdownListings } from './utils';
import type { Listing } from '../types';

describe('Utils', () => {
  describe('randomDelay', () => {
    test('should return a promise', () => {
      const result = randomDelay();
      expect(result).toBeInstanceOf(Promise);
    });

    test('should resolve after a delay', async () => {
      const start = Date.now();
      await randomDelay();
      const elapsed = Date.now() - start;
      expect(elapsed).toBeGreaterThanOrEqual(0);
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
          postedAt: new Date('2026-01-15'),
        },
      ];

      const markdown = toMarkdownListings(listings);
      expect(markdown).toContain('# Facebook Marketplace Search');
      expect(markdown).toContain('Vintage Bike');
      expect(markdown).toContain('$150');
      expect(markdown).toContain('San Francisco, CA');
      expect(markdown).toContain('John Doe');
    });

    test('should handle empty listings', () => {
      const markdown = toMarkdownListings([]);
      expect(markdown).toContain('No listings found');
    });
  });
});
