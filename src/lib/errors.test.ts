import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import type { spawn } from 'node:child_process';
import { classify, describeFailure, Failure } from './errors';
import { AgentBrowserError } from './agent-browser';
import { manualChrome } from './chrome-connection';
import { ensureSessionDir } from '../config';

test('classification uses explicit codes, never message wording', () => {
  const failure = new Failure('NAVIGATION', new Error('timeout'));
  expect(classify(failure)).toBe(failure);
  // Wording that used to steer the regexes no longer changes the code.
  for (const message of ['locked profile','verification','selector','Marketplace','Listing not found']) {
    const cause = new Error(message);
    expect(classify(cause).code).toBe('INTERNAL');
    expect(classify(cause,'NAVIGATION').code).toBe('NAVIGATION');
    expect(classify(cause).cause).toBe(cause);
  }
  expect(classify(new AgentBrowserError('agent-browser batch failed')).code).toBe('BROWSER');
  const detailed = new Failure('PROFILE', undefined, 'Facebook CLI profile is locked.');
  expect(detailed.message).toBe('Facebook CLI profile is locked.');
  expect(describeFailure(detailed).message).toBe('Dedicated Chrome profile unavailable');
});

test('origins that regexes used to misclassify carry their own codes', async () => {
  const exited = Object.assign(new EventEmitter(), { kill: () => true });
  const pending = manualChrome({executable:'x',profile:'y'}, (() => exited) as unknown as typeof spawn, {}, new AbortController().signal);
  exited.emit('exit', 1);
  await expect(pending).rejects.toMatchObject({ code: 'BROWSER' });
  expect(() => ensureSessionDir('/tmp/x', 'win32')).toThrow(expect.objectContaining({ code: 'PROFILE' }));
});

import { renderFailure } from './errors';
test('failure diagnostics hide private data and default stacks', () => {
  for (const message of ['session expired','locked profile']) {
    const error = new Error(message + ' private.example');
    expect(renderFailure(error).split('\n')).toHaveLength(1);
    expect(renderFailure(error,true)).not.toContain('private.example');
    expect(renderFailure(error,true)).toContain('.ts:');
  }
});

test('command errors are a single parseable JSON document', () => {
  for (const args of [[], ['--query','x','--min-price','2','--max-price','1']]) {
    const result = Bun.spawnSync([process.execPath,'--no-env-file','src/index.ts','search','--format','json',...args]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout.length).toBe(0);
    expect(JSON.parse(result.stderr.toString()).error.recovery).toBeTruthy();
  }
});
