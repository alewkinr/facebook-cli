import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { Listing, SearchOptions } from '../types';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalState } from '../lib/state';
import { Failure } from '../lib/errors';
import {
  parseListingIds,
  watchPolicy,
  runListingCommand,
  runSearchCommand,
  type ListingCommandFlags,
  type SearchCommandFlags,
} from './marketplace';

const listing: Listing = {
  id: '123',
  title: 'Desk',
  price: 125,
  currency: 'USD',
  location: 'Oakland, CA',
  images: [],
  seller: { id: '7', name: 'Alex' },
  url: 'https://facebook.com/marketplace/item/123',
  scrapedAt: '2026-09-07T12:00:00.000Z',
};

const searchFlags: SearchCommandFlags = {
  query: 'desk',
  limit: 20,
  format: 'json',
  headed: false,
};

const listingFlags: ListingCommandFlags = {
  id: '123',
  format: 'json',
  headed: false,
};

const originalConsoleLog = console.log;
const originalConsoleError = console.error;
const originalExitCode = process.exitCode;
let output: string[];
let errors: string[];

beforeEach(() => {
  output = [];
  errors = [];
  process.exitCode = 0;
  console.log = (...args: unknown[]) => { output.push(args.join(' ')); };
  console.error = (...args: unknown[]) => { errors.push(args.join(' ')); };
});

afterEach(() => {
  console.log = originalConsoleLog;
  console.error = originalConsoleError;
  process.exitCode = originalExitCode ?? 0;
});

function commandDependencies(options: {
  search?: () => Promise<Listing[]>;
  getListing?: () => Promise<Listing | null>;
} = {}) {
  const state = { closed: 0, headless: [] as boolean[], searched: 0, fetched: 0 };
  const marketplace = {
    search: async () => {
      state.searched += 1;
      return options.search ? options.search() : [listing];
    },
    getListing: async () => {
      state.fetched += 1;
      return options.getListing ? options.getListing() : listing;
    },
  };
  const browser = {
    setHeadless: (headless: boolean) => { state.headless.push(headless); },
    close: async () => { state.closed += 1; },
  };
  return { browser, marketplace, state };
}

describe('Marketplace command handlers', () => {
  test('writes JSON search output, propagates headed mode, and closes the browser', async () => {
    const dependencies = commandDependencies();

    await runSearchCommand(
      { ...searchFlags, headed: true },
      dependencies.marketplace,
      dependencies.browser,
    );

    expect(JSON.parse(output[0]!)).toEqual({ listings: [listing] });
    expect(dependencies.state.headless).toEqual([false]);
    expect(dependencies.state.closed).toBe(1);
    expect(process.exitCode).toBe(0);
  });

  test('writes Markdown search output', async () => {
    const dependencies = commandDependencies();

    await runSearchCommand(
      { ...searchFlags, format: 'markdown' },
      dependencies.marketplace,
      dependencies.browser,
    );

    expect(output[0]).toContain('# Facebook Marketplace Search');
    expect(output[0]).toContain('Desk');
    expect(dependencies.state.headless).toEqual([true]);
    expect(dependencies.state.closed).toBe(1);
  });

  test('rejects an inverted price range before searching and still closes', async () => {
    const dependencies = commandDependencies();

    await runSearchCommand(
      { ...searchFlags, 'min-price': 200, 'max-price': 100 },
      dependencies.marketplace,
      dependencies.browser,
    );

    expect(dependencies.state.searched).toBe(0);
    expect(dependencies.state.closed).toBe(1);
    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('Minimum price cannot exceed maximum price');
  });

  test('reports search and output failures while always closing the browser', async () => {
    const searchFailure = commandDependencies({ search: async () => { throw new Error('search failed'); } });
    await runSearchCommand(searchFlags, searchFailure.marketplace, searchFailure.browser);
    expect(searchFailure.state.closed).toBe(1);
    expect(process.exitCode).toBe(1);

    process.exitCode = 0;
    const outputFailure = commandDependencies();
    console.log = () => { throw new Error('output failed'); };
    await runSearchCommand(searchFlags, outputFailure.marketplace, outputFailure.browser);
    expect(outputFailure.state.closed).toBe(1);
    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('output failed');
  });

  test('writes listing output in JSON and Markdown and propagates headed mode', async () => {
    const jsonDependencies = commandDependencies();
    await runListingCommand(
      { ...listingFlags, headed: true },
      jsonDependencies.marketplace,
      jsonDependencies.browser,
    );
    expect(JSON.parse(output[0]!)).toMatchObject({ id: '123', title: 'Desk' });
    expect(jsonDependencies.state.headless).toEqual([false]);
    expect(jsonDependencies.state.closed).toBe(1);

    output = [];
    const markdownDependencies = commandDependencies();
    await runListingCommand(
      { ...listingFlags, format: 'markdown' },
      markdownDependencies.marketplace,
      markdownDependencies.browser,
    );
    expect(output[0]).toContain('# Facebook Marketplace Listing\n');
    expect(output[0]).toContain('Desk');
    expect(markdownDependencies.state.closed).toBe(1);
  });

  test('sets a failure exit code for a missing listing and closes the browser', async () => {
    const dependencies = commandDependencies({ getListing: async () => null });

    await runListingCommand(listingFlags, dependencies.marketplace, dependencies.browser);

    expect(output).toEqual([]);
    expect(errors.join('\n')).toContain('Listing not found');
    expect(dependencies.state.closed).toBe(1);
    expect(process.exitCode).toBe(1);
  });
});

test('listing IDs accept item URLs, drop empties and duplicates, and reject the rest',()=>{
  expect(parseListingIds(' 12 ,,https://www.facebook.com/marketplace/item/34/?ref=x, 12,')).toEqual(['12','34']);
  expect(parseListingIds('facebook.com/marketplace/item/56')).toEqual(['56']);
  for (const raw of ['abc', '12,abc', ',', 'https://example.com/marketplace/item/7', '../../settings']) {
    expect(() => parseListingIds(raw)).toThrow(expect.objectContaining({code:'USAGE'}));
  }
});

test('malformed listing IDs fail before any listing is fetched',async()=>{
  const deps = commandDependencies();
  let fetched = 0;
  await runListingCommand({...listingFlags,id:'1,nope'},{
    ...deps.marketplace,getListing:async id=>{ fetched++; return {...listing,id}; },
  },deps.browser);
  expect(fetched).toBe(0);
  expect(process.exitCode).toBe(1);
});

test('command batch keeps input order across partial failure and closes once',async()=>{
  const deps = commandDependencies();
  await runListingCommand({...listingFlags,id:'3,1,2'},{
    ...deps.marketplace,getListing:async id=>id==='1'?null:{...listing,id},
  },deps.browser);
  const {results} = JSON.parse(output[0]!);
  expect(results.map((r: Listing)=>r.id)).toEqual(['3','1','2']);
  expect(results[1].error.code).toBe('MISSING');
  expect(deps.state.closed).toBe(1);
  expect(process.exitCode).toBe(1);
});

test('--new-only excludes seen IDs from the limit and still refreshes them',async()=>{
  const root = mkdtempSync(join(tmpdir(),'fb-new-only-'));
  try {
    const state = new LocalState(root);
    const deps = commandDependencies();
    const calls: SearchOptions[] = [];
    const marketplace = {...deps.marketplace, search: async (options: SearchOptions) => {
      calls.push(options);
      return calls.length === 1
        ? [{...listing,id:'1'}]
        : [{...listing,id:'2'},{...listing,id:'1'}];
    }};
    const flags = {...searchFlags,'new-only':true};
    await runSearchCommand(flags,marketplace,deps.browser,state);
    await runSearchCommand(flags,marketplace,deps.browser,state);
    expect(calls[0]!.exclude?.size).toBe(0);
    expect([...calls[1]!.exclude!]).toEqual(['1']);
    expect(JSON.parse(output[1]!).listings.map((row: Listing) => row.id)).toEqual(['2']);
    expect([...state.seenIds({query:'desk',limit:20})]).toEqual(['2','1']);
    await runSearchCommand({...flags,'reset-seen':true},marketplace,deps.browser,state);
    expect(calls[2]!.exclude).toBeUndefined();
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test('--new-only with --track-prices reports seen listings whose price dropped',async()=>{
  const root = mkdtempSync(join(tmpdir(),'fb-drops-'));
  try {
    const state = new LocalState(root);
    const deps = commandDependencies();
    const polls = [
      [{...listing,id:'1',price:100}],
      [{...listing,id:'2',price:50},{...listing,id:'1',price:80}],
      [{...listing,id:'1',price:90},{...listing,id:'2',price:50}],
    ];
    let call = 0;
    const marketplace = {...deps.marketplace, search: async () => polls[Math.min(call++, polls.length - 1)]!};
    const flags = {...searchFlags,'new-only':true,'track-prices':true};
    output.length = 0;
    for (let i = 0; i < polls.length; i++) await runSearchCommand(flags,marketplace,deps.browser,state);
    const [first, second, third] = output.map(text => JSON.parse(text));
    expect(first.priceDrops).toEqual([]);
    expect(second.listings.map((row: Listing) => row.id)).toEqual(['2']);
    expect(second.priceDrops).toHaveLength(1);
    expect(second.priceDrops[0]).toMatchObject({id:'1',price:80,priceChange:{previous:100,delta:-20,dropped:true}});
    expect(third.listings).toEqual([]);
    expect(third.priceDrops).toEqual([]); // a rise is not reported
    output.length = 0;
    await runSearchCommand({...searchFlags,'track-prices':true},marketplace,deps.browser,state);
    expect(JSON.parse(output[0]!)).not.toHaveProperty('priceDrops');
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test('watch tolerates transient failures in a row up to the limit and stops at once on others', () => {
  const keep = watchPolicy(3);
  expect(keep('NAVIGATION')).toBe(true);
  expect(keep('BROWSER')).toBe(true);
  expect(keep(undefined)).toBe(true); // success resets the count
  expect(keep('SCRAPE')).toBe(true);
  expect(keep('SCRAPE')).toBe(true);
  expect(keep('SCRAPE')).toBe(false); // third in a row
  for (const code of ['AUTH','PROFILE','USAGE','LOCATION','CATEGORY','INPUT'] as const) {
    expect(watchPolicy(3)(code)).toBe(false);
  }
  expect(watchPolicy(1)('NAVIGATION')).toBe(false);
});

test('search reports its failure code to the caller', async () => {
  const deps = commandDependencies({ search: async () => { throw new Failure('NAVIGATION'); } });
  expect(await runSearchCommand(searchFlags, deps.marketplace, deps.browser)).toBe('NAVIGATION');
  const ok = commandDependencies();
  expect(await runSearchCommand(searchFlags, ok.marketplace, ok.browser)).toBeUndefined();
});
