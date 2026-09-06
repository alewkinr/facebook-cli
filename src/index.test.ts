import { describe, test, expect } from 'bun:test';
import { $ } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config, validateConfig } from './config';

const hasCredentials = Boolean(config.facebook.email && config.facebook.password);
const credentialedTest = hasCredentials ? test : test.skip;
const skipReason = hasCredentials ? '' : ' [skipped: FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent]';

describe('CLI Integration Tests', () => {
  test('should display help', async () => {
    const result = await $`bun run src/index.ts --help`.text();
    const commandRows = result.split('\n').filter((line) => line.startsWith('  '));

    expect(result).toContain('facebook-cli');
    expect(result).toContain('CLI tool for Facebook Marketplace');
    expect(commandRows).toContain('  search   Search Facebook Marketplace listings');
    expect(commandRows).toContain('  listing  Get detailed information about a specific listing');
    expect(commandRows.some((line) => /^  list\s/.test(line))).toBe(false);
    expect(commandRows.some((line) => /^  read\s/.test(line))).toBe(false);
    expect(commandRows.some((line) => /^  send\s/.test(line))).toBe(false);
  });

  async function expectUnknownCommand(command: string) {
    let error: any;

    try {
      await $`bun run src/index.ts ${command}`.quiet();
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeDefined();
    expect(error.exitCode).not.toBe(0);
    const output = [error.stdout, error.stderr]
      .map((stream: unknown) => stream?.toString() ?? '')
      .join('\n');
    expect(output).toContain(`Unknown command: ${command}`);
  }

  test('list is an unknown command', async () => {
    await expectUnknownCommand('list');
  });

  test('read is an unknown command', async () => {
    await expectUnknownCommand('read');
  });

  test('send is an unknown command', async () => {
    await expectUnknownCommand('send');
  });

  test('should display version', async () => {
    const result = await $`bun run src/index.ts --version`.text();
    expect(result).toContain('1.0.0');
  });

  test('production bundle contains the agent-browser integration without the removed browser dependency', () => {
    const bundle = readFileSync(join(import.meta.dir, '../dist/index.js'), 'utf8');
    const legacyBrowserPackage = ['play', 'wright'].join('');

    expect(bundle).toContain('agent-browser');
    expect(bundle.toLowerCase()).not.toContain(legacyBrowserPackage);
  });

  test('marketplace search --help should work', async () => {
    const result = await $`bun run src/index.ts search --help`.text();
    expect(result).toContain('Search Facebook Marketplace listings');
    expect(result).toContain('--query');
    expect(result).toContain('--format');
  });

  test('should reject missing credentials before browser work', () => {
    const originalEmail = config.facebook.email;
    const originalPassword = config.facebook.password;
    config.facebook.email = '';
    config.facebook.password = '';

    try {
      expect(() => validateConfig()).toThrow('FACEBOOK_EMAIL and FACEBOOK_PASSWORD must be set');
    } finally {
      config.facebook.email = originalEmail;
      config.facebook.password = originalPassword;
    }
  });
});

describe('CLI E2E Tests (requires credentials)', () => {
  credentialedTest(`marketplace search with valid credentials${skipReason}`, async () => {
    const result = await $`bun run src/index.ts search --query laptop --limit 2 --format json`.text();
    const data = JSON.parse(result);
    expect(data).toHaveProperty('listings');
    expect(Array.isArray(data.listings)).toBe(true);
  }, 60000); // 60 second timeout for browser automation

  credentialedTest(`marketplace listing with valid credentials${skipReason}`, async () => {
    const searchResult = await $`bun run src/index.ts search --query chair --limit 1 --format json`.text();
    const data = JSON.parse(searchResult);
    expect(data.listings.length).toBeGreaterThan(0);

    const listingId = data.listings[0].id;
    const result = await $`bun run src/index.ts listing --id ${listingId} --format json`.text();
    const listingData = JSON.parse(result);
    expect(listingData).toHaveProperty('id');
    expect(listingData).toHaveProperty('title');
  }, 60000);
});
