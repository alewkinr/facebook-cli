import { option } from '@bunli/core';
import { z } from 'zod';

/** Splits `--exclude` into lowercase words or phrases, dropping blanks and repeats. */
export function parseExcludeWords(raw: string): string[] {
  return [...new Set(raw.split(',').map(word => word.trim().toLowerCase()).filter(Boolean))];
}

/** Search filters shared by `search` and `saved add`. */
export const filterOptions = {
  query: option(z.string().min(1).optional(), {
    description: 'Search query',
    short: 'q',
  }),
  location: option(z.string().optional(), {
    description: 'Location (e.g., "San Francisco, CA")',
    short: 'l',
  }),
  radius: option(z.coerce.number().finite().positive().optional(), {
    description: 'Search radius in miles',
    short: 'r',
  }),
  'min-price': option(z.coerce.number().finite().nonnegative().optional(), {
    description: 'Minimum price',
  }),
  'max-price': option(z.coerce.number().finite().nonnegative().optional(), {
    description: 'Maximum price',
  }),
  sort: option(z.enum(['newest', 'cheapest']).optional(), { description: 'Order by newest or cheapest' }),
  category: option(z.string().optional(), {
    description: 'Category filter',
  }),
  limit: option(z.coerce.number().finite().int().positive().optional(), {
    description: 'Maximum results',
  }),
  exclude: option(
    z.string().transform(parseExcludeWords).pipe(z.array(z.string()).min(1)).optional(),
    { description: 'Skip listings whose title contains any of these comma-separated words' },
  ),
};

export const formatOption = option(z.enum(['json', 'markdown']).default('json'), {
  description: 'Output format',
});

export const debugOption = option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'});
