import metadata from '../package.json';
import { describe, test, expect } from 'bun:test';
import { $ } from 'bun';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';


describe('CLI Integration Tests', () => {
  test('should display help', async () => {
    const result = await $`bun --no-env-file src/index.ts --help`.text();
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
      await $`bun --no-env-file src/index.ts ${command}`.quiet();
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
    const result = await $`bun --no-env-file src/index.ts --version`.text();
    expect(result.trim()).toBe('facebook-cli v' + metadata.version);
  });

  test('a fresh production bundle contains agent-browser without the removed browser dependency', async () => {
    const outputDirectory = mkdtempSync(join(tmpdir(), 'facebook-cli-bundle-'));
    try {
      const result = await Bun.build({
        entrypoints: [join(import.meta.dir, 'index.ts')],
        outdir: outputDirectory,
        target: 'node',
        external: ['@bunli/core', 'zod'],
      });
      if (!result.success) {
        throw new Error(result.logs.map((log) => log.message).join('\n'));
      }

      const bundle = readFileSync(join(outputDirectory, 'index.js'), 'utf8');
      const legacyBrowserPackage = ['play', 'wright'].join('');
      expect(bundle).toContain('agent-browser');
      expect(bundle.toLowerCase()).not.toContain(legacyBrowserPackage);
    } finally {
      rmSync(outputDirectory, { recursive: true, force: true });
    }
  });

  test('marketplace search --help should work', async () => {
    const result = await $`bun --no-env-file src/index.ts search --help`.text();
    expect(result).toContain('Search Facebook Marketplace listings');
    expect(result).toContain('--query');
    expect(result).toContain('--format');
  });

  test('login help does not launch Chrome', async () => {
    expect(await $`bun --no-env-file src/index.ts login --help`.text()).toContain('Sign in manually');
  });

  test('should reject invalid numeric search options', async () => {
    const commands = [
      () => $`bun --no-env-file src/index.ts search --query desk --radius=-1`.quiet(),
      () => $`bun --no-env-file src/index.ts search --query desk --limit=1.5`.quiet(),
      () => $`bun --no-env-file src/index.ts search --query desk --min-price=-1`.quiet(),
    ];

    for (const runCommand of commands) {
      let error: any;
      try {
        await runCommand();
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeDefined();
      expect(error.exitCode).not.toBe(0);
    }
  });

  test('should reject an inverted price range before browser work', async () => {
    let error: any;
    try {
      await $`bun --no-env-file src/index.ts search --query desk --min-price 200 --max-price 100`.quiet();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(error.exitCode).toBe(1);
  });
});
