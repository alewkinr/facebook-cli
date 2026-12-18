import { watch } from '../lib/watch';
import { LocalState } from '../lib/state';
import { defineCommand, option } from '@bunli/core';
import { z } from 'zod';
import { marketplaceManager } from '../lib/marketplace';
import { browserManager } from '../lib/browser';
import { toMarkdownListings, toMarkdownResults, type ListingResult } from '../lib/utils';
import { classify, describeFailure, Failure, reportFailure, type Code } from '../lib/errors';
import { filterOptions, formatOption } from './filters';

export interface SearchCommandFlags {
  query?: string;
  'new-only'?: boolean;
  'reset-seen'?: boolean;
  run?: string;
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
): Promise<Code | undefined> {
  let closed = false;
  try {
    const filters = state.resolve(flags.run,flags);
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
      excludeWords: filters.exclude,
      exclude: flags['new-only'] && !flags['reset-seen'] ? state.seenIds(filters) : undefined,
    });

    await browser.close();
    closed = true;
    const pending = flags['new-only'] || flags['reset-seen']
      ? state.unseen(filters,rows,flags['reset-seen']) : undefined;
    const visible = pending?.listings ?? rows;
    const listings = flags['track-prices'] ? visible.map(row => state.observe(row)) : visible;
    // New-only hides listings shown before. With price tracking, report the ones whose price fell.
    const shown = new Set(visible.map(row => row.id));
    const priceDrops = pending && flags['track-prices']
      ? rows.filter(row => !shown.has(row.id)).map(row => state.observe(row)).filter(row => row.priceChange?.dropped)
      : undefined;
    if (flags.format === 'markdown') {
      console.log(toMarkdownListings(listings)
        + (priceDrops?.length ? '\n' + toMarkdownListings(priceDrops, { heading: 'Price drops' }) : ''));
    } else {
      console.log(JSON.stringify(priceDrops ? { listings, priceDrops } : { listings }, null, 2));
    }
    pending?.commit();
    return undefined;
  } catch (error) {
    reportFailure(error, flags.debug, flags.format === 'json');
    return classify(error).code;
  } finally {
    if (!closed) await browser.close();
  }
}

/** Failures a later poll can recover from. Anything else needs the user and ends a watch. */
const TRANSIENT = new Set<Code>(['NAVIGATION', 'BROWSER', 'SCRAPE']);

/** Decides after each poll whether a watch goes on: true after success or a tolerated failure. */
export function watchPolicy(maxFailures: number) {
  let failures = 0;
  return (code: Code | undefined): boolean => {
    if (!code) {
      failures = 0;
      return true;
    }
    failures += 1;
    return TRANSIENT.has(code) && failures < maxFailures;
  };
}

const ITEM_URL = /^(?:https?:\/\/)?(?:[\w-]+\.)*facebook\.com\/marketplace\/item\/(\d+)(?:[/?#].*)?$/i;

/**
 * Comma-separated listing IDs or Marketplace item URLs, as unique IDs in input order.
 * Throws USAGE for anything else, before any browser work starts.
 */
export function parseListingIds(raw: string): string[] {
  const ids = raw.split(',').map(part => part.trim()).filter(Boolean).map(part => {
    if (/^\d+$/.test(part)) return part;
    const id = part.match(ITEM_URL)?.[1];
    if (!id) throw new Failure('USAGE', undefined, `Not a listing ID or Marketplace item URL: ${part}`);
    return id;
  });
  if (!ids.length) throw new Failure('USAGE', undefined, 'No listing ID given');
  return [...new Set(ids)];
}

export async function runListingCommand(
  flags: ListingCommandFlags,
  marketplace: MarketplaceCommands = marketplaceManager,
  browser: BrowserCommands = browserManager,
): Promise<void> {
  try {
    const ids = parseListingIds(flags.id);
    browser.setHeadless(!flags.headed);
    const state = new LocalState();
    const fetchListing = async (id:string) => {
      const row = await marketplace.getListing(id);
      return row && flags['track-prices'] ? state.observe(row) : row;
    };
    if (ids.length > 1) {
      const results: ListingResult[] = [];
      let blocked = false;
      for (const id of ids) {
        try {
          if (blocked) throw new Failure('AUTH', undefined, 'Facebook verification required');
          const listing = await fetchListing(id);
          if (!listing) throw new Failure('MISSING', undefined, 'Listing not found');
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
    const listing = await fetchListing(ids[0]!);

    if (!listing) throw new Failure('MISSING', undefined, 'Listing not found');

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
    'max-failures': option(z.coerce.number().int().positive().default(3), {description:'With --watch, stop after this many network or page failures in a row'}),
    'new-only': option(z.boolean().default(false), {description:'Only show unseen IDs'}),
    'reset-seen': option(z.boolean().default(false), {description:'Restart tracking for these filters'}),
    run: option(z.string().min(1).optional(), {description:'Run a saved search, overriding any filters given'}),
    ...filterOptions,
    format: formatOption,
    'track-prices': option(z.boolean().default(false), {description:'Record dated prices and report changes'}),
    debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}),
    headed: option(z.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => {
    if (!flags.watch) {
      await runSearchCommand(flags);
      return;
    }
    const keepWatching = watchPolicy(flags['max-failures']);
    let resetPending = flags['reset-seen'];
    await watch(async () => {
      const code = await runSearchCommand({...flags,'new-only':true,'reset-seen':resetPending});
      if (!code) resetPending = false;
      const goOn = keepWatching(code);
      // A tolerated failure was reported already; it must not decide the final exit status.
      if (code && goOn) process.exitCode = 0;
      return goOn;
    },flags.watch);
  },
});

export const listingCommand = defineCommand({
  name: 'listing',
  description: 'Get detailed information about a specific listing',
  options: {
    id: option(z.string().min(1), {
      description: 'Listing ID or Marketplace item URL; comma-separate several',
    }),
    format: option(z.enum(['json', 'markdown']).default('json'), {
      description: 'Output format',
    }),
    'track-prices': option(z.boolean().default(false), {description:'Record dated prices and report changes'}),
    debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}),
    headed: option(z.boolean().default(false), {
      description: 'Show browser window (headed mode)',
    }),
  },
  handler: async ({ flags }) => runListingCommand(flags),
});
