import { config, validateConfig } from '../config';
import logger from './logger';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';

const AUTHENTICATION_TIMEOUT_MS = 60000;
const AUTHENTICATION_POLL_MS = 500;

export class AuthManager {
  private isLoggedIn = false;

  constructor(
    private readonly browser: BrowserManager = browserManager,
    private readonly authenticationTimeoutMs = AUTHENTICATION_TIMEOUT_MS,
  ) {}

  async ensureLoggedIn(): Promise<void> {
    if (this.isLoggedIn) return;

    validateConfig();

    const page = await this.browser.launch();
    logger.info('Checking login status...');

    try {
      await page.navigate('https://facebook.com');
    } catch (error) {
      logger.warn('Initial navigation timeout, proceeding to login...');
    }

    await this.browser.humanDelay();
    const currentUrl = await page.getUrl();
    logger.debug(`Current URL: ${currentUrl}`);

    if (await this.isAuthenticatedPage(page)) {
      logger.info('Already logged in via saved session');
      this.markAuthenticated();
      this.isLoggedIn = true;
      return;
    }

    await this.login(page);
  }

  private async login(page: BrowserPage): Promise<void> {
    logger.info('Logging in...');

    try {
      await page.navigate('https://facebook.com/login');
    } catch (error) {
      logger.warn('Login page navigation timeout');
    }

    await this.browser.humanDelay();

    const emailField = await page.getCount('#email');
    if (emailField === 0) {
      logger.warn('Email field not found, checking current page...');
      const url = await page.getUrl();
      logger.debug(`Current URL: ${url}`);

      if (!url.includes('login') && await this.isAuthenticatedPage(page)) {
        logger.info('Appears to already be logged in');
        this.markAuthenticated();
        this.isLoggedIn = true;
        return;
      }

      throw new Error('Login form not found');
    }

    // Sensitive values are sent to the adapter over stdin and never returned as output.
    await page.fill('#email', config.facebook.email, true);
    await this.browser.humanDelay();
    await page.fill('#pass', config.facebook.password, true);
    await this.browser.humanDelay();
    await page.click('button[name="login"]');

    await this.waitForAuthentication(page);

    // Authentication is marked only after URL and authenticated-content checks pass.
    this.markAuthenticated();
    this.isLoggedIn = true;
    logger.info('Login successful');
  }

  async logout(): Promise<void> {
    const page = this.browser.getPage();

    try {
      await page.navigate('https://facebook.com/logout.php');
      await this.browser.humanDelay();
    } catch (error) {
      // Ignore errors during logout.
    }

    this.isLoggedIn = false;
    this.browser.clearAuthenticated();
  }

  isAuthenticated(): boolean {
    return this.isLoggedIn;
  }

  private markAuthenticated(): void {
    this.browser.markAuthenticated();
  }

  private async isAuthenticatedPage(page: BrowserPage): Promise<boolean> {
    const url = await page.getUrl();
    if (!url.includes('facebook.com') || /login|checkpoint|two_factor|security/.test(url)) {
      return false;
    }

    const [hasNavigation, hasMain] = await Promise.all([
      page.getCount('[role="navigation"], [data-testid="royal_header"]'),
      page.getCount('[role="main"], [data-testid="news_feed_stream"]'),
    ]);
    return hasNavigation > 0 || hasMain > 0;
  }

  private async waitForAuthentication(page: BrowserPage): Promise<void> {
    const deadline = Date.now() + this.authenticationTimeoutMs;
    while (Date.now() < deadline) {
      const url = await page.getUrl();
      if (/checkpoint|two_factor|security/.test(url)) {
        throw new Error('2FA or security check required. Please login manually first with --headed flag.');
      }

      if (await this.isAuthenticatedPage(page)) return;

      if (!config.runtime.disableDelays) {
        await new Promise((resolve) => setTimeout(resolve, AUTHENTICATION_POLL_MS));
      }
    }

    throw new Error('Login failed. Check your credentials or use --headed flag to debug.');
  }
}

export const authManager = new AuthManager();
