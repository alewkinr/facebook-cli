import { randomUUID } from 'crypto';
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'fs';
import { dirname, join } from 'path';

import { config, ensureSessionDir, getSessionPath, removeExtendedAcl } from '../config';
import {
  AgentBrowserAdapter,
  createSessionId,
  type AgentBrowserLaunchOptions,
  type BrowserCookie,
} from './agent-browser';
import logger from './logger';
import { randomDelay } from './utils';

export type BrowserPage = AgentBrowserAdapter;
export type BrowserFactory = (options: AgentBrowserLaunchOptions) => AgentBrowserAdapter;

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function assertOwnedRegularFile(fileDescriptor: number): void {
  const fileStats = fstatSync(fileDescriptor);
  if (!fileStats.isFile()) {
    throw new Error('Facebook session cookies must be stored in a regular file');
  }

  if (typeof process.getuid === 'function' && fileStats.uid !== process.getuid()) {
    throw new Error('Facebook session cookies must be owned by the current user');
  }
}

function assertSafeExistingCookiePath(sessionPath: string): void {
  try {
    const fileStats = lstatSync(sessionPath);
    if (fileStats.isSymbolicLink() || !fileStats.isFile()) {
      throw new Error('Facebook session cookies must be stored in a regular file, not a symbolic link');
    }

    if (typeof process.getuid === 'function' && fileStats.uid !== process.getuid()) {
      throw new Error('Facebook session cookies must be owned by the current user');
    }
  } catch (error) {
    if (isMissingFileError(error)) return;
    throw error;
  }
}

function readCookieFile(sessionPath: string): string | null {
  let fileDescriptor: number;

  try {
    fileDescriptor = openSync(sessionPath, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (isMissingFileError(error)) return null;
    throw error;
  }

  try {
    assertOwnedRegularFile(fileDescriptor);
    removeExtendedAcl(sessionPath);

    if ((fstatSync(fileDescriptor).mode & 0o077) !== 0) {
      fchmodSync(fileDescriptor, 0o600);

      if ((fstatSync(fileDescriptor).mode & 0o077) !== 0) {
        throw new Error('Facebook session cookies must not be accessible by other users');
      }
    }

    return readFileSync(fileDescriptor, 'utf-8');
  } finally {
    closeSync(fileDescriptor);
  }
}

function writeCookieFile(sessionPath: string, cookiesData: string): void {
  assertSafeExistingCookiePath(sessionPath);

  const temporaryPath = join(
    dirname(sessionPath),
    `.cookies-${process.pid}-${randomUUID()}.tmp`,
  );
  let fileDescriptor: number | undefined;

  try {
    fileDescriptor = openSync(
      temporaryPath,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    assertOwnedRegularFile(fileDescriptor);
    removeExtendedAcl(temporaryPath);
    writeFileSync(fileDescriptor, cookiesData, 'utf-8');
    fchmodSync(fileDescriptor, 0o600);
    fsyncSync(fileDescriptor);
    closeSync(fileDescriptor);
    fileDescriptor = undefined;

    // Refuse a path changed to a link or special file before the atomic replacement.
    assertSafeExistingCookiePath(sessionPath);
    renameSync(temporaryPath, sessionPath);
  } finally {
    if (fileDescriptor !== undefined) {
      closeSync(fileDescriptor);
    }

    try {
      unlinkSync(temporaryPath);
    } catch (error) {
      if (!isMissingFileError(error)) throw error;
    }
  }
}

export class BrowserManager {
  private page: BrowserPage | null = null;
  private authenticatedSession = false;

  constructor(
    private readonly browserFactory: BrowserFactory = (options) => new AgentBrowserAdapter(options),
  ) {}

  setHeadless(headless: boolean): void {
    config.runtime.headless = headless;
  }

  async launch(): Promise<BrowserPage> {
    if (this.page) return this.page;

    const adapter = this.browserFactory({
      headed: !config.runtime.headless,
      session: createSessionId(),
      userAgent: config.browser.userAgent,
      viewport: config.browser.viewport,
      timeoutMs: config.browser.timeout,
    });

    try {
      await adapter.launch();
      this.page = adapter as BrowserPage;
      await this.loadCookies();
      return this.page;
    } catch (error) {
      await adapter.close().catch(() => undefined);
      throw error;
    }
  }

  async loadCookies(): Promise<void> {
    if (!this.page) return;

    try {
      const sessionDir = ensureSessionDir();
      const cookiesData = readCookieFile(getSessionPath(sessionDir));
      if (cookiesData === null) return;

      const cookies = JSON.parse(cookiesData) as BrowserCookie[];
      if (!Array.isArray(cookies)) {
        throw new Error('Facebook session cookies must be a JSON array');
      }

      const omittedPartitioned = await this.page.setCookies(cookies);
      if (omittedPartitioned > 0) {
        logger.warn(`Omitted ${omittedPartitioned} partitioned Facebook session cookie(s) unsupported by agent-browser`);
      }
    } catch (error) {
      logger.error(error, 'Failed to load cookies');
    }
  }

  async saveCookies(): Promise<void> {
    if (!this.page || !this.authenticatedSession) return;

    try {
      const sessionDir = ensureSessionDir();
      const sessionPath = getSessionPath(sessionDir);
      const cookies = await this.page.getCookies();
      writeCookieFile(sessionPath, JSON.stringify(cookies, null, 2));
    } catch (error) {
      logger.error(error, 'Failed to save cookies');
    }
  }

  async close(): Promise<void> {
    const page = this.page;
    if (!page) return;

    try {
      await this.saveCookies();
    } finally {
      this.page = null;
      this.authenticatedSession = false;
      await page.close();
    }
  }

  // Task 4 replaces the remaining Playwright-shaped marketplace calls. Keep
  // this boundary permissive until that migration is complete.
  getPage(): any {
    if (!this.page) {
      throw new Error('Browser not initialized. Call launch() first.');
    }
    return this.page;
  }

  markAuthenticated(): void {
    this.authenticatedSession = true;
  }

  clearAuthenticated(): void {
    this.authenticatedSession = false;
  }

  isAuthenticated(): boolean {
    return this.authenticatedSession;
  }

  async humanDelay(): Promise<void> {
    if (config.runtime.disableDelays) return;
    if (config.facebook.slowMo > 0) {
      await new Promise((resolve) => setTimeout(resolve, config.facebook.slowMo));
    }
    await randomDelay();
  }

  async humanScroll(): Promise<void> {
    if (!this.page) return;

    const scrollAmount = Math.floor(Math.random() * 500) + 200;
    await this.page.evaluate(`window.scrollBy(0, ${scrollAmount})`);
    await this.humanDelay();
  }
}

export const browserManager = new BrowserManager();
