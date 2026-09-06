import { chromium, type Browser, type Page, type Cookie } from 'playwright';
import { config, ensureSessionDir, getSessionPath, removeExtendedAcl } from '../config';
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
import { randomDelay } from './utils';
import logger from './logger';

type BrowserFactory = Pick<typeof chromium, 'launch'>;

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
  private browser: Browser | null = null;
  private page: Page | null = null;

  constructor(private readonly browserFactory: BrowserFactory = chromium) {}

  setHeadless(headless: boolean): void {
    config.runtime.headless = headless;
  }

  async launch(): Promise<Page> {
    if (this.page) {
      return this.page;
    }

    this.browser = await this.browserFactory.launch({
      headless: config.runtime.headless,
      slowMo: config.facebook.slowMo,
    });

    const context = await this.browser.newContext({
      viewport: config.browser.viewport,
      userAgent: config.browser.userAgent,
    });

    this.page = await context.newPage();
    
    // Load cookies if they exist
    await this.loadCookies();
    
    return this.page;
  }

  async loadCookies(): Promise<void> {
    if (!this.page) return;

    try {
      const sessionDir = ensureSessionDir();
      const cookiesData = readCookieFile(getSessionPath(sessionDir));
      if (cookiesData === null) return;

      const cookies: Cookie[] = JSON.parse(cookiesData);
      await this.page.context().addCookies(cookies);
    } catch (error) {
      logger.error(error, 'Failed to load cookies');
    }
  }

  async saveCookies(): Promise<void> {
    if (!this.page) return;

    try {
      const sessionDir = ensureSessionDir();
      const sessionPath = getSessionPath(sessionDir);
      const cookies = await this.page.context().cookies();
      writeCookieFile(sessionPath, JSON.stringify(cookies, null, 2));
    } catch (error) {
      logger.error(error, 'Failed to save cookies');
    }
  }

  async close(): Promise<void> {
    if (this.page) {
      await this.saveCookies();
    }
    
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }

  getPage(): Page {
    if (!this.page) {
      throw new Error('Browser not initialized. Call launch() first.');
    }
    return this.page;
  }

  async humanDelay(): Promise<void> {
    await randomDelay();
  }

  async humanScroll(): Promise<void> {
    if (!this.page) return;
    
    const scrollAmount = Math.floor(Math.random() * 500) + 200;
    await this.page.evaluate((amount: number) => {
      (globalThis as any).scrollBy(0, amount);
    }, scrollAmount);
    
    await this.humanDelay();
  }
}

export const browserManager = new BrowserManager();
