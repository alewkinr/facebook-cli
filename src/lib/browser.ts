import { Failure } from './errors';
import { config } from '../config';
import { AgentBrowserAdapter, createSessionId, type AgentBrowserLaunchOptions } from './agent-browser';
import { marketplaceChrome } from './chrome';
import { randomDelay } from './utils';

export type BrowserPage = AgentBrowserAdapter;
export type BrowserFactory = (options: AgentBrowserLaunchOptions) => AgentBrowserAdapter;

export class BrowserManager {
  private page: BrowserPage | null = null;
  private authenticatedSession = false;
  private headless = true;

  constructor(
    private readonly browserFactory: BrowserFactory = (options) => new AgentBrowserAdapter(options),
    private readonly prepare = marketplaceChrome,
  ) {}

  /** Applies to the next launch. */
  setHeadless(headless: boolean): void {
    this.headless = headless;
  }

  async launch(): Promise<BrowserPage> {
    if (this.page) return this.page;

    const adapter = this.browserFactory({
      headed: !this.headless,
      session: createSessionId(),
      chrome: this.prepare(),
      timeoutMs: config.browser.timeout,
    });

    try {
      await adapter.launch();
      this.page = adapter as BrowserPage;
      return this.page;
    } catch (error) {
      await adapter.close().catch(() => undefined);
      throw error;
    }
  }

  async close(): Promise<void> {
    const page = this.page;
    if (!page) {
      this.authenticatedSession = false;
      return;
    }

    await page.close();
    this.page = null;
    this.authenticatedSession = false;
  }

  getPage(): BrowserPage {
    if (!this.page) {
      throw new Failure('INTERNAL', undefined, 'Browser not initialized. Call launch() first.');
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

  async humanDelay(fixedDelay?: number): Promise<void> {
    if (config.runtime.disableDelays) return;
    if (config.facebook.slowMo > 0) {
      await new Promise((resolve) => setTimeout(resolve, config.facebook.slowMo));
    }
    await randomDelay(fixedDelay);
  }

  async humanScroll(): Promise<void> {
    if (!this.page) return;

    const scrollAmount = Math.floor(Math.random() * 500) + 200;
    await this.page.evaluate(`window.scrollBy(0, ${scrollAmount})`);
    await this.humanDelay();
  }
}

export const browserManager = new BrowserManager();
