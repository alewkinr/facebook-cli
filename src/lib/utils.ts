import { config } from '../config';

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

function formatPrice(price: number | null, currency: string | null): string {
  if (price === null) return 'Unknown';
  if (price === 0) return 'Free';
  return (currency === 'USD' ? '$' : '') + price + (currency ? ' ' + currency : '');
}

export function toMarkdownListings(listings: any[]): string {
  if (listings.length === 0) {
    return '# Facebook Marketplace Search\n\nNo listings found.\n';
  }

  let markdown = '# Facebook Marketplace Search\n\n';
  
  listings.forEach((listing, index) => {
    markdown += `## ${index + 1}. ${listing.title}\n`;
    if (listing.priceChange) {
      const {dropped,delta,previous,since} = listing.priceChange;
      markdown += `- **Price ${dropped ? 'drop' : 'change'}:** ${delta}${listing.currency ? ' ' + listing.currency : ''} (from ${previous} on ${since})\n`;
    }
    markdown += `- **ID:** ${listing.id}\n`;
    markdown += `- **Price:** ${formatPrice(listing.price, listing.currency)}\n`;
    markdown += `- **Location:** ${listing.location}\n`;
    markdown += `- **Seller:** ${listing.seller?.name || 'Unknown'}\n`;
    markdown += `- **URL:** ${listing.url}\n`;
    if (listing.description) {
      markdown += `- **Description:** ${listing.description.substring(0, 200)}${listing.description.length > 200 ? '...' : ''}\n`;
    }
    markdown += '\n';
  });

  return markdown;
}
