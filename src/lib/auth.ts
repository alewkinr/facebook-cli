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
      || !await page.getCount('a[href*="/me/"], a[href*="/friends/"], [aria-label="Account"], [aria-label="Your profile"], [role="feed"], [data-pagelet="LeftRail"]')) {
      throw new Failure('AUTH', undefined, LOGIN_REQUIRED);
    }
    this.browser.markAuthenticated();
  }
}

export const authManager = new AuthManager();
