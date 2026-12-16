export interface Listing {
  id: string;
  title: string | null;
  price: number | null;
  currency: string;
  location: string;
  description?: string;
  images: string[];
  seller: {
    id: string;
    name: string;
    rating?: number;
  };
  url: string;
  postedAt: Date;
  category?: string;
  sort?: 'newest' | 'cheapest';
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
