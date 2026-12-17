import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';
import { LocalState } from '../lib/state';
import { runSavedAdd, runSavedList, runSavedRemove, runSavedShow } from './saved';

const root = mkdtempSync(join(tmpdir(), 'fb-saved-'));
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('saved add, show, list and remove round-trip through local state', () => {
  const state = new LocalState(root);
  const out: string[] = [];
  const print = (text: string) => { out.push(text); };
  runSavedAdd('desks', { query: 'desk', 'max-price': 150, limit: 5 }, state, print);
  expect(JSON.parse(out[0]!)).toEqual({ saved: 'desks', filters: { query: 'desk', limit: 5, 'max-price': 150 } });
  runSavedShow('desks', 'json', state, print);
  expect(JSON.parse(out[1]!)).toEqual({ name: 'desks', filters: { query: 'desk', limit: 5, 'max-price': 150 } });
  runSavedList('markdown', state, print);
  expect(out[2]).toContain('## desks\n- **query:** desk');
  runSavedRemove('desks', state, print);
  runSavedList('json', state, print);
  expect(JSON.parse(out[4]!)).toEqual({ searches: {} });
  runSavedList('markdown', state, print);
  expect(out[5]).toContain('No saved searches.');
});

test('saved subcommands are wired into the CLI and report JSON failures', async () => {
  const home = mkdtempSync(join(tmpdir(), 'fb-saved-home-'));
  try {
    const env = { ...process.env, HOME: home, FACEBOOK_LIVE_TESTS: '0' };
    expect(await $`bun --no-env-file src/index.ts saved --help`.env(env).text()).toContain('remove');
    const added = await $`bun --no-env-file src/index.ts saved add desks --query desk`.env(env).text();
    expect(JSON.parse(added).saved).toBe('desks');
    const missing = await $`bun --no-env-file src/index.ts saved show nope`.env(env).nothrow().quiet();
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stderr.toString()).error.code).toBe('SAVED');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
