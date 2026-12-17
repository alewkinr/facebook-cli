import { describe, expect, test } from 'bun:test';
import { $ } from 'bun';

const liveEnabled = process.env.FACEBOOK_LIVE_TESTS === '1';
const liveTest = liveEnabled ? test : test.skip;
const skipReason = liveEnabled ? '' : ' [skipped: requires FACEBOOK_LIVE_TESTS=1 and manual login]';

function parseJSONOutput(output: string): any {
  return JSON.parse(output);
}

function cliEnvironment(): NodeJS.ProcessEnv {
  return { ...process.env };
}

// Progress goes to stderr so live runs show what happened without touching CLI output.
const log = (message: string) => console.error(message);

describe('E2E: Facebook Marketplace Search', () => {
  liveTest(`should search for laptops and return structured results${skipReason}`, async () => {
    log('E2E: Searching for laptops...');
    
    const result = await $`bun --no-env-file src/index.ts search --query "laptop" --limit 5 --format json`
      .env(cliEnvironment()).text();
    
    log(`Search result: ${result.substring(0, 500)}`);
    
    const data = parseJSONOutput(result);

    expect(data).toHaveProperty('listings');
    expect(Array.isArray(data.listings)).toBe(true);

    if (data.listings.length > 0) {
      const listing = data.listings[0];

      expect(listing).toHaveProperty('id');
      expect(typeof listing.id).toBe('string');
      expect(listing.id.length).toBeGreaterThan(0);

      expect(listing).toHaveProperty('title');
      expect(typeof listing.title).toBe('string');
      expect(listing.title.length).toBeGreaterThan(0);

      expect(listing).toHaveProperty('price');
      if (listing.price !== null) expect(listing.price).toBeGreaterThanOrEqual(0);

      expect(listing).toHaveProperty('location');
      expect(listing.location === null || typeof listing.location === 'string').toBe(true);

      expect(listing).toHaveProperty('url');
      expect(typeof listing.url).toBe('string');
      expect(listing.url).toContain('facebook.com');

      expect(listing).toHaveProperty('images');
      expect(Array.isArray(listing.images)).toBe(true);

      // Search cards never show a seller.
      expect(listing.seller).toBeNull();

      log(`Found ${data.listings.length} listings`);
      log(`First listing: "${listing.title}" - $${listing.price}`);
    } else {
      log('No listings found (this can happen due to various reasons)');
    }
  }, 120000);

  liveTest(`should search with price filters${skipReason}`, async () => {
    log('E2E: Searching with price filters...');
    
    const result = await $`bun --no-env-file src/index.ts search --query "furniture" --min-price 50 --max-price 500 --limit 3 --format json`
      .env(cliEnvironment()).text();
    
    const data = parseJSONOutput(result);

    expect(Array.isArray(data.listings)).toBe(true);
    for (const listing of data.listings) {
      expect(listing.price).toBeGreaterThanOrEqual(50);
      expect(listing.price).toBeLessThanOrEqual(500);
    }
    log(`Found ${data.listings.length} listings with price filters applied`);
  }, 120000);

  liveTest(`should return results in markdown format${skipReason}`, async () => {
    log('E2E: Testing markdown output...');
    
    const result = await $`bun --no-env-file src/index.ts search --query "bike" --limit 3 --format markdown`
      .env(cliEnvironment()).text();
    
    expect(result).toContain('# Facebook Marketplace Search');
    
    const hasListings = result.includes('## ') || result.includes('No listings found');
    expect(hasListings).toBe(true);
    
    log('Markdown output structure is valid');
  }, 120000);

  liveTest(`should handle location-based search${skipReason}`, async () => {
    log('E2E: Testing location-based search...');
    
    const result = await $`bun --no-env-file src/index.ts search --query "car" --location "Los Angeles, CA" --radius 25 --limit 3 --format json`
      .env(cliEnvironment()).text();
    
    const data = parseJSONOutput(result);

    expect(Array.isArray(data.listings)).toBe(true);
    for (const listing of data.listings) {
      expect(typeof listing.location).toBe('string');
      expect(listing.location.length).toBeGreaterThan(0);
    }
    log(`Found ${data.listings.length} listings near Los Angeles`);
  }, 120000);
});

describe('E2E: Listing Details', () => {
  async function findTestListingId(): Promise<string> {
    const searchResult = await $`bun --no-env-file src/index.ts search --query "table" --limit 1 --format json`
      .env(cliEnvironment()).text();
    const searchData = parseJSONOutput(searchResult);
    expect(searchData.listings.length).toBeGreaterThan(0);
    return searchData.listings[0].id;
  }

  liveTest(`should get detailed information for a specific listing${skipReason}`, async () => {
    log('E2E: Getting listing details...');

    const testListingId = await findTestListingId();
    log(`Testing with listing ID: ${testListingId}`);

    const detailResult = await $`bun --no-env-file src/index.ts listing --id ${testListingId} --format json`
      .env(cliEnvironment()).text();
    const detailData = parseJSONOutput(detailResult);
    
    expect(detailData).toHaveProperty('id', testListingId);
    expect(detailData).toHaveProperty('title');
    expect(detailData).toHaveProperty('price');
    expect(detailData).toHaveProperty('description');
    expect(detailData).toHaveProperty('images');
    expect(Array.isArray(detailData.images)).toBe(true);
    expect(detailData).toHaveProperty('seller');
    if (detailData.seller !== null) expect(typeof detailData.seller.name).toBe('string');
    expect(detailData).toHaveProperty('url');
    
    log(`Got details for: "${detailData.title}"`);
    log(`Description length: ${detailData.description?.length || 0} chars`);
    log(`Images found: ${detailData.images.length}`);
  }, 120000);

  liveTest(`should return listing details in markdown format${skipReason}`, async () => {
    const testListingId = await findTestListingId();
    const result = await $`bun --no-env-file src/index.ts listing --id ${testListingId} --format markdown`
      .env(cliEnvironment()).text();
    
    expect(result).toContain('# Facebook Marketplace Listing');
    expect(result).toContain(testListingId);
    
    log('Markdown format listing details retrieved');
  }, 120000);
});

describe('E2E: Error Handling', () => {
  liveTest(`should handle invalid listing ID gracefully${skipReason}`, async () => {
    log('E2E: Testing error handling for invalid ID...');
    
    let error: any;
    try {
      await $`bun --no-env-file src/index.ts listing --id 000000000000000 --format json`
        .env(cliEnvironment()).text();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(error.exitCode).toBe(1);
  }, 60000);

  test('should require query parameter for search', async () => {
    log('E2E: Testing validation...');
    
    let error: any;
    try {
      await $`bun --no-env-file src/index.ts search --limit 5`.env(cliEnvironment()).text();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(error.exitCode).not.toBe(0);
  }, 30000);
});

describe('E2E: Command Output Validation', () => {
  liveTest(`search should return valid JSON${skipReason}`, async () => {
    const result = await $`bun --no-env-file src/index.ts search --query "phone" --limit 2 --format json`
      .env(cliEnvironment()).text();
    
    expect(() => parseJSONOutput(result)).not.toThrow();

    const data = parseJSONOutput(result);
    expect(data).toHaveProperty('listings');
    
    if (data.listings.length > 0) {
      expect(typeof data.listings[0].id).toBe('string');
      expect(typeof data.listings[0].title).toBe('string');
      if (data.listings[0].price !== null) expect(typeof data.listings[0].price).toBe('number');
    }
    
    log('JSON output is valid');
  }, 120000);

  liveTest(`search should complete without hanging${skipReason}`, async () => {
    log('E2E: Testing Marketplace search completion...');

    await $`bun --no-env-file src/index.ts search --query "book" --limit 1`.env(cliEnvironment()).quiet();
    log('Marketplace search completed successfully');
  }, 120000);
});
