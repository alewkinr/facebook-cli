export interface Listing {
  id: string;
  title: string | null;
  price: number | null;
  observedAt?: string;
  priceChange?: { previous:number; since:string; delta:number; dropped:boolean };
  /** ISO 4217 code, or null when the page shows no recognisable currency. */
  currency: string | null;
  /** null when neither the card nor the page names a place. */
  location: string | null;
  description?: string;
  /**
   * Listing pages only: "sold" or "pending" when the page shows that label (English or French),
   * otherwise null. Search results leave it out.
   */
  status?: 'sold' | 'pending' | null;
  images: string[];
  /** null on search results, which never show one, and when a listing page names none. */
  seller: {
    /** Marketplace profile ID, or null when the profile link carries none. */
    id: string | null;
    name: string;
  } | null;
  url: string;
  /** ISO time the CLI read this listing. Marketplace posting time is not scraped. */
  scrapedAt: string;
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
  /**
   * IDs already reported. They don't count toward `limit` and are returned after it, so
   * callers can refresh them. Scanning stops after SCAN_BUDGET × limit matching cards.
   */
  exclude?: ReadonlySet<string>;
  /** Lowercase words or phrases; a listing whose title contains one as a whole word is skipped. */
  excludeWords?: readonly string[];
}

export type OutputFormat = 'json' | 'markdown';
