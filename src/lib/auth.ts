import { Failure } from './errors';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';

const LOGIN_REQUIRED = 'Facebook session missing, expired or awaiting verification. Run facebook-cli login, complete verification and quit the dedicated Chrome instance.';

export async function assertNoLoginPrompt(page: BrowserPage, url = ''): Promise<void> {
  const current = new URL(url || await page.getUrl());
  if (/^\/(login|checkpoint|two_factor|security|recover|auth_platform|confirmemail|challenge)([/.]|$)/i.test(current.pathname)
    || current.hostname === 'accounts.google.com'
    || await page.getCount('input[name="pass"], form[action*="/login"], [role="dialog"] input[name="email"]')) {
    throw new Failure('AUTH', undefined, LOGIN_REQUIRED);
  }
}

/**
 * Signed-in markers in Facebook's top bar, present on every page including Marketplace.
 * Unverified live (backlog-run-unverified-live): logged-out Marketplace pages show none of them.
 */
const ACCOUNT_MENU = 'a[href*="/me/"], [aria-label="Your profile"], [aria-label="Account"], [aria-label="Account controls and settings"]';
const HOME_FEED = '[role="feed"], [data-pagelet="LeftRail"], a[href*="/friends/"]';

export class AuthManager {
  constructor(private readonly browser: BrowserManager = browserManager) {}

  async ensureLoggedIn(): Promise<void> {
    if (this.browser.isAuthenticated()) return;
    const page = await this.browser.launch();
    await page.navigate('https://www.facebook.com/');
    await this.browser.humanDelay();
    const url = await page.getUrl();
    await assertNoLoginPrompt(page, url);
    if (!/(^|\.)facebook\.com$/.test(new URL(url).hostname)
      || !await page.getCount(`${ACCOUNT_MENU}, ${HOME_FEED}`)) {
      throw new Failure('AUTH', undefined, LOGIN_REQUIRED);
    }
    this.browser.markAuthenticated();
  }

  /**
   * Confirms the session on a page a command loaded anyway, sparing the home-page visit
   * ensureLoggedIn makes. Call after navigating and after assertNoLoginPrompt.
   */
  async confirm(page: BrowserPage): Promise<void> {
    if (this.browser.isAuthenticated()) return;
    if (!await page.getCount(ACCOUNT_MENU)) throw new Failure('AUTH', undefined, LOGIN_REQUIRED);
    this.browser.markAuthenticated();
  }
}

export const authManager = new AuthManager();
