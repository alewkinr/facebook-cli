import { watch } from '../lib/watch';
import { LocalState } from '../lib/state';
import { defineCommand, option } from '@bunli/core';
import { z } from 'zod';
import { marketplaceManager } from '../lib/marketplace';
import { browserManager } from '../lib/browser';
import { toMarkdownListings, toMarkdownResults, type ListingResult } from '../lib/utils';
import { Failure, describeFailure, reportFailure } from '../lib/errors';

export interface SearchCommandFlags {
  query?: string;
  'new-only'?: boolean;
  'reset-seen'?: boolean;
  save?: string;
  run?: string;
  'list-saved'?: boolean;
  'remove-saved'?: string;
  location?: string;
  radius?: number;
  'min-price'?: number;
  'max-price'?: number;
  category?: string;
  sort?: 'newest' | 'cheapest';
  limit?: number;
  format: 'json' | 'markdown';
  'track-prices'?: boolean;
  debug?: boolean;
  headed: boolean;
}

export interface ListingCommandFlags {
  id: string;
  format: 'json' | 'markdown';
  'track-prices'?: boolean;
  debug?: boolean;
  headed: boolean;
}

type MarketplaceCommands = Pick<typeof marketplaceManager, 'search' | 'getListing'>;
type BrowserCommands = Pick<typeof browserManager, 'setHeadless' | 'close'>;

export async function runSearchCommand(
  flags: SearchCommandFlags,
  marketplace: MarketplaceCommands = marketplaceManager,
  browser: BrowserCommands = browserManager,
  state = new LocalState(),
): Promise<void> {
  let closed = false;
  try {
    if (flags['list-saved'] || flags['remove-saved']) {
      console.log(JSON.stringify(state.saved(flags['remove-saved'],null)));
      return;
    }
    const filters = state.resolve(flags.run,flags);
    if (filters['min-price'] !== undefined && filters['max-price'] !== undefined
      && filters['min-price'] > filters['max-price']) {
      throw new Error('Minimum price cannot exceed maximum price');
    }

    if (flags.save) {
      state.saved(flags.save,filters);
      console.log(JSON.stringify({saved:flags.save}));
      return;
    }
    browser.setHeadless(!flags.headed);
    const rows = await marketplace.search({
      query: filters.query,
      location: filters.location,
      radius: filters.radius,
      minPrice: filters['min-price'],
      maxPrice: filters['max-price'],
      category: filters.category,
      sort: filters.sort,
      limit: filters.limit,
    });

    await browser.close();
    closed = true;
    const pending = flags['new-only'] || flags['reset-seen']
      ? state.unseen(filters,rows,flags['reset-seen']) : undefined;
    const visible = pending?.listings ?? rows;
    const listings = flags['track-prices'] ? visible.map(row => state.observe(row)) : visible;
    if (flags.format === 'markdown') {
      console.log(toMarkdownListings(listings));
    } else {
      console.log(JSON.stringify({ listings }, null, 2));
    }
    pending?.commit();
  } catch (error) {
    reportFailure(error, flags.debug, flags.format === 'json');
  } finally {
    if (!closed) await browser.close();
  }
}

export async function runListingCommand(
  flags: ListingCommandFlags,
  marketplace: MarketplaceCommands = marketplaceManager,
  browser: BrowserCommands = browserManager,
): Promise<void> {
  try {
    browser.setHeadless(!flags.headed);
    const state = new LocalState();
    const fetchListing = async (id:string) => {
      const row = await marketplace.getListing(id);
      return row && flags['track-prices'] ? state.observe(row) : row;
    };
    const ids = flags.id.split(',').map(id => id.trim());
    if (ids.length > 1) {
      const results: ListingResult[] = [];
      let blocked = false;
      for (const id of ids) {
        try {
          if (blocked) throw new Error('Facebook verification required');
          const listing = /^\d+$/.test(id) && await fetchListing(id);
          if (!listing) throw new Error('Listing not found');
          results.push({id,listing});
        } catch (cause) {
          const error = describeFailure(cause);
          blocked = error.code === 'AUTH';
          results.push({id,error});
          process.exitCode = 1;
        }
      }
      console.log(flags.format === 'markdown'
        ? toMarkdownResults(results)
        : JSON.stringify({results},null,2));
      return;
    }
    const listing = await fetchListing(flags.id);

    if (!listing) throw new Error('Listing not found');

    if (flags.format === 'markdown') {
      console.log(toMarkdownListings([listing], {heading: 'Facebook Marketplace Listing', fullDescription: true}));
    } else {
      console.log(JSON.stringify(listing, null, 2));
    }
  } catch (error) {
    reportFailure(error, flags.debug, flags.format === 'json');
  } finally {
    await browser.close();
  }
}

export const searchCommand = defineCommand({
  name: 'search',
  description: 'Search Facebook Marketplace listings',
  options: {
    watch: option(z.coerce.number().int().positive().max(2147483).optional(), {description:'Repeat search after this many seconds'}),
    'new-only': option(z.boolean().default(false), {description:'Only show unseen IDs'}),
    'reset-seen': option(z.boolean().default(false), {description:'Restart tracking for these filters'}),
    save: option(z.string().min(1).optional(), {description:'Save filters without searching'}),
    run: option(z.string().min(1).optional(), {description:'Run saved filters with overrides'}),
    'list-saved': option(z.boolean().default(false), {description:'List saved searches'}),
    'remove-saved': option(z.string().min(1).optional(), {description:'Remove saved search'}),
    query: option(z.string().min(1).optional(), {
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
    limit: option(z.coerce.number().finite().int().positive().optional(), {
      description: 'Maximum results',
    }),
    format: option(z.enum(['json', 'markdown']).default('json'), {
      description: 'Output format',
    }),
    'track-prices': option(z.boolean().default(false), {description:'Record dated prices and report changes'}),
    debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}),
    headed: option(z.coerce.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => {
    if (!flags.watch) return runSearchCommand(flags);
    if (flags.save || flags['list-saved'] || flags['remove-saved']) {
      reportFailure(new Failure('USAGE'),flags.debug,flags.format === 'json');
      return;
    }
    await watch(async first => {
      await runSearchCommand({...flags,'new-only':true,'reset-seen':first && flags['reset-seen']});
      return !process.exitCode;
    },flags.watch);
  },
});

export const listingCommand = defineCommand({
  name: 'listing',
  description: 'Get detailed information about a specific listing',
  options: {
    id: option(z.string().min(1), {
      description: 'Listing ID or comma-separated IDs',
    }),
    format: option(z.enum(['json', 'markdown']).default('json'), {
      description: 'Output format',
    }),
    'track-prices': option(z.boolean().default(false), {description:'Record dated prices and report changes'}),
    debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}),
    headed: option(z.coerce.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => runListingCommand(flags),
});
