export interface Listing {
  id: string;
  title: string | null;
  price: number | null;
  observedAt?: string;
  priceChange?: { previous:number; since:string; delta:number; dropped:boolean };
  /** ISO 4217 code, or null when the page shows no recognisable currency. */
  currency: string | null;
  location: string;
  description?: string;
  images: string[];
  seller: {
    id: string;
    name: string;
    rating?: number;
  };
  url: string;
  /** ISO time the CLI read this listing. Marketplace posting time is not scraped. */
  scrapedAt: string;
  category?: string;
  condition?: string;
}

export interface SearchOptions {
  query: string;
  location?: string;
  radius?: number;
  minPrice?: number;
  maxPrice?: number;
  category?: string;
  sort?: 'newest' | 'cheapest';
  limit?: number;
}

export type OutputFormat = 'json' | 'markdown';
