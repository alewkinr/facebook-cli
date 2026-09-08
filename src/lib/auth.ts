import { config, validateConfig } from '../config';
import logger from './logger';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';

const AUTHENTICATION_TIMEOUT_MS = 60000;
const AUTHENTICATION_POLL_MS = 500;
const EMAIL_SELECTOR = '#email, input[name="email"]';
const PASSWORD_SELECTOR = '#pass, input[name="pass"]';
const LOGIN_BUTTON_SELECTOR = 'button[name="login"], button[type="submit"], [role="button"][aria-label="Log In"], [role="button"][aria-label="Se connecter"]';

export class AuthManager {
  constructor(
    private readonly browser: BrowserManager = browserManager,
    private readonly authenticationTimeoutMs = AUTHENTICATION_TIMEOUT_MS,
  ) {}

  async ensureLoggedIn(): Promise<void> {
    if (this.browser.isAuthenticated()) return;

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
      this.browser.markAuthenticated();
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

    const emailField = await page.getCount(EMAIL_SELECTOR);
    if (emailField === 0) {
      logger.warn('Email field not found, checking current page...');
      const url = await page.getUrl();
      logger.debug(`Current URL: ${url}`);

      if (!url.includes('login') && await this.isAuthenticatedPage(page)) {
        logger.info('Appears to already be logged in');
        this.browser.markAuthenticated();
        return;
      }

      throw new Error('Login form not found');
    }

    // Sensitive values are sent to the adapter over stdin and never returned as output.
    await page.fill(EMAIL_SELECTOR, config.facebook.email, true);
    await this.browser.humanDelay();
    await page.fill(PASSWORD_SELECTOR, config.facebook.password, true);
    await this.browser.humanDelay();
    await page.click(LOGIN_BUTTON_SELECTOR);

    await this.waitForAuthentication(page);

    // Authentication is marked only after URL and authenticated-content checks pass.
    this.browser.markAuthenticated();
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

    this.browser.clearAuthenticated();
  }

  isAuthenticated(): boolean {
    return this.browser.isAuthenticated();
  }

  private async isAuthenticatedPage(page: BrowserPage): Promise<boolean> {
    const url = await page.getUrl();
    let hostname: string;
    try {
      hostname = new URL(url).hostname.toLowerCase();
    } catch {
      return false;
    }
    if ((hostname !== 'facebook.com' && !hostname.endsWith('.facebook.com'))
      || /login|checkpoint|two_factor|security/.test(url)) {
      return false;
    }

    const [loginControls, cookies] = await Promise.all([
      page.getCount(`${EMAIL_SELECTOR}, ${PASSWORD_SELECTOR}, ${LOGIN_BUTTON_SELECTOR}, form[action*="/login"]`),
      page.getCookies(),
    ]);
    return loginControls === 0 && cookies.some((cookie) => cookie.name === 'c_user');
  }

  private async waitForAuthentication(page: BrowserPage): Promise<void> {
    const deadline = Date.now() + this.authenticationTimeoutMs;
    let securityChallengeDetected = false;
    let challengeWarningShown = false;
    while (Date.now() < deadline) {
      const url = await page.getUrl();
      if (/checkpoint|two_factor|security/.test(url)) {
        securityChallengeDetected = true;
        if (config.runtime.headless) {
          throw new Error('2FA or security check required. Please login manually first with --headed flag.');
        }
        if (!challengeWarningShown) {
          logger.warn('2FA or security check detected. Complete the authorized account steps in the headed browser.');
          challengeWarningShown = true;
        }
      } else if (await this.isAuthenticatedPage(page)) {
        return;
      }

      if (!config.runtime.disableDelays) {
        await new Promise((resolve) => setTimeout(resolve, AUTHENTICATION_POLL_MS));
      }
    }

    if (securityChallengeDetected) {
      throw new Error('2FA or security check required. The headed login was not completed before the timeout.');
    }
    throw new Error('Login failed. Check your credentials or use --headed flag to debug.');
  }
}

export const authManager = new AuthManager();
