import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import {
  AgentBrowserAdapter,
  AgentBrowserError,
  AgentBrowserProcessRunner,
  buildChildEnvironment,
  createSessionId,
  mapCookiesToCommands,
  readAgentBrowserConfig,
  resolveAgentBrowserConfig,
  resolveAgentBrowserExecutable,
  validateSessionId,
  type SpawnFunction,
} from './agent-browser';

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  killed = false;
  readonly killSignals: NodeJS.Signals[] = [];

  constructor(
    private readonly response: {
      stdout?: string;
      stderr?: string;
      exitCode?: number;
      hang?: boolean;
      stdinErrorCode?: string;
    },
  ) {
    super();
    this.stdin.on('finish', () => {
      if (this.response.hang) return;
      if (this.response.stdinErrorCode) {
        const error = new Error('simulated stdin failure') as NodeJS.ErrnoException;
        error.code = this.response.stdinErrorCode;
        this.stdin.emit('error', error);
      }
      if (this.response.stdout) this.stdout.write(this.response.stdout);
      if (this.response.stderr) this.stderr.write(this.response.stderr);
      this.stdout.end();
      this.stderr.end();
      queueMicrotask(() => this.emit('close', this.response.exitCode ?? 0));
    });
  }

  kill(signal: NodeJS.Signals = 'SIGTERM'): boolean {
    this.killed = true;
    this.killSignals.push(signal);
    if (this.response.hang && signal === 'SIGKILL') {
      queueMicrotask(() => this.emit('close', null));
    }
    return true;
  }
}

function fakeSpawner(
  response: ConstructorParameters<typeof FakeChild>[0],
  observed: {
    command?: string;
    args?: readonly string[];
    options?: Parameters<SpawnFunction>[2];
    input?: string;
  } = {},
): SpawnFunction {
  return ((command, args, options) => {
    observed.command = command;
    observed.args = args;
    observed.options = options;
    const child = new FakeChild(response);
    child.stdin.on('data', (chunk) => { observed.input = `${observed.input ?? ''}${chunk.toString()}`; });
    return child as never;
  }) as SpawnFunction;
}

describe('agent-browser configuration and process boundary', () => {
  test('ships agent-browser without the removed browser dependency', () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dir, '../../package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      scripts?: Record<string, string>;
      engines?: Record<string, string>;
    };
    const legacyBrowserPackage = ['play', 'wright'].join('');

    expect(manifest.dependencies?.['agent-browser']).toBe('0.36.0');
    expect(manifest.dependencies).not.toHaveProperty(legacyBrowserPackage);
    expect(manifest.scripts?.build).not.toContain(legacyBrowserPackage);
    expect(manifest.scripts?.['browser:install']).toStartWith('bun ');
    expect(manifest.scripts?.['browser:doctor']).toStartWith('bun ');
    expect(manifest.engines).toEqual({ bun: '>=1.3.0' });
    expect(existsSync(join(import.meta.dir, '../../node_modules', legacyBrowserPackage))).toBe(false);
  });

  test('resolves the executable and packaged config independently of the caller cwd', () => {
    const executable = resolveAgentBrowserExecutable();
    const configPath = resolveAgentBrowserConfig();

    expect(executable.startsWith('/')).toBe(true);
    expect(executable).toEndWith('/node_modules/agent-browser/bin/agent-browser.js');
    expect(configPath.startsWith('/')).toBe(true);
    expect(configPath).toEndWith('/agent-browser.json');
    expect(readAgentBrowserConfig()).toMatchObject({
      profile: null,
      restore: null,
      state: null,
      extensions: [],
      provider: null,
      proxy: null,
      cdp: null,
      executablePath: null,
    });
  });

  test('launches the pinned shim through Bun when node is absent from PATH', () => {
    const environment = buildChildEnvironment({
      ...process.env,
      PATH: '/definitely-no-node-on-this-path',
    });
    const result = spawnSync(process.execPath, [resolveAgentBrowserExecutable(), '--version'], {
      encoding: 'utf8',
      env: environment,
      timeout: 10000,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0.36.0');
  });

  test('allowlists runtime variables and drops Facebook and agent-browser overrides', () => {
    const environment = buildChildEnvironment({
      PATH: '/bin',
      HOME: '/tmp/home',
      TMPDIR: '/tmp',
      FACEBOOK_EMAIL: 'email@example.com',
      FACEBOOK_PASSWORD: 'password-sentinel',
      FACEBOOK_SESSION_DIR: '/tmp/session',
      AGENT_BROWSER_CONFIG: '/tmp/unsafe.json',
      AGENT_BROWSER_PROFILE: '/tmp/unsafe-profile',
      AGENT_BROWSER_RESTORE: 'true',
      AGENT_BROWSER_PROVIDER: 'browserbase',
      AGENT_BROWSER_PROXY: 'http://proxy.invalid',
      AGENT_BROWSER_CDP: '9222',
      AGENT_BROWSER_EXECUTABLE_PATH: '/tmp/chrome',
      DISPLAY: ':99',
      WAYLAND_DISPLAY: 'wayland-1',
      XAUTHORITY: '/tmp/xauthority',
      XDG_RUNTIME_DIR: '/run/user/1000',
    });

    expect(environment).toEqual({
      PATH: '/bin',
      HOME: '/tmp/home',
      TMPDIR: '/tmp',
      DISPLAY: ':99',
      WAYLAND_DISPLAY: 'wayland-1',
      XAUTHORITY: '/tmp/xauthority',
      XDG_RUNTIME_DIR: '/run/user/1000',
    });
  });

  test('validates and generates deterministic-shape session ids', () => {
    const session = createSessionId('facebook cli/test');
    expect(session).toMatch(/^facebook-cli-test-[A-Za-z0-9]+$/);
    expect(validateSessionId(session)).toBe(session);
    expect(() => validateSessionId('bad/session')).toThrow();
    expect(() => validateSessionId('')).toThrow();
  });

  test('passes commands over stdin and uses JSON only for observations', async () => {
    const observed: {
      command?: string;
      args?: readonly string[];
      options?: Parameters<SpawnFunction>[2];
      input?: string;
    } = {};
    const spawnImpl = fakeSpawner({ stdout: '{"result":"ok"}' }, observed);
    const runner = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'test-session',
      spawnImpl,
    });

    await expect(runner.runObservedBatch([['get', 'url']])).resolves.toEqual({ result: 'ok' });
    expect(observed.command).toBe(process.execPath);
    expect(observed.args?.[0]).toBe('/tmp/agent-browser.js');
    expect(observed.args).toContain('--json');
    expect(observed.input).toBe('[["get","url"]]');
    expect(observed.options?.detached).toBe(process.platform !== 'win32');
    expect(observed.options?.env).not.toHaveProperty('FACEBOOK_PASSWORD');
  });

  test('reports malformed JSON and sanitizes failing sensitive output', async () => {
    const malformed = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'malformed',
      spawnImpl: fakeSpawner({ stdout: 'not-json' }),
    });
    await expect(malformed.runObservedBatch([['get', 'url']])).rejects.toThrow(AgentBrowserError);

    const sentinel = 'sensitive-sentinel-value';
    const failing = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'failing-sensitive',
      spawnImpl: fakeSpawner({ stderr: `backend echoed ${sentinel}`, exitCode: 2 }),
    });
    await expect(failing.runSensitiveBatch([['fill', '#password', sentinel]], [sentinel]))
      .rejects.toThrow(/agent-browser sensitive batch failed/);
    await expect(failing.runSensitiveBatch([['fill', '#password', sentinel]], [sentinel]))
      .rejects.not.toThrow(sentinel);
  });

  test('keeps sensitive command values out of argv, environment, and surfaced failures', async () => {
    const sentinel = 'argv-secret-sentinel';
    const observed: Parameters<typeof fakeSpawner>[1] = {};
    const runner = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'sensitive-argv',
      spawnImpl: fakeSpawner({}, observed),
    });

    await runner.runSensitiveBatch([['fill', '#password', sentinel]], [sentinel]);

    expect(observed.input).toContain(sentinel);
    expect(JSON.stringify(observed.args)).not.toContain(sentinel);
    expect(JSON.stringify(observed.options?.env)).not.toContain(sentinel);

    const failed = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'sensitive-argv-failure',
      spawnImpl: fakeSpawner({ stderr: sentinel, exitCode: 2 }),
    });
    await expect(failed.runSensitiveBatch([['fill', '#password', sentinel]], [sentinel]))
      .rejects.not.toThrow(sentinel);
  });

  test('times out and terminates a stuck child process', async () => {
    let child: FakeChild | undefined;
    const spawnImpl = ((command, args, options) => {
      child = new FakeChild({ hang: true });
      return child as never;
    }) as SpawnFunction;
    const runner = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'timeout-test',
      timeoutMs: 10,
      terminationGraceMs: 10,
      spawnImpl,
    });

    await expect(runner.runObservedBatch([['wait', '1000']])).rejects.toThrow('timed out');
    expect(child?.killed).toBe(true);
    expect(child?.killSignals).toEqual(['SIGTERM', 'SIGKILL']);
  });

  test('handles stdin EPIPE when agent-browser exits before consuming a batch', async () => {
    const runner = new AgentBrowserProcessRunner({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'fast-exit-test',
      spawnImpl: fakeSpawner({
        stderr: 'agent-browser exited before reading commands',
        exitCode: 2,
        stdinErrorCode: 'EPIPE',
      }),
    });

    await expect(runner.runObservedBatch([['get', 'url']]))
      .rejects.toThrow('agent-browser exited before reading commands');
  });
});

describe('agent-browser cookie conversion', () => {
  test('maps supported attributes and omits partitioned cookies without exposing them', () => {
    const mapping = mapCookiesToCommands([
      {
        name: 'session',
        value: 'cookie-value',
        domain: '.facebook.com',
        path: '/',
        expires: 123.75,
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      },
      { name: 'session-cookie', value: 'no-expiry', expires: -1 },
      { name: 'partitioned', value: 'not-injected', partitionKey: 'https://facebook.com' },
    ]);

    expect(mapping.omittedPartitioned).toBe(1);
    expect(mapping.commands).toEqual([
      [
        'cookies', 'set', 'session', 'cookie-value',
        '--domain', '.facebook.com', '--path', '/', '--httpOnly', '--secure',
        '--sameSite', 'Lax', '--expires', '123',
      ],
      ['cookies', 'set', 'session-cookie', 'no-expiry'],
    ]);
    expect(JSON.stringify(mapping.commands)).not.toContain('partitioned');
    expect(JSON.stringify(mapping.commands)).not.toContain('not-injected');
  });
});

describe('agent-browser adapter', () => {
  test('closes its unique session deterministically', async () => {
    const calls: string[][] = [];
    const spawnImpl = ((command, args, options) => {
      const child = new FakeChild({ stdout: '{"result":"ok"}' });
      child.stdin.on('data', (chunk) => {
        if (chunk.length > 0) {
          const commands = JSON.parse(chunk.toString()) as string[][];
          calls.push(...commands);
        }
      });
      const executableCommand = args.at(-1);
      if (executableCommand === 'close') calls.push(['close']);
      return child as never;
    }) as SpawnFunction;
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'close-test',
      viewport: { width: 1280, height: 720 },
      spawnImpl,
    });

    await adapter.launch();
    await adapter.close();
    await adapter.close();
    expect(calls).toEqual([
      ['open'],
      ['set', 'viewport', '1280', '720'],
      ['close'],
    ]);
  });

  test('retries a transient close failure before clearing session state', async () => {
    let closeAttempts = 0;
    const spawnImpl = ((command, args) => {
      if (args.at(-1) === 'close') {
        closeAttempts += 1;
        return new FakeChild(closeAttempts === 1
          ? { stderr: 'temporary close failure', exitCode: 2 }
          : {}) as never;
      }
      return new FakeChild({ stdout: '{"result":"ok"}' }) as never;
    }) as SpawnFunction;
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'close-retry-test',
      spawnImpl,
    });

    await adapter.launch();
    await adapter.close();
    await adapter.close();

    expect(closeAttempts).toBe(2);
  });

  test('keeps session state retryable after close attempts are exhausted', async () => {
    let closeAttempts = 0;
    const spawnImpl = ((command, args) => {
      if (args.at(-1) === 'close') {
        closeAttempts += 1;
        return new FakeChild(closeAttempts <= 2
          ? { stderr: 'persistent close failure', exitCode: 2 }
          : {}) as never;
      }
      return new FakeChild({ stdout: '{"result":"ok"}' }) as never;
    }) as SpawnFunction;
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'close-retry-state-test',
      spawnImpl,
    });

    await adapter.launch();
    await expect(adapter.close()).rejects.toThrow(AgentBrowserError);
    await adapter.close();

    expect(closeAttempts).toBe(3);
  });

  test('closes a partially launched session when browser setup fails', async () => {
    const calls: string[][] = [];
    const spawnImpl = ((command, args) => {
      const directCommand = args.at(-1);
      if (directCommand === 'close') {
        calls.push(['close']);
        return new FakeChild({}) as never;
      }

      const child = new FakeChild({ stderr: 'viewport failed', exitCode: 2 });
      child.stdin.on('data', (chunk) => {
        calls.push(...JSON.parse(chunk.toString()) as string[][]);
      });
      return child as never;
    }) as SpawnFunction;
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'partial-launch',
      spawnImpl,
    });

    await expect(adapter.launch()).rejects.toThrow('viewport failed');
    expect(calls).toEqual([
      ['open'],
      ['set', 'viewport', '1920', '1080'],
      ['close'],
    ]);
    await adapter.close();
    expect(calls.filter((call) => call[0] === 'close')).toHaveLength(1);
  });

  test('reads cookies through a private direct JSON response envelope', async () => {
    const sentinel = 'cookie-export-sentinel';
    const cookies = [{ name: 'session', value: sentinel, domain: '.facebook.com' }];
    const observed: Parameters<typeof fakeSpawner>[1] = {};
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'cookie-envelope',
      spawnImpl: fakeSpawner({
        stdout: JSON.stringify({ success: true, data: { cookies } }),
      }, observed),
    });

    await expect(adapter.getCookies()).resolves.toEqual(cookies);
    expect(observed.args).toContain('--json');
    expect(observed.args).toContain('cookies');
    expect(observed.args).not.toContain('batch');
    expect(JSON.stringify(observed.args)).not.toContain(sentinel);
    expect(JSON.stringify(observed.options?.env)).not.toContain(sentinel);
    expect(observed.input ?? '').not.toContain(sentinel);

    const failingAdapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'cookie-envelope-failure',
      spawnImpl: fakeSpawner({ stderr: sentinel, exitCode: 2 }),
    });
    await expect(failingAdapter.getCookies()).rejects.not.toThrow(sentinel);
  });

  test('keeps injected cookie names and values in sensitive stdin only', async () => {
    const sentinelName = 'cookie-name-sentinel';
    const sentinelValue = 'cookie-value-sentinel';
    const observed: Parameters<typeof fakeSpawner>[1] = {};
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'cookie-injection-boundary',
      spawnImpl: fakeSpawner({}, observed),
    });

    await adapter.setCookies([{
      name: sentinelName,
      value: sentinelValue,
      domain: '.facebook.com',
      path: '/',
      secure: true,
    }]);

    expect(observed.input).toContain(sentinelName);
    expect(observed.input).toContain(sentinelValue);
    expect(observed.args).not.toContain('--json');
    expect(JSON.stringify(observed.args)).not.toContain(sentinelName);
    expect(JSON.stringify(observed.args)).not.toContain(sentinelValue);
    expect(JSON.stringify(observed.options?.env)).not.toContain(sentinelName);
    expect(JSON.stringify(observed.options?.env)).not.toContain(sentinelValue);
  });

  test('requires explicit launch before navigation', async () => {
    const adapter = new AgentBrowserAdapter({
      executablePath: '/tmp/agent-browser.js',
      configPath: '/tmp/agent-browser.json',
      session: 'explicit-launch',
      spawnImpl: fakeSpawner({ stdout: '{"result":"ok"}' }),
    });

    await expect(adapter.navigate('https://example.com')).rejects.toThrow('must be launched');
  });

  test('runs a real sensitive success and failure sentinel without exposing it', async () => {
    const sentinel = `agent-browser-secret-${Date.now()}`;
    const adapter = new AgentBrowserAdapter({ session: createSessionId('sentinel') });
    try {
      await adapter.launch();
      await expect(adapter.evaluate(JSON.stringify(sentinel), true)).resolves.toBeUndefined();

      const failingExpression = `throw new Error(${JSON.stringify(sentinel)})`;
      await expect(adapter.evaluate(failingExpression, true)).rejects.not.toThrow(sentinel);
    } finally {
      await adapter.close();
    }
  }, 120000);

  test('navigates, interacts, evaluates, and reads state from a local data page', async () => {
    const page = `data:text/html,${encodeURIComponent('<!doctype html><title>Adapter smoke</title><input id="name"><button id="button" onclick="document.body.dataset.clicked = document.querySelector(\'#name\').value">Save</button>')}`;
    const adapter = new AgentBrowserAdapter({ session: createSessionId('smoke') });
    try {
      await adapter.launch();
      await adapter.navigate(page);
      await adapter.fill('#name', 'Ramil');
      await adapter.click('#button');
      const state = await adapter.evaluate<{ clicked: string; title: string }>(
        '({ clicked: document.body.dataset.clicked, title: document.title })',
      );
      expect(state).toEqual({ clicked: 'Ramil', title: 'Adapter smoke' });
      expect(await adapter.getText('body')).toContain('Save');
      expect(await adapter.getUrl()).toContain('data:text/html');
    } finally {
      await adapter.close();
    }
  }, 120000);
});

afterAll(async () => {
  // The adapter tests use unique sessions and close each one in a finally block.
});
