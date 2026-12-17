import { Failure } from './errors';
import { spawn, spawnSync } from 'node:child_process';
import { lstatSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromeProfileArgs, profileInUse } from './chrome';

type Chrome = { executable: string; profile: string };
const locked = 'Facebook CLI profile is locked. Quit the dedicated Chrome instance or finish the other command and retry.';

export function verifyListener(chrome: Chrome, pid: string, port: number): void {
  const command = spawnSync('ps', ['-ww', '-p', pid, '-o', 'command='], { encoding: 'utf8' }).stdout?.trim();
  const listener = spawnSync('lsof', ['-nP', '-a', '-p', pid, '-iTCP:' + port, '-sTCP:LISTEN', '-Fn'],
    { encoding: 'utf8' }).stdout;
  if (!command?.startsWith(chrome.executable + ' ')
    || !(' ' + command + ' ').includes(' --user-data-dir=' + chrome.profile + ' ')
    || !listener?.split('\n').includes('n127.0.0.1:' + port)) {
    throw new Failure('PROFILE', undefined, locked);
  }
}

async function request(port: number, path: string, method = 'GET') {
  const response = await fetch(`http://127.0.0.1:${port}/json/${path}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Failure('BROWSER', undefined, 'Dedicated Chrome connection failed. Quit that instance and retry.');
  return response;
}

export async function attachChrome(chrome: Chrome, port = 9222) {
  const lock = join(chrome.profile, 'SingletonLock');
  if (!lstatSync(lock, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Failure('PROFILE', undefined, locked);
  const pid = readlinkSync(lock).match(/-(\d+)$/)?.[1];
  if (!pid) throw new Failure('PROFILE', undefined, locked);
  verifyListener(chrome, pid, port);
  const version = await (await request(port, 'version')).json() as { webSocketDebuggerUrl: string };
  const endpoint = version.webSocketDebuggerUrl;
  if (!endpoint?.startsWith(`ws://127.0.0.1:${port}/devtools/browser/`)) throw new Failure('PROFILE', undefined, locked);
  verifyListener(chrome, pid, port);
  return endpoint;
}

async function launchChrome(chrome: Chrome, headed: boolean, env: NodeJS.ProcessEnv) {
  const child = spawn(chrome.executable, [
    ...chromeProfileArgs(chrome.profile),
    '--remote-debugging-port=0', ...(headed ? [] : ['--headless=new']), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'], env });
  const exited = new Promise<void>(resolve => child.once('close', () => resolve()));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const timeout = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 10000);
    try {
      await exited;
    } finally {
      clearTimeout(timeout);
    }
  };
  try {
    // Chrome reports its unique local endpoint on stderr. Never forward browser logs.
    const endpoint = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Failure('BROWSER', undefined, 'Timed out starting dedicated Chrome.')), 20000);
      const finish = () => clearTimeout(timer);
      child.once('error', error => { finish(); reject(error); });
      child.once('exit', () => { finish(); reject(new Failure('PROFILE', undefined, 'Dedicated Chrome exited during startup. ' + locked)); });
      let tail = '';
      const listen = (data: Buffer) => {
        tail = (tail + data.toString()).slice(-4096);
        const match = tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)\s/i);
        if (!match) return;
        finish();
        child.stderr.off('data', listen);
        child.stderr.resume();
        resolve(match[1]!);
      };
      child.stderr.on('data', listen);
    });
    return { endpoint, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function connectChrome(chrome: Chrome, headed: boolean, env: NodeJS.ProcessEnv, portHint = 9222) {
  const lock = profileInUse(chrome.profile);
  const browser = lock
    ? { endpoint: await attachChrome(chrome, portHint), stop: async () => {} }
    : await launchChrome(chrome, headed, env);
  const port = Number(new URL(browser.endpoint).port);
  try {
    const tab = await (await request(port, 'new?about:blank', 'PUT')).json() as { id: string };
    if (!/^[a-f0-9]+$/i.test(tab.id)) throw new Failure('BROWSER', undefined, 'Chrome did not create a command tab.');
    return {
      endpoint: browser.endpoint,
      target: tab.id,
      async close() {
        if (lock) {
          await request(port, 'close/' + tab.id).then(r => r.text());
          // Chrome acknowledges the request before the target disappears on Linux.
          const deadline = Date.now() + 3000;
          while (Date.now() < deadline) {
            const targets = await (await request(port, 'list')).json() as { id: string }[];
            if (!targets.some(target => target.id === tab.id)) return;
            await delay(50);
          }
          throw new Failure('BROWSER', undefined, 'Chrome did not finish closing the command tab.');
        } else {
          await browser.stop();
        }
      },
    };
  } catch (error) {
    await browser.stop();
    throw error;
  }
}

export async function manualChrome(chrome: Chrome, launch: typeof spawn, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  signal.throwIfAborted();
  const child = launch(chrome.executable, [
    ...chromeProfileArgs(chrome.profile),
    'https://www.facebook.com/',
  ], { stdio: 'ignore', env });
  const stop = () => child.kill('SIGTERM');
  signal.addEventListener('abort', stop, {once:true});
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => {
      if (code === 0) resolve();
      else reject(new Failure('BROWSER', undefined, 'Chrome exited unexpectedly. Close any other dedicated Chrome instance and retry facebook-cli login.'));
    });
  }).finally(() => signal.removeEventListener('abort', stop));
}
