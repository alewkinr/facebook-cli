import { expect, test } from 'bun:test';
import { classify, Failure } from './errors';

test('failure categories retain causes', () => {
  for (const [message,code] of [['locked profile','PROFILE'],['verification','AUTH'],['selector','SCRAPE']] as const) {
    const cause = new Error(message);
    expect(classify(cause).code).toBe(code);
    expect(classify(cause).cause).toBe(cause);
  }
  const failure = new Failure('NAVIGATION', new Error('timeout'));
  expect(classify(failure)).toBe(failure);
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
