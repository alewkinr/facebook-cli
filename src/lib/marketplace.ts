import { Failure } from './errors';
import { browserManager, type BrowserManager, type BrowserPage } from './browser';
import { assertNoLoginPrompt, authManager, type AuthManager } from './auth';
import type { Listing, SearchOptions } from '../types';

const SEARCH_CARD_SELECTOR = 'a[href*="/marketplace/item/"]';
const RESULTS_SELECTOR = `[role="main"] ${SEARCH_CARD_SELECTOR}`;
const LOCATION_DIALOG_SELECTOR = 'div[role="dialog"]:is([aria-label*="location" i],[aria-label*="lieu" i],[aria-label*="localisation" i])';
const LOCATION_INPUT_SELECTOR = `${LOCATION_DIALOG_SELECTOR} input[role="combobox"]`;
const RADIUS_SELECT_SELECTOR = `${LOCATION_DIALOG_SELECTOR} select`;
// The radius control is a combobox that is not the location text input: a <label> reading
// "Radius 20 miles" on current layouts, a <button> on older ones.
const RADIUS_BUTTON_SELECTOR = `${LOCATION_DIALOG_SELECTOR} [role="combobox"]:not(input)`;
// The results header's location button names the place and radius in effect, e.g. "Location:
// Oakland, California, Within 1 mi". It and a closed dialog are the only proof a location applied.
const APPLIED_LOCATION_EXPRESSION = `(() => {
  const button = Array.from(document.querySelectorAll('[role="button"]'))
    .find((element) => /^(?:location|lieu|localisation)\\s*:/i.test(element.getAttribute('aria-label') || ''));
  return {
    appliedLocation: button ? button.getAttribute('aria-label') : null,
    dialogOpen: Boolean(document.querySelector(${JSON.stringify(LOCATION_DIALOG_SELECTOR)})),
  };
})()`;

const EMPTY_RESULTS_EXPRESSION = `(() => {
  const main = document.querySelector('[role="main"]');
  if (!main) return false;
  const text = (main.textContent || '').replace(/\\s+/g, ' ').trim();
  return /(?:no listings found|no results found|we couldn't find any results|aucune annonce|aucun r[eé]sultat|nous n'avons trouv[eé] aucun r[eé]sultat)/i.test(text);
})()`;

type PageClock = () => Date;

// Longest markers first so "CA$" wins over "$". A bare "$" is read as USD, which is a guess
// outside the US: Marketplace shows local dollars without a country prefix.
const CURRENCY_SYMBOLS: Record<string, string> = {
  'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD', 'NZ$': 'NZD', 'MX$': 'MXN',
  'HK$': 'HKD', 'S$': 'SGD', 'R$': 'BRL', '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR',
  '₩': 'KRW', '₺': 'TRY', '₪': 'ILS', '₱': 'PHP', '₫': 'VND', '฿': 'THB', '₦': 'NGN', '₴': 'UAH',
  'zł': 'PLN', 'Kč': 'CZK', 'Ft': 'HUF',
};
const CURRENCY_CODES = [
  'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'MXN', 'HKD', 'SGD', 'BRL', 'JPY', 'INR', 'KRW', 'TRY',
  'ILS', 'PHP', 'VND', 'THB', 'NGN', 'UAH', 'PLN', 'CZK', 'HUF', 'CHF', 'SEK', 'NOK', 'DKK', 'RON',
  'BGN', 'ZAR', 'ARS', 'CLP', 'COP', 'PEN',
];
const CURRENCY_MARKER_SOURCE = [...Object.keys(CURRENCY_SYMBOLS), ...CURRENCY_CODES]
  .sort((a, b) => b.length - a.length)
  .map((marker) => marker.replace(/[$.*+?^(){}|[\]\\]/g, '\\$&'))
  .join('|');
// Groups: 1 prefix marker, 2 amount, 3 amount, 4 suffix marker. Shared with the in-page detail script.
const PRICE_SOURCE = `(?:(${CURRENCY_MARKER_SOURCE})\\s*(\\d[\\d\\s.,]*)|(\\d[\\d\\s.,]*?)\\s*(${CURRENCY_MARKER_SOURCE}))`;
const PRICE_PATTERN = new RegExp(PRICE_SOURCE);
const WHOLE_PRICE_PATTERN = new RegExp(`^\\s*(?:${PRICE_SOURCE}|free|gratuit)\\s*$`, 'i');
/** Vehicle mileage or a distance shown on a card, such as "120K km" or "5 mi". */
const DISTANCE_PATTERN = /^\d[\d\s.,]*\s*K?\s*(?:km|mi|miles)$/i;

function currencyFor(marker: string | undefined): string | null {
  if (!marker) return null;
  return CURRENCY_SYMBOLS[marker] ?? (CURRENCY_CODES.includes(marker) ? marker : null);
}

interface SearchCardSnapshot {
  href: string;
  text: string;
  imgAlt: string | null;
  imgSrc: string | null;
  ariaLabel: string | null;
  /** Texts of the card's innermost elements in page order: prices, title, location, mileage. */
  parts?: string[];
}

interface ListingDetailsSnapshot {
  title?: unknown;
  price?: unknown;
  currency?: unknown;
  location?: unknown;
  description?: unknown;
  images?: unknown;
  seller?: unknown;
  status?: unknown;
}

const STATUS_LABELS: Record<string, 'sold' | 'pending'> = {
  sold: 'sold', vendu: 'sold', pending: 'pending', 'en attente': 'pending',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parsePrice(text: string): { amount: number | null; currency: string | null } {
  const normalizedText = text.replaceAll('â‚¬', '€');
  const match = normalizedText.match(PRICE_PATTERN);
  const raw = match?.[2] ?? match?.[3] ?? text.match(/^\s*[\d\s.,]+\s*$/)?.[0];
  const currency = currencyFor(match?.[1] ?? match?.[4]);
  if (!raw?.match(/\d/)) return { amount: /^\s*(free|gratuit)(?:\s|$)/i.test(text) ? 0 : null, currency };

  const compact = raw.replace(/[\s\u00a0]/g, '');
  const lastComma = compact.lastIndexOf(',');
  const lastDot = compact.lastIndexOf('.');
  let normalized = compact;

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.';
    const groupingSeparator = decimalSeparator === ',' ? '.' : ',';
    normalized = compact.replaceAll(groupingSeparator, '').replace(decimalSeparator, '.');
  } else if (lastComma >= 0) {
    normalized = /,\d{1,2}$/.test(compact) ? compact.replace(',', '.') : compact.replaceAll(',', '');
  } else if (lastDot >= 0) {
    normalized = /\.\d{1,2}$/.test(compact) ? compact : compact.replaceAll('.', '');
  }

  const value = Number(normalized.replace(/[^\d.-]/g, ''));
  return { amount: Number.isFinite(value) && value >= 0 ? value : null, currency };
}

function parseTitleAndLocation(
  imgAlt: string | null,
  ariaLabel: string | null,
  parts: string[] = [],
): { title: string | null; location: string | null } {
  let location: string | null = null;
  for (const candidate of [imgAlt, ariaLabel]) {
    if (!candidate) continue;
    // "Desk in Oakland, CA" / "Bureau dans Oakland, CA". Split at the last connector so titles
    // such as "Bike in great condition" keep their own "in".
    const parts = candidate.match(/^(.*\S)\s+(?:in|dans)\s+(\S.*)$/i);
    if (parts?.[2]) {
      location = parts[2].trim() || location;
      const title = parts[1]?.trim();
      if (title) return { title, location };
    }
  }

  // Cards keep price, title and location in separate elements. Prices (a current one and a
  // struck-out original) and mileage are dropped; the title comes first, then the place, which
  // may be "Paris, France" or "London" as well as "Oakland, CA".
  const pieces = parts.filter(part => !WHOLE_PRICE_PATTERN.test(part) && !DISTANCE_PATTERN.test(part));
  if (pieces.length >= 2) return { title: pieces[0]!, location: location ?? pieces[1]! };
  // The card's flattened text has no boundary between title and place, so guessing from it
  // returned the price or the title as the place. Report both as unknown instead.
  return { title: null, location };
}

function normalizeSearchCard(snapshot: SearchCardSnapshot, now: Date): Listing | null {
  const href = snapshot.href;
  const match = href.match(/\/marketplace\/item\/(\d+)/);
  if (!match?.[1]) return null;

  const text = snapshot.text;
  const { title, location } = parseTitleAndLocation(
    snapshot.imgAlt,
    snapshot.ariaLabel,
    snapshot.parts,
  );
  // The first standalone price piece is the current price; flattened text glues words together.
  const priceText = snapshot.parts?.find(part => WHOLE_PRICE_PATTERN.test(part)) ?? text;
  const parsedPrice = parsePrice(priceText);

  return {
    id: match[1],
    title,
    price: parsedPrice.amount,
    currency: parsedPrice.currency,
    location,
    // Only Facebook's CDN serves listing photos; anything else is a placeholder or tracking pixel.
    images: snapshot.imgSrc?.includes('fbcdn.net') ? [snapshot.imgSrc] : [],
    seller: null,
    url: `https://facebook.com${href.split('?')[0]}`,
    scrapedAt: now.toISOString(),
  };
}

function normalizeDetails(value: ListingDetailsSnapshot, id: string, url: string, now: Date): Listing {
  const sellerValue = isRecord(value.seller) ? value.seller : {};
  const sellerName = stringOrEmpty(sellerValue.name);
  const rawImages = Array.isArray(value.images) ? value.images : [];
  const images = rawImages
    .filter((image): image is string => typeof image === 'string' && image.trim().length > 0)
    .map((image) => image.trim())
    .slice(0, 5);
  const parsedPrice = typeof value.price === 'number'
    ? { amount: value.price, currency: null }
    : parsePrice(stringOrEmpty(value.price));

  return {
    id,
    title: stringOrEmpty(value.title) || null,
    price: parsedPrice.amount !== null && Number.isFinite(parsedPrice.amount) && parsedPrice.amount >= 0 ? parsedPrice.amount : null,
    currency: parsedPrice.currency ?? (stringOrEmpty(value.currency) || null),
    location: stringOrEmpty(value.location) || null,
    description: stringOrEmpty(value.description) || undefined,
    status: STATUS_LABELS[stringOrEmpty(value.status).toLowerCase()] ?? null,
    images,
    seller: sellerName ? { id: stringOrEmpty(sellerValue.id) || null, name: sellerName } : null,
    url,
    scrapedAt: now.toISOString(),
  };
}

function assertDetailsSnapshot(value: unknown): ListingDetailsSnapshot {
  if (!isRecord(value)) throw new Failure('SCRAPE', undefined, 'Marketplace listing evaluation returned a non-object result');
  return value as ListingDetailsSnapshot;
}

function assertSearchSnapshots(value: unknown): SearchCardSnapshot[] {
  if (!Array.isArray(value)) throw new Failure('SCRAPE', undefined, 'Marketplace search evaluation returned a non-array result');
  return value.filter(isRecord).map((snapshot) => ({
    href: stringOrEmpty(snapshot.href),
    text: stringOrEmpty(snapshot.text),
    imgAlt: typeof snapshot.imgAlt === 'string' ? snapshot.imgAlt : null,
    imgSrc: typeof snapshot.imgSrc === 'string' ? snapshot.imgSrc.trim() || null : null,
    ariaLabel: typeof snapshot.ariaLabel === 'string' ? snapshot.ariaLabel : null,
    parts: Array.isArray(snapshot.parts)
      ? snapshot.parts.filter((part): part is string => typeof part === 'string' && part.trim().length > 0).map(part => part.trim())
      : [],
  }));
}

function clickButtonByTextExpression(pattern: string, scope = ''): string {
  return `(() => {
    const regex = new RegExp(${JSON.stringify(pattern)}, 'i');
    const root = ${scope ? 'document.querySelector(' + JSON.stringify(scope) + ')' : 'document'};
    if (!root) return false;
    const button = Array.from(root.querySelectorAll('button, [role="button"]')).find(candidate =>
      regex.test(candidate.getAttribute('aria-label') || '') || regex.test(candidate.textContent || ''));
    if (!button) return false;
    button.click();
    return true;
  })()`;
}

function clickFirstMatchExpression(selector: string): string {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    element.click();
    return true;
  })()`;
}

/**
 * Expands a description collapsed behind "See more". Guarded so it cannot press a link or a
 * control outside the description: only a non-link [role=button] whose whole text is
 * "See more", after the title and before the first related-item link. Unverified live.
 */
const EXPAND_DESCRIPTION_EXPRESSION = `(() => {
  const main = document.querySelector('[role="main"]') || document.body;
  const heading = main.querySelector('h1, [role="heading"][aria-level="1"]');
  if (!heading) return false;
  const after = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const related = Array.from(main.querySelectorAll('a[href*="/marketplace/item/"]')).find(link => after(heading, link));
  const control = Array.from(main.querySelectorAll('[role="button"]')).find(element =>
    !element.closest('a') && /^see more$/i.test((element.textContent || '').trim())
    && after(heading, element) && (!related || after(element, related)));
  if (!control) return false;
  control.click();
  return true;
})()`;

// Item links in the top bar's notifications panel or other dialogs are not search results.
const SEARCH_SNAPSHOT_EXPRESSION = `(() => Array.from(document.querySelectorAll(${JSON.stringify(SEARCH_CARD_SELECTOR)}))
  .filter((link) => !link.closest('[role="dialog"], [role="banner"]')).map((link) => ({
  href: link.getAttribute('href') || '',
  text: link.textContent || '',
  imgAlt: link.querySelector('img')?.getAttribute('alt') || null,
  imgSrc: link.querySelector('img')?.getAttribute('src') || null,
  ariaLabel: link.getAttribute('aria-label') || null,
  parts: Array.from(link.querySelectorAll('*')).filter((element) => !element.children.length)
    .map((element) => (element.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean),
})))()`;

const DETAILS_SNAPSHOT_EXPRESSION = `(() => {
  const pricePattern = new RegExp(${JSON.stringify(PRICE_SOURCE)});
  const wholePrice = new RegExp('^\\\\s*' + pricePattern.source + '\\\\s*$');
  const isFree = (text) => /^\\s*(free|gratuit)\\s*$/i.test(text);
  const relatedItem = 'a[href*="/marketplace/item/"]';
  const main = document.querySelector('[role="main"]') || document.body;
  const heading = main.querySelector('h1, [role=heading][aria-level="1"]');
  const title = heading?.textContent?.trim() || null;
  // Prefer the first element after the title whose whole text is a price. Related and sponsored
  // cards link to other items, so their prices never count. Fall back to main text without them.
  const leaves = heading ? Array.from(main.querySelectorAll('*')).filter((element) => !element.children.length
    && !element.closest(relatedItem)
    && heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
  const anchored = leaves.map((element) => element.textContent || '').find((text) => wholePrice.test(text) || isFree(text));
  // A sold or pending label is a standalone element between the title and the first related item.
  const firstRelated = main.querySelector(relatedItem);
  const status = leaves
    .filter((element) => !firstRelated || firstRelated.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING)
    .map((element) => (element.textContent || '').trim())
    .find((text) => /^(sold|pending|vendu|en attente)$/i.test(text)) || null;
  const scoped = main.cloneNode(true);
  scoped.querySelectorAll(relatedItem).forEach((element) => element.remove());
  const priceText = anchored?.trim() || (scoped.textContent || '').match(pricePattern)?.[0]
    || Array.from(main.querySelectorAll('span')).find(el => isFree(el.textContent || ''))?.textContent || '';
  // The description is the longest block of prose after the title, measured by an element's own
  // text so that wrappers around seller or meta text never win over the element holding the words.
  const ownText = (element) => Array.from(element.childNodes)
    .map((node) => node.nodeType === Node.TEXT_NODE ? node.textContent : node.nodeName === 'BR' ? '\\n' : '')
    .join('').split('\\n').map((line) => line.replace(/\\s+/g, ' ').trim()).join('\\n').trim();
  const description = Array.from(main.querySelectorAll('*'))
    .filter((element) => !element.closest('a, h1, [role=heading]')
      && (!heading || heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING))
    .map(ownText)
    .filter((text) => text.length >= 50 && text.split(/\\s+/).length > 5)
    .sort((a, b) => b.length - a.length)[0];
  const locationLink = Array.from(main.querySelectorAll('a[href*="/marketplace/"]')).map((element) => (element.textContent || '').trim()).find((text) => /^\\p{L}[\\p{L}\\s'’.-]*,\\s*\\p{L}[\\p{L}\\s'’.-]*$/u.test(text));
  const seller = Array.from(main.querySelectorAll('a[href*="/marketplace/profile/"]')).map((element) => ({
    id: (element.getAttribute('href') || '').match(/\\/marketplace\\/profile\\/(\\d+)/)?.[1] || null,
    name: (element.textContent || '').trim(),
  })).find((candidate) => candidate.name && !/Informations vendeur|Seller (?:information|details)/i.test(candidate.name)) || null;
  return {
    title,
    price: priceText,
    location: locationLink || null,
    description,
    images: Array.from(main.querySelectorAll('img')).map((image) => image.getAttribute('src') || '').filter((src) => src.includes('fbcdn.net')).slice(0, 5),
    seller,
    status,
  };
})()`;

export interface CardCoverage {
  cards: number;
  /** Share of cards, 0 to 1, from which each field was read. */
  title: number;
  price: number;
  location: number;
  image: number;
}

/**
 * Reads the listing cards on the current page with the search scraper and reports how many
 * fields it recovered. A sharp drop means Marketplace changed its layout.
 */
export async function cardCoverage(page: BrowserPage, now = new Date()): Promise<CardCoverage> {
  const cards = new Map<string, Listing>();
  for (const snapshot of assertSearchSnapshots(await page.evaluate(SEARCH_SNAPSHOT_EXPRESSION))) {
    const card = normalizeSearchCard(snapshot, now);
    if (card && !cards.has(card.id)) cards.set(card.id, card);
  }
  const rows = [...cards.values()];
  const share = (has: (row: Listing) => boolean) =>
    rows.length ? Math.round(rows.filter(has).length / rows.length * 100) / 100 : 0;
  return {
    cards: rows.length,
    title: share(row => row.title !== null),
    price: share(row => row.price !== null),
    location: share(row => row.location !== null),
    image: share(row => row.images.length > 0),
  };
}

/** Whether a title contains any of the words or phrases as a whole word, ignoring case. */
export function titleHasWord(title: string | null, words: readonly string[]): boolean {
  if (!title || !words.length) return false;
  const text = title.toLowerCase();
  return words.some(word => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text);
  });
}

/** With exclude, how many times the limit of matching cards to scan before giving up. */
export const SCAN_BUDGET = 5;

export class MarketplaceManager {
  constructor(
    private readonly browser: BrowserManager = browserManager,
    private readonly auth: AuthManager = authManager,
    private readonly now: PageClock = () => new Date(),
  ) {}

  async search(options: SearchOptions): Promise<Listing[]> {
    const page = await this.browser.launch();
    let url = `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(options.query)}`;
    if (options.sort === 'newest') url += '&sortBy=creation_time_descend';
    if (options.sort === 'cheapest') url += '&sortBy=price_ascend';
    // Widen fractional bounds for whole-unit controls, then check exact amounts locally.
    if (options.minPrice !== undefined) url += '&minPrice=' + Math.floor(options.minPrice);
    if (options.maxPrice !== undefined) url += '&maxPrice=' + Math.ceil(options.maxPrice);

    await page.navigate(url).catch(cause => { throw new Failure('NAVIGATION', cause); });
    await this.browser.humanDelay();
    await assertNoLoginPrompt(page);
    await this.auth.confirm(page);

    if (options.category !== undefined) {
      const label = options.category.trim().toLowerCase();
      const selector = 'a[href*="category_id="], a[href*="/category/"], [role="radio"], [role="option"]';
      const find = `Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
        .find(el => (el.getAttribute("aria-label") || el.textContent).trim().toLowerCase() === ${JSON.stringify(label)})`;
      const clicked = label && await page.evaluate<boolean | string>(`(() => {
        const choice = ${find};
        if (!choice) return false;
        const id = choice.href && new URL(choice.href).searchParams.get("category_id");
        if (id) return id;
        choice.click();
        return true;
      })()`);
      if (!clicked) throw new Failure('CATEGORY', undefined, 'Unsupported category. Use an exact visible Marketplace category label.');
      // Facebook's category links omit active price bounds and sort order.
      if (typeof clicked === 'string') {
        await page.navigate(url + '&category_id=' + encodeURIComponent(clicked))
          .catch(cause => { throw new Failure('NAVIGATION', cause); });
      }
      await this.browser.humanDelay();
      await assertNoLoginPrompt(page);
      const selected = typeof clicked === 'string'
        ? new URL(await page.getUrl()).searchParams.get('category_id') === clicked
        : await page.evaluate<boolean>(`(() => {
        const choice = ${find};
        return !!choice && (choice.matches('[aria-current="page"],[aria-checked="true"],[aria-selected="true"]')
          || (choice.pathname && choice.pathname === location.pathname));
      })()`);
      if (!selected) throw new Failure('CATEGORY', undefined, 'Cannot verify category. Retry without --category.');
    }

    if (options.location) await this.setLocationFilter(page, options.location, options.radius);

    try {
      await page.waitForSelector(RESULTS_SELECTOR, 10000);
    } catch (error) {
      await assertNoLoginPrompt(page);
      let explicitlyEmpty = false;
      try {
        explicitlyEmpty = await page.evaluate<boolean>(EMPTY_RESULTS_EXPRESSION);
      } catch {
        // Preserve the original wait/process failure as the actionable error.
      }
      if (!explicitlyEmpty) throw new Failure('SCRAPE', error);
      return [];
    }

    const limit = options.limit ?? 20;
    const exclude = options.exclude ?? new Set<string>();
    const seen = new Set<string>();
    const matches = new Map<string, Listing>();
    let fresh = 0;
    let idle = 0;
    for (let batch = 0; batch < 30 && idle < 2; batch++) {
      if (batch) {
        await this.browser.humanScroll();
        await assertNoLoginPrompt(page);
      }
      const before = seen.size;
      for (const card of assertSearchSnapshots(await page.evaluate(SEARCH_SNAPSHOT_EXPRESSION))) {
        const item = normalizeSearchCard(card, this.now());
        if (!item) continue;
        seen.add(item.id);
        if (options.minPrice !== undefined && (item.price === null || item.price < options.minPrice)) continue;
        if (options.maxPrice !== undefined && (item.price === null || item.price > options.maxPrice)) continue;
        if (titleHasWord(item.title, options.excludeWords ?? [])) continue;
        if (matches.has(item.id)) continue;
        matches.set(item.id, item);
        if (!exclude.has(item.id)) fresh++;
      }
      if (fresh >= limit || matches.size >= limit * SCAN_BUDGET) break;
      idle = seen.size === before ? idle + 1 : 0;
    }
    if (!seen.size) throw new Failure('SCRAPE', undefined, 'Marketplace search layout did not contain recognizable cards');
    const rows = [...matches.values()];
    if (options.sort === 'cheapest') rows.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    const unseen = rows.filter(row => !exclude.has(row.id)).slice(0, limit);
    return exclude.size ? [...unseen, ...rows.filter(row => exclude.has(row.id))] : unseen;
  }

  async getListing(id: string): Promise<Listing | null> {
    const page = await this.browser.launch();
    const url = `https://www.facebook.com/marketplace/item/${id}`;

    await page.navigate(url).catch(cause => { throw new Failure('NAVIGATION', cause); });
    await this.browser.humanDelay();

    const currentUrl = await page.getUrl();
    await assertNoLoginPrompt(page, currentUrl);
    await this.auth.confirm(page);
    const currentItemId = currentUrl.match(/\/marketplace\/item\/(\d+)/)?.[1];
    if (currentItemId !== id) {
      return null;
    }

    let contentFound = false;
    for (let i = 0; i < 3; i += 1) {
      const hasTitle = await page.getCount('h1') || await page.getCount('[role="heading"][aria-level="1"]');
      if (hasTitle > 0) {
        contentFound = true;
        break;
      }
      await this.browser.humanDelay();
    }

    if (!contentFound) {
      throw new Failure('SCRAPE');
    }

    if (await page.evaluate<boolean>(EXPAND_DESCRIPTION_EXPRESSION)) {
      await this.browser.humanDelay(1000);
      // The control must expand text in place; a page change would mean it was the wrong one.
      if (await page.getUrl() !== currentUrl) throw new Failure('SCRAPE', undefined, 'See more left the listing page');
    }

    const snapshot = assertDetailsSnapshot(await page.evaluate<ListingDetailsSnapshot>(DETAILS_SNAPSHOT_EXPRESSION));
    return normalizeDetails(snapshot, id, url, this.now());
  }

  private async setLocationFilter(page: BrowserPage, location: string, radius?: number): Promise<void> {

    try {
      await this.browser.humanDelay(2000);
      await page.waitForSelector('[role="main"]', 10000);

      const clicked = await page.evaluate<boolean>(clickButtonByTextExpression('^Location:|Within [0-9]+ mi|\\bkm\\b|kilomètres|miles'));
      if (!clicked) throw new Error('Marketplace location button not found');

      await this.browser.humanDelay(2000);
      await page.waitForSelector(LOCATION_DIALOG_SELECTOR, 10000);
      await page.fill(LOCATION_INPUT_SELECTOR, location);
      await this.browser.humanDelay(3000);

      const suggestionSelector = '[role="option"], div[role="dialog"] ul li';
      let hasSuggestions = await page.getCount(suggestionSelector) > 0;
      if (!hasSuggestions) {
        await page.click(LOCATION_INPUT_SELECTOR);
        await this.browser.humanDelay(2000);
        hasSuggestions = await page.getCount(suggestionSelector) > 0;
      }
      if (!hasSuggestions) throw new Error('Marketplace returned no location suggestions');

      const suggestionClicked = await page.evaluate<boolean>(clickFirstMatchExpression(suggestionSelector));
      if (!suggestionClicked) throw new Error('Marketplace location suggestion could not be selected');

      if (radius !== undefined) await this.setRadiusInDialog(page, radius);
      const applied = await page.evaluate<boolean>(clickButtonByTextExpression('^(Appliquer|Apply)$', LOCATION_DIALOG_SELECTOR));
      if (!applied) throw new Error('Marketplace location apply button not found');
      await this.browser.humanDelay(3000);

      // The input only echoes what was typed, so check what the page says is now in effect.
      const city = location.split(',')[0]!.trim().toLowerCase();
      const state = await page.evaluate<{ appliedLocation: string | null; dialogOpen: boolean }>(APPLIED_LOCATION_EXPRESSION);
      if (state.dialogOpen || !state.appliedLocation?.toLowerCase().includes(city)) {
        throw new Error('Marketplace kept its previous location');
      }
    } catch (error) {
      throw new Failure('LOCATION', error, 'Failed to set Marketplace location filter');
    }
  }

  private async setRadiusInDialog(page: BrowserPage, radius: number): Promise<void> {
    const requestedKilometers = radius * 1.609344;
    // Preset values for the <select> control, whose option values are kilometers.
    const radiusKm = ['10', '25', '50', '100', '250'].reduce((closest, candidate) => (
      Math.abs(Number(candidate) - requestedKilometers) < Math.abs(Number(closest) - requestedKilometers)
        ? candidate
        : closest
    ));
    if (await page.getCount(RADIUS_SELECT_SELECTOR) > 0) {
      await page.select(RADIUS_SELECT_SELECTOR, radiusKm);
      return;
    }

    if (await page.getCount(RADIUS_BUTTON_SELECTOR) > 0) {
      // The place suggestions stay open over the control after one is picked, so a pointer click
      // would land on them. Click the control itself.
      const opened = await page.evaluate<boolean>(`(() => {
        const control = document.querySelector(${JSON.stringify(RADIUS_BUTTON_SELECTOR)});
        if (!control) return false;
        control.click();
        return true;
      })()`);
      if (!opened) throw new Error('Marketplace radius control could not be opened');
      await this.browser.humanDelay(1000);
      // Options are labelled in kilometers or miles depending on the account; pick the nearest.
      const clicked = await page.evaluate<boolean>(`(() => {
        const wantedKm = ${JSON.stringify(requestedKilometers)};
        const options = Array.from(document.querySelectorAll('[role="option"]')).map((option) => {
          const match = (option.textContent || '').match(/(\\d+(?:[.,]\\d+)?)\\s*(km|kilomètres|kilometers?|mi|miles?)\\b/i);
          if (!match) return null;
          const amount = Number(match[1].replace(',', '.'));
          return { option, km: /^mi/i.test(match[2]) ? amount * 1.609344 : amount };
        }).filter(Boolean);
        if (!options.length) return false;
        options.sort((a, b) => Math.abs(a.km - wantedKm) - Math.abs(b.km - wantedKm))[0].option.click();
        return true;
      })()`);
      if (!clicked) throw new Error(`No radius option found near ${radius} mi`);
      return;
    }

    throw new Error('Marketplace radius control not found');
  }
}

export const marketplaceManager = new MarketplaceManager();
