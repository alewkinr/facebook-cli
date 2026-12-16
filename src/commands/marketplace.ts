import { defineCommand, option } from '@bunli/core';
import { z } from 'zod';
import { marketplaceManager } from '../lib/marketplace';
import { browserManager } from '../lib/browser';
import { toMarkdownListings } from '../lib/utils';
import logger from '../lib/logger';

export interface SearchCommandFlags {
  query: string;
  location?: string;
  radius?: number;
  'min-price'?: number;
  'max-price'?: number;
  category?: string;
  sort?: 'newest' | 'cheapest';
  limit: number;
  format: 'json' | 'markdown';
  headed: boolean;
}

export interface ListingCommandFlags {
  id: string;
  format: 'json' | 'markdown';
  headed: boolean;
}

type MarketplaceCommands = Pick<typeof marketplaceManager, 'search' | 'getListing'>;
type BrowserCommands = Pick<typeof browserManager, 'setHeadless' | 'close'>;

export async function runSearchCommand(
  flags: SearchCommandFlags,
  marketplace: MarketplaceCommands = marketplaceManager,
  browser: BrowserCommands = browserManager,
): Promise<void> {
  try {
    if (flags['min-price'] !== undefined && flags['max-price'] !== undefined
      && flags['min-price'] > flags['max-price']) {
      throw new Error('Minimum price cannot exceed maximum price');
    }

    browser.setHeadless(!flags.headed);
    const listings = await marketplace.search({
      query: flags.query,
      location: flags.location,
      radius: flags.radius,
      minPrice: flags['min-price'],
      maxPrice: flags['max-price'],
      category: flags.category,
      sort: flags.sort,
      limit: flags.limit,
    });

    if (flags.format === 'markdown') {
      console.log(toMarkdownListings(listings));
    } else {
      console.log(JSON.stringify({ listings }, null, 2));
    }
  } catch (error) {
    logger.error(error, 'Search failed');
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

export async function runListingCommand(
  flags: ListingCommandFlags,
  marketplace: MarketplaceCommands = marketplaceManager,
  browser: BrowserCommands = browserManager,
): Promise<void> {
  try {
    browser.setHeadless(!flags.headed);
    const listing = await marketplace.getListing(flags.id);

    if (!listing) throw new Error('Listing not found');

    if (flags.format === 'markdown') {
      console.log(toMarkdownListings([listing]));
    } else {
      console.log(JSON.stringify(listing, null, 2));
    }
  } catch (error) {
    logger.error(error, 'Failed to fetch listing');
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

export const searchCommand = defineCommand({
  name: 'search',
  description: 'Search Facebook Marketplace listings',
  options: {
    query: option(z.string().min(1), {
      description: 'Search query',
      short: 'q',
    }),
    location: option(z.string().optional(), {
      description: 'Location (e.g., "San Francisco, CA")',
      short: 'l',
    }),
    radius: option(z.coerce.number().finite().positive().optional(), {
      description: 'Search radius in miles',
      short: 'r',
    }),
    'min-price': option(z.coerce.number().finite().nonnegative().optional(), {
      description: 'Minimum price',
    }),
    'max-price': option(z.coerce.number().finite().nonnegative().optional(), {
      description: 'Maximum price',
    }),
    sort: option(z.enum(['newest', 'cheapest']).optional(), { description: 'Order by newest or cheapest' }),
    category: option(z.string().optional(), {
      description: 'Category filter',
    }),
    limit: option(z.coerce.number().finite().int().positive().default(20), {
      description: 'Maximum results',
    }),
    format: option(z.enum(['json', 'markdown']).default('json'), {
      description: 'Output format',
    }),
    headed: option(z.coerce.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => runSearchCommand(flags),
});

export const listingCommand = defineCommand({
  name: 'listing',
  description: 'Get detailed information about a specific listing',
  options: {
    id: option(z.string().min(1), {
      description: 'Listing ID',
    }),
    format: option(z.enum(['json', 'markdown']).default('json'), {
      description: 'Output format',
    }),
    headed: option(z.coerce.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => runListingCommand(flags),
});
