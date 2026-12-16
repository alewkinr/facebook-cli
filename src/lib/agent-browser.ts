import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from '../config';
import { connectChrome } from './chrome-connection';

export type AgentBrowserCommand = readonly string[];

export type BrowserCookieSameSite = 'Strict' | 'Lax' | 'None';

export interface BrowserCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: BrowserCookieSameSite;
  url?: string;
  partitionKey?: string;
}

export interface CookieCommandMapping {
  commands: AgentBrowserCommand[];
  omittedPartitioned: number;
}

export interface AgentBrowserLaunchOptions {
  chrome?: { executable: string; profile: string };
  executablePath?: string;
  runtimePath?: string;
  configPath?: string;
  session?: string;
  headed?: boolean;
  userAgent?: string;
  viewport?: { width: number; height: number };
  timeoutMs?: number;
  terminationGraceMs?: number;
  env?: NodeJS.ProcessEnv;
  spawnImpl?: SpawnFunction;
}

export interface AgentBrowserProcessResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface SpawnedProcess {
  pid?: number;
  stdin: ChildProcessWithoutNullStreams['stdin'];
  stdout: ChildProcessWithoutNullStreams['stdout'];
  stderr: ChildProcessWithoutNullStreams['stderr'];
  once(event: 'error' | 'close', listener: (...args: any[]) => void): this;
  kill(signal?: NodeJS.Signals): boolean;
}

export type SpawnFunction = (
  command: string,
  args: readonly string[],
  options: {
    cwd: string;
    detached: boolean;
    env: NodeJS.ProcessEnv;
    stdio: ['pipe', 'pipe', 'pipe'];
  },
) => SpawnedProcess;

const ALLOWED_CHILD_ENVIRONMENT = new Set([
  'CI',
  'DISPLAY',
  'HOME',
  'LANG',
  'LC_ALL',
  'LOGNAME',
  'PATH',
  'SHELL',
  'TERM',
  'TMPDIR',
  'TMP',
  'TEMP',
  'TZ',
  'USER',
  'WAYLAND_DISPLAY',
  'XAUTHORITY',
  'XDG_CACHE_HOME',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_RUNTIME_DIR',
]);

const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TERMINATION_GRACE_MS = 250;
const SESSION_CLOSE_ATTEMPTS = 2;

function sanitizeOutput(output: string, secrets: readonly string[]): string {
  return secrets.reduce((sanitized, secret) => {
    if (!secret) return sanitized;
    return sanitized.split(secret).join('[REDACTED]');
  }, output);
}

function formatCommandFailure(result: AgentBrowserProcessResult, secrets: readonly string[]): string {
  const detail = sanitizeOutput(result.stderr || result.stdout, secrets).trim();
  return detail
    ? `agent-browser batch failed (exit ${result.exitCode}): ${detail}`
    : `agent-browser batch failed (exit ${result.exitCode})`;
}

function readJsonFile(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function unwrapCommandValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    if (value.length === 1 && isObject(value[0]) && ('result' in value[0] || 'data' in value[0] || 'value' in value[0])) {
      return unwrapCommandValue(value[0]);
    }
    return value;
  }
  if (!isObject(value)) return value;
  if ('result' in value) return unwrapCommandValue(value.result);
  if ('data' in value) return unwrapCommandValue(value.data);
  if ('value' in value) return unwrapCommandValue(value.value);
  return value;
}

function readCommandField(value: unknown, field: string): unknown {
  const unwrapped = unwrapCommandValue(value);
  return isObject(unwrapped) && field in unwrapped ? unwrapped[field] : unwrapped;
}

export function validateSessionId(session: string): string {
  if (!SESSION_ID_PATTERN.test(session)) {
    throw new Error(
      'agent-browser session must start with a letter or number and contain only letters, numbers, dots, underscores, or hyphens',
    );
  }
  return session;
}

export function createSessionId(prefix = 'facebook-cli'): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[^A-Za-z0-9]+/, '') || 'session';
  const session = `${safePrefix}-${randomUUID().replaceAll('-', '')}`;
  return validateSessionId(session.slice(0, 64));
}

export function buildChildEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of ALLOWED_CHILD_ENVIRONMENT) {
    const value = source[name];
    if (value !== undefined) environment[name] = value;
  }
  return environment;
}

function findModuleRelativeFile(fileName: string, moduleUrl: string): string {
  let directory = dirname(fileURLToPath(moduleUrl));
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = join(directory, fileName);
    if (existsSync(candidate)) return resolve(candidate);
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error(`Unable to resolve ${fileName} relative to the adapter module`);
}

export function resolveAgentBrowserConfig(moduleUrl = import.meta.url): string {
  return findModuleRelativeFile('agent-browser.json', moduleUrl);
}

export function resolveAgentBrowserExecutable(): string {
  const packageJson = createRequire(import.meta.url).resolve('agent-browser/package.json');
  return resolve(dirname(packageJson), 'bin', 'agent-browser.js');
}

export function mapCookiesToCommands(cookies: readonly BrowserCookie[]): CookieCommandMapping {
  const commands: AgentBrowserCommand[] = [];
  let omittedPartitioned = 0;

  for (const cookie of cookies) {
    if (cookie.partitionKey !== undefined) {
      omittedPartitioned += 1;
      continue;
    }

    const command = ['cookies', 'set', cookie.name, cookie.value];
    if (cookie.url) command.push('--url', cookie.url);
    if (cookie.domain) command.push('--domain', cookie.domain);
    if (cookie.path) command.push('--path', cookie.path);
    if (cookie.httpOnly) command.push('--httpOnly');
    if (cookie.secure) command.push('--secure');
    if (cookie.sameSite) command.push('--sameSite', cookie.sameSite);
    if (cookie.expires !== undefined && Number.isFinite(cookie.expires) && cookie.expires > 0) {
      command.push('--expires', String(Math.floor(cookie.expires)));
    }
    commands.push(command);
  }

  return { commands, omittedPartitioned };
}

export class AgentBrowserError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AgentBrowserError';
  }
}

export class AgentBrowserProcessRunner {
  readonly executablePath: string;
  readonly runtimePath: string;
  readonly configPath: string;
  readonly session: string;
  private endpoint?: string;
  private target?: string;
  private readonly headed: boolean;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly terminationGraceMs: number;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly spawnImpl: SpawnFunction;

  constructor(options: AgentBrowserLaunchOptions = {}) {
    this.executablePath = options.executablePath ?? resolveAgentBrowserExecutable();
    this.runtimePath = options.runtimePath ?? process.execPath;
    this.configPath = options.configPath ?? resolveAgentBrowserConfig();
    this.session = validateSessionId(options.session ?? createSessionId());

    this.headed = options.headed ?? !config.runtime.headless;
    this.userAgent = options.userAgent ?? config.browser.userAgent;
    this.timeoutMs = options.timeoutMs ?? config.browser.timeout;
    this.terminationGraceMs = options.terminationGraceMs ?? TERMINATION_GRACE_MS;
    this.environment = buildChildEnvironment(options.env);
    this.spawnImpl = options.spawnImpl ?? ((command, args, spawnOptions) =>
      spawn(command, args, spawnOptions) as unknown as SpawnedProcess);
  }

  bindChrome(endpoint: string, target: string): void {
    this.target = target;
    this.endpoint = endpoint;
  }

  buildArguments(jsonOutput: boolean): string[] {
    return [
      ...this.buildGlobalArguments(),
      'batch',
      '--bail',
      ...(jsonOutput ? ['--json'] : []),
    ];
  }

  private buildGlobalArguments(): string[] {
    return [
      '--config',
      this.configPath,
      '--session',
      this.session,
      ...(this.endpoint
        ? ['--cdp', this.endpoint, '--no-pin-tab']
        : ['--headed', String(this.headed), '--user-agent', this.userAgent]),
    ];
  }

  async runObservedBatch(commands: readonly AgentBrowserCommand[]): Promise<unknown> {
    const result = await this.run(commands, true, []);
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout);
    } catch (error) {
      throw new AgentBrowserError('agent-browser returned malformed JSON', { cause: error });
    }
    return this.target && Array.isArray(parsed) ? parsed.slice(1) : parsed;
  }

  async runSensitiveBatch(
    commands: readonly AgentBrowserCommand[],
    secrets: readonly string[] = [],
  ): Promise<void> {
    await this.run(commands, false, secrets);
  }

  async runSensitiveJsonCommand(command: AgentBrowserCommand): Promise<unknown> {
    if (command.length === 0 || command.some((part) => typeof part !== 'string')) {
      throw new AgentBrowserError('agent-browser commands must be non-empty string arrays');
    }

    const result = await this.runProcess(
      [...this.buildGlobalArguments(), '--json', ...command],
      '',
      true,
      [],
      true,
    );
    try {
      return JSON.parse(result.stdout) as unknown;
    } catch {
      throw new AgentBrowserError('agent-browser returned malformed sensitive JSON');
    }
  }

  async runDirect(command: AgentBrowserCommand, secrets: readonly string[] = []): Promise<void> {
    if (command.length === 0 || command.some((part) => typeof part !== 'string')) {
      throw new AgentBrowserError('agent-browser commands must be non-empty string arrays');
    }
    await this.runProcess([...this.buildGlobalArguments(), ...command], '', false, secrets);
  }

  private async run(
    commands: readonly AgentBrowserCommand[],
    jsonOutput: boolean,
    secrets: readonly string[],
  ): Promise<AgentBrowserProcessResult> {
    if (commands.length === 0) throw new AgentBrowserError('agent-browser batch cannot be empty');
    for (const command of commands) {
      if (command.length === 0 || command.some((part) => typeof part !== 'string')) {
        throw new AgentBrowserError('agent-browser commands must be non-empty string arrays');
      }
    }

    // Automatic pinning creates extra tabs on CDP attach. Explicit selection in
    // every --bail batch prevents fallback to a user's tab if ours disappears.
    const batch = this.target ? [['tab', this.target], ...commands] : commands;
    return this.runProcess(this.buildArguments(jsonOutput), JSON.stringify(batch), jsonOutput, secrets);
  }

  private async runProcess(
    argumentsList: readonly string[],
    input: string,
    jsonOutput: boolean,
    secrets: readonly string[],
    sensitiveOutput = false,
  ): Promise<AgentBrowserProcessResult> {
    const child = this.spawnImpl(this.runtimePath, [this.executablePath, ...argumentsList], {
      cwd: dirname(this.configPath),
      detached: process.platform !== 'win32',
      env: this.environment,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const processResult = new Promise<AgentBrowserProcessResult>((resolveResult, reject) => {
      let forceKillTimer: ReturnType<typeof setTimeout> | undefined;
      let forceSettleTimer: ReturnType<typeof setTimeout> | undefined;
      let stdinWriteFailed = false;
      const clearTimers = () => {
        clearTimeout(timer);
        if (forceKillTimer) clearTimeout(forceKillTimer);
        if (forceSettleTimer) clearTimeout(forceSettleTimer);
      };
      const rejectWriteFailure = () => {
        if (settled) return;
        settled = true;
        clearTimers();
        this.terminateProcess(child, 'SIGTERM');
        reject(new AgentBrowserError('failed to write commands to agent-browser'));
      };
      const rejectTimeout = () => {
        if (settled) return;
        settled = true;
        clearTimers();
        reject(new AgentBrowserError(`agent-browser batch timed out after ${this.timeoutMs}ms`));
      };
      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        this.terminateProcess(child, 'SIGTERM');
        forceKillTimer = setTimeout(() => {
          this.terminateProcess(child, 'SIGKILL');
          forceSettleTimer = setTimeout(rejectTimeout, this.terminationGraceMs);
        }, this.terminationGraceMs);
      }, this.timeoutMs);

      child.stdout.on('data', (chunk: Buffer | string) => { stdout += chunk.toString(); });
      child.stderr.on('data', (chunk: Buffer | string) => { stderr += chunk.toString(); });
      child.stdin.once('error', (error: NodeJS.ErrnoException) => {
        if (settled) return;
        if (error.code === 'EPIPE') {
          stdinWriteFailed = true;
          return;
        }
        rejectWriteFailure();
      });
      child.once('error', (error) => {
        if (settled) return;
        if (timedOut) {
          rejectTimeout();
          return;
        }
        settled = true;
        clearTimers();
        reject(new AgentBrowserError('failed to start agent-browser', { cause: error }));
      });
      child.once('close', (exitCode) => {
        if (settled) return;
        if (timedOut) {
          rejectTimeout();
          return;
        }
        settled = true;
        clearTimers();
        if (stdinWriteFailed && (exitCode ?? 1) === 0) {
          reject(new AgentBrowserError('failed to write commands to agent-browser'));
          return;
        }
        resolveResult({ stdout, stderr, exitCode: exitCode ?? 1 });
      });

      try {
        child.stdin.end(input);
      } catch {
        rejectWriteFailure();
      }
    });

    const result = await processResult;
    if (result.exitCode !== 0) {
      if (!jsonOutput || sensitiveOutput) {
        throw new AgentBrowserError(`agent-browser sensitive batch failed (exit ${result.exitCode})`);
      }
      throw new AgentBrowserError(formatCommandFailure(result, secrets));
    }
    return {
      stdout: jsonOutput ? result.stdout.trim() : '',
      stderr: jsonOutput && !sensitiveOutput ? sanitizeOutput(result.stderr, secrets) : '',
      exitCode: result.exitCode,
    };
  }

  private terminateProcess(child: SpawnedProcess, signal: NodeJS.Signals): void {
    if (process.platform !== 'win32' && child.pid !== undefined) {
      try {
        process.kill(-child.pid, signal);
        return;
      } catch {
        // Fall back to the wrapper process if the detached group is already gone.
      }
    }

    try {
      child.kill(signal);
    } catch {
      // Termination is best-effort after the timeout boundary has fired.
    }
  }
}

export class AgentBrowserAdapter {
  readonly session: string;
  private readonly runner: AgentBrowserProcessRunner;
  private readonly viewport: { width: number; height: number };
  private readonly chrome: AgentBrowserLaunchOptions['chrome'];
  private readonly headed: boolean;
  private connection?: Awaited<ReturnType<typeof connectChrome>>;
  private launched = false;
  private closeRequired = false;

  constructor(options: AgentBrowserLaunchOptions = {}, private readonly connect = connectChrome) {
    this.chrome = options.chrome;
    this.headed = options.headed ?? !config.runtime.headless;
    this.runner = new AgentBrowserProcessRunner(options);
    this.session = this.runner.session;
    this.viewport = options.viewport ?? config.browser.viewport;
  }

  async launch(): Promise<void> {
    if (this.launched) return;
    if (this.chrome) {
      this.connection = await this.connect(this.chrome, this.headed, buildChildEnvironment());
      this.runner.bindChrome(this.connection.endpoint, this.connection.target);
    }
    this.closeRequired = true;
    try {
      if (this.connection) {
        await this.runner.runDirect(['tab', this.connection.target]);
      } else {
        await this.runner.runObservedBatch([
          ['open'],
          ['set', 'viewport', String(this.viewport.width), String(this.viewport.height)],
        ]);
      }
      this.launched = true;
    } catch (error) {
      await this.close().catch(() => undefined);
      throw error;
    }
  }

  async navigate(url: string): Promise<void> {
    if (!this.launched) throw new AgentBrowserError('agent-browser adapter must be launched before navigation');
    await this.runner.runObservedBatch([['open', url]]);
  }

  async getUrl(): Promise<string> {
    const output = await this.runner.runObservedBatch([['get', 'url']]);
    return String(readCommandField(output, 'url'));
  }

  async getText(selector: string): Promise<string> {
    const output = await this.runner.runObservedBatch([['get', 'text', selector]]);
    return String(readCommandField(output, 'text') ?? '');
  }

  async getCount(selector: string): Promise<number> {
    const output = await this.runner.runObservedBatch([['get', 'count', selector]]);
    const value = Number(readCommandField(output, 'count'));
    return Number.isFinite(value) ? value : 0;
  }

  async click(selector: string): Promise<void> {
    await this.runner.runObservedBatch([['click', selector]]);
  }

  async fill(selector: string, value: string, sensitive = false): Promise<void> {
    const command = [['fill', selector, value]] as AgentBrowserCommand[];
    if (sensitive) {
      await this.runner.runSensitiveBatch(command, [value]);
      return;
    }
    await this.runner.runObservedBatch(command);
  }

  async select(selector: string, value: string): Promise<void> {
    await this.runner.runObservedBatch([['select', selector, value]]);
  }

  async waitForSelector(selector: string, timeoutMs = config.browser.timeout): Promise<void> {
    await this.runner.runObservedBatch([['wait', selector, '--timeout', String(timeoutMs)]]);
  }

  async evaluate<T>(expression: string, sensitive = false): Promise<T> {
    const encoded = Buffer.from(expression, 'utf8').toString('base64');
    const command = [['eval', '-b', encoded]] as AgentBrowserCommand[];
    const output = sensitive
      ? (await this.runner.runSensitiveBatch(command, [expression]), undefined)
      : await this.runner.runObservedBatch(command);
    return unwrapCommandValue(output) as T;
  }

  async getCookies(): Promise<BrowserCookie[]> {
    const output = await this.runner.runSensitiveJsonCommand(['cookies']);
    const value = readCommandField(output, 'cookies');
    return Array.isArray(value) ? value as BrowserCookie[] : [];
  }

  async setCookies(cookies: readonly BrowserCookie[]): Promise<number> {
    const mapping = mapCookiesToCommands(cookies);
    if (mapping.commands.length > 0) {
      const secrets = cookies.flatMap((cookie) => [cookie.name, cookie.value]);
      await this.runner.runSensitiveBatch(mapping.commands, secrets);
    }
    return mapping.omittedPartitioned;
  }

  async close(): Promise<void> {
    if (!this.closeRequired) return;

    try {
      await this.closeSession();
    } finally {
      const connection = this.connection;
      this.connection = undefined;
      await connection?.close();
    }
  }

  private async closeSession(): Promise<void> {
    let closeError: unknown;
    for (let attempt = 0; attempt < SESSION_CLOSE_ATTEMPTS; attempt += 1) {
      try {
        await this.runner.runDirect(['close']);
        this.launched = false;
        this.closeRequired = false;
        return;
      } catch (error) {
        closeError = error;
      }
    }

    throw closeError;
  }
}

export function readAgentBrowserConfig(path = resolveAgentBrowserConfig()): Record<string, unknown> {
  const value = readJsonFile(path);
  if (!isObject(value)) throw new Error('agent-browser configuration must be a JSON object');
  return value;
}
