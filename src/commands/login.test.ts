import { expect, test, mock } from 'bun:test';
import { EventEmitter } from 'node:events';
import type { spawn } from 'node:child_process';
import { runLoginCommand } from './login';
import { AgentBrowserProcessRunner } from '../lib/agent-browser';

test('manual Chrome waits for exit and Marketplace reuses its exact profile', async () => {
  const chrome = { executable: '/test/Google Chrome', profile: '/test/private profile' };
  const child = new EventEmitter();
  const launch = mock((..._args: unknown[]) => child);
  let finished = false;
  const verify = mock(async () => {});
  const pending = runLoginCommand(chrome, launch as unknown as typeof spawn, verify, new AbortController().signal)
    .then(() => { finished = true; });
  await Promise.resolve();
  expect(finished).toBe(false);
  expect(verify).not.toHaveBeenCalled();
  const [program, args, options] = launch.mock.calls[0]!;
  expect(program).toBe(chrome.executable);
  expect(args).toEqual(['--user-data-dir=/test/private profile', '--no-first-run', '--no-default-browser-check', 'https://www.facebook.com/']);
  expect(options).not.toHaveProperty('timeout');
  child.emit('exit', 0);
  await pending;
  expect(finished).toBe(true);
  expect(verify).toHaveBeenCalledTimes(1);
});

test('login rejects when the session check after Chrome exits fails', async () => {
  const child = new EventEmitter();
  const launch = (() => child) as unknown as typeof spawn;
  const verify = mock(async () => { throw new Error('Facebook session missing. Run facebook-cli login.'); });
  const pending = runLoginCommand({executable:'fixture',profile:'fixture'}, launch, verify, new AbortController().signal);
  await Promise.resolve();
  child.emit('exit', 0);
  await expect(pending).rejects.toThrow('facebook-cli login');
  expect(verify).toHaveBeenCalledTimes(1);
});

test('interrupted login skips the session check', async () => {
  const source = new AbortController();
  const child = Object.assign(new EventEmitter(), {kill: mock(() => child.emit('exit',0))});
  const launch = (() => child) as unknown as typeof spawn;
  const verify = mock(async () => {});
  const pending = runLoginCommand({executable:'fixture',profile:'fixture'}, launch, verify, source.signal);
  await Promise.resolve();
  source.abort();
  await pending;
  expect(verify).not.toHaveBeenCalled();
});

test('attached commands use the specified endpoint without launching a browser', () => {
  const runner = new AgentBrowserProcessRunner();
  runner.bindChrome('ws://127.0.0.1:9222/devtools/browser/test', '1234');
  const argv = runner.buildArguments(true);
  expect(argv[argv.indexOf('--cdp') + 1]).toBe('ws://127.0.0.1:9222/devtools/browser/test');
  expect(argv).not.toContain('--profile');
  expect(argv).not.toContain('--executable-path');
  expect(argv).not.toContain('--user-agent');
});

import { manualChrome } from '../lib/chrome-connection';
import { listenForInterrupts } from '../lib/interrupt';

test('interruption stops only the owned manual Chrome child', async () => {
  const events = new EventEmitter();
  const source = new AbortController();
  const dispose = listenForInterrupts(events as typeof process, source);
  const child = Object.assign(new EventEmitter(), {kill: mock(() => child.emit('exit',0))});
  const launch = (() => child) as unknown as typeof spawn;
  const pending = manualChrome({executable:'fixture',profile:'fixture'},launch,{},source.signal);
  events.emit('SIGINT');
  await pending;
  dispose();
  expect(child.kill).toHaveBeenCalledTimes(1);
  expect(events.listenerCount('SIGTERM')).toBe(0);
});
