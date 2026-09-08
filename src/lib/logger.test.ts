import { afterEach, beforeEach, expect, test } from 'bun:test';

import logger from './logger';

const originalConsoleError = console.error;
const originalConsoleLog = console.log;
let stderr: string[];
let stdout: string[];

beforeEach(() => {
  stderr = [];
  stdout = [];
  console.error = (...args: unknown[]) => { stderr.push(args.join(' ')); };
  console.log = (...args: unknown[]) => { stdout.push(args.join(' ')); };
});

afterEach(() => {
  console.error = originalConsoleError;
  console.log = originalConsoleLog;
});

test('writes debug and informational diagnostics only to stderr', () => {
  logger.debug('debug diagnostic');
  logger.info('info diagnostic');

  expect(stderr.join('\n')).toContain('debug diagnostic');
  expect(stderr.join('\n')).toContain('info diagnostic');
  expect(stdout).toEqual([]);
});
