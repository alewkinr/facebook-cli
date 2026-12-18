import { config } from '../config';
import type { Listing } from '../types';

export function randomDelay(fixedDelay?: number): Promise<void> {
  if (config.runtime.disableDelays) return Promise.resolve();

  const delay = fixedDelay ?? Math.floor(
    Math.random() * (config.delays.max - config.delays.min + 1) + config.delays.min
  );
  return new Promise(resolve => setTimeout(resolve, delay));
}

export function formatDate(date: Date): string {
  return date.toISOString();
}

function formatAmount(amount: number, currency: string | null): string {
  if (!currency) return String(amount);
  try {
    // en-US keeps the output stable across machines: $200, €300, £45, CA$80.
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export function formatPrice(price: number | null, currency: string | null): string {
  if (price === null) return 'Unknown';
  if (price === 0) return 'Free';
  return formatAmount(price, currency);
}

function renderListing(listing: Listing, index: number, fullDescription: boolean): string {
  let markdown = `## ${index + 1}. ${listing.title ?? 'Untitled listing'}\n`;
  markdown += `- **ID:** ${listing.id}\n`;
  markdown += `- **Price:** ${formatPrice(listing.price, listing.currency)}\n`;
  if (listing.priceChange?.delta) {
    const {dropped,delta,previous,since} = listing.priceChange;
    const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
    markdown += `- **Price ${dropped ? 'drop' : 'change'}:** ${sign}${formatAmount(Math.abs(delta), listing.currency)}`
      + ` (from ${formatAmount(previous, listing.currency)} on ${since.slice(0, 10)})\n`;
  }
  markdown += `- **Location:** ${listing.location ?? 'Unknown'}\n`;
  if (listing.status) markdown += `- **Status:** ${listing.status === 'sold' ? 'Sold' : 'Pending'}\n`;
  markdown += `- **Seller:** ${listing.seller?.name || 'Unknown'}\n`;
  markdown += `- **URL:** ${listing.url}\n`;
  if (listing.description) {
    const text = fullDescription || listing.description.length <= 200
      ? listing.description : listing.description.slice(0, 200) + '...';
    markdown += fullDescription ? `\n${text}\n` : `- **Description:** ${text}\n`;
  }
  return markdown + '\n';
}

export interface MarkdownOptions {
  heading?: string;
  /** Print descriptions whole, as a paragraph, instead of a 200-character preview. */
  fullDescription?: boolean;
}

export function toMarkdownListings(listings: Listing[], options: MarkdownOptions = {}): string {
  const { heading = 'Facebook Marketplace Search', fullDescription = false } = options;
  if (listings.length === 0) return `# ${heading}\n\nNo listings found.\n`;
  return `# ${heading}\n\n` + listings.map((listing, index) => renderListing(listing, index, fullDescription)).join('');
}

export type ListingResult =
  | { id: string; listing: Listing; error?: undefined }
  | { id: string; listing?: undefined; error: { code: string; message: string; recovery: string } };

export function toMarkdownResults(results: ListingResult[]): string {
  return '# Facebook Marketplace Listings\n\n' + results.map((row, index) => row.listing
    ? renderListing(row.listing, index, true)
    : `## ${index + 1}. Listing ${row.id}\n- **Error:** ${row.error.code}: ${row.error.message}. ${row.error.recovery}\n\n`).join('');
}
