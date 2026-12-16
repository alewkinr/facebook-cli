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
