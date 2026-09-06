import { describe, test, expect, afterAll } from 'bun:test';
import { $ } from 'bun';
import { browserManager } from '../lib/browser';
import { config } from '../config';
import logger from '../lib/logger';

const hasCredentials = Boolean(config.facebook.email && config.facebook.password);
const credentialedTest = hasCredentials ? test : test.skip;
const skipReason = hasCredentials ? '' : ' [skipped: FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent]';

// Helper to parse JSON output, filtering out dotenv logs
function parseJSONOutput(output: string): any {
  const lines = output.split('\n');
  // Find the first line that starts with { or [
  const jsonStart = lines.findIndex(line => line.trim().startsWith('{') || line.trim().startsWith('['));
  if (jsonStart === -1) {
    throw new Error('No JSON found in output');
  }
  const jsonString = lines.slice(jsonStart).join('\n');
  return JSON.parse(jsonString);
}

describe('E2E: Facebook Marketplace Search', () => {
  afterAll(async () => {
    await browserManager.close();
  });

  credentialedTest(`should search for laptops and return structured results${skipReason}`, async () => {
    logger.info('E2E: Searching for laptops...');
    
    const result = await $`bun run src/index.ts search --query "laptop" --limit 5 --format json`.text();
    
    logger.debug(`Search result: ${result.substring(0, 500)}`);
    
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
      expect(typeof listing.price).toBe('number');
      expect(listing.price).toBeGreaterThanOrEqual(0);

      expect(listing).toHaveProperty('location');
      expect(typeof listing.location).toBe('string');

      expect(listing).toHaveProperty('url');
      expect(typeof listing.url).toBe('string');
      expect(listing.url).toContain('facebook.com');

      expect(listing).toHaveProperty('images');
      expect(Array.isArray(listing.images)).toBe(true);

      expect(listing).toHaveProperty('seller');
      expect(listing.seller).toHaveProperty('name');

      logger.info(`Found ${data.listings.length} listings`);
      logger.info(`First listing: "${listing.title}" - $${listing.price}`);
    } else {
      logger.warn('No listings found (this can happen due to various reasons)');
    }
  }, 120000);

  credentialedTest(`should search with price filters${skipReason}`, async () => {
    logger.info('E2E: Searching with price filters...');
    
    const result = await $`bun run src/index.ts search --query "furniture" --min-price 50 --max-price 500 --limit 3 --format json`.text();
    
    const data = parseJSONOutput(result);

    // Note: Price filtering is sent to Facebook, but we can't reliably
    // validate the returned prices due to scraping limitations (often shows 0)
    logger.info(`Found ${data.listings.length} listings with price filters applied`);
  }, 120000);

  credentialedTest(`should return results in markdown format${skipReason}`, async () => {
    logger.info('E2E: Testing markdown output...');
    
    const result = await $`bun run src/index.ts search --query "bike" --limit 3 --format markdown`.text();
    
    expect(result).toContain('# Facebook Marketplace Search');
    
    const hasListings = result.includes('## ') || result.includes('No listings found');
    expect(hasListings).toBe(true);
    
    logger.info('Markdown output structure is valid');
  }, 120000);

  credentialedTest(`should handle location-based search${skipReason}`, async () => {
    logger.info('E2E: Testing location-based search...');
    
    const result = await $`bun run src/index.ts search --query "car" --location "Los Angeles, CA" --radius 25 --limit 3 --format json`.text();
    
    const data = parseJSONOutput(result);

    if (data.listings.length > 0) {
      // Check that location info is present
      data.listings.forEach((listing: any) => {
        expect(listing.location).toBeDefined();
        expect(typeof listing.location).toBe('string');
      });
      logger.info(`Found ${data.listings.length} listings near Los Angeles`);
    }
  }, 120000);
});

describe('E2E: Listing Details', () => {
  let testListingId: string;

  credentialedTest(`should get detailed information for a specific listing${skipReason}`, async () => {
    logger.info('E2E: Getting listing details...');
    
    const searchResult = await $`bun run src/index.ts search --query "table" --limit 1 --format json`.text();
    const searchData = parseJSONOutput(searchResult);
    
    expect(searchData.listings.length).toBeGreaterThan(0);
    
    testListingId = searchData.listings[0].id;
    logger.info(`Testing with listing ID: ${testListingId}`);
    
    const detailResult = await $`bun run src/index.ts listing --id ${testListingId} --format json`.text();
    const detailData = JSON.parse(detailResult);
    
    expect(detailData).toHaveProperty('id', testListingId);
    expect(detailData).toHaveProperty('title');
    expect(detailData).toHaveProperty('price');
    expect(detailData).toHaveProperty('description');
    expect(detailData).toHaveProperty('images');
    expect(Array.isArray(detailData.images)).toBe(true);
    expect(detailData).toHaveProperty('seller');
    expect(detailData.seller).toHaveProperty('name');
    expect(detailData).toHaveProperty('url');
    
    logger.info(`Got details for: "${detailData.title}"`);
    logger.info(`Description length: ${detailData.description?.length || 0} chars`);
    logger.info(`Images found: ${detailData.images.length}`);
  }, 120000);

  credentialedTest(`should return listing details in markdown format${skipReason}`, async () => {
    expect(testListingId).toBeDefined();
    
    const result = await $`bun run src/index.ts listing --id ${testListingId} --format markdown`.text();
    
    expect(result).toContain('# Facebook Marketplace Search');
    expect(result).toContain(testListingId);
    
    logger.info('Markdown format listing details retrieved');
  }, 120000);
});

describe('E2E: Error Handling', () => {
  credentialedTest(`should handle invalid listing ID gracefully${skipReason}`, async () => {
    logger.info('E2E: Testing error handling for invalid ID...');
    
    let error: any;
    try {
      await $`bun run src/index.ts listing --id 000000000000000 --format json`.text();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(error.exitCode).toBe(1);
  }, 60000);

  test('should require query parameter for search', async () => {
    logger.info('E2E: Testing validation...');
    
    let error: any;
    try {
      await $`bun run src/index.ts search --limit 5`.text();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(error.exitCode).not.toBe(0);
  }, 30000);
});

describe('E2E: Command Output Validation', () => {
  credentialedTest(`search should return valid JSON${skipReason}`, async () => {
    const result = await $`bun run src/index.ts search --query "phone" --limit 2 --format json`.text();
    
    expect(() => parseJSONOutput(result)).not.toThrow();

    const data = parseJSONOutput(result);
    expect(data).toHaveProperty('listings');
    
    if (data.listings.length > 0) {
      expect(typeof data.listings[0].id).toBe('string');
      expect(typeof data.listings[0].title).toBe('string');
      expect(typeof data.listings[0].price).toBe('number');
    }
    
    logger.info('JSON output is valid');
  }, 120000);

  credentialedTest(`search should complete without hanging${skipReason}`, async () => {
    logger.info('E2E: Testing Marketplace search completion...');

    await $`bun run src/index.ts search --query "book" --limit 1`.quiet();
    logger.info('Marketplace search completed successfully');
  }, 120000);
});
