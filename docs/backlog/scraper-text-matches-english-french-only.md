---
worth: later
where: src/lib/marketplace.ts:81
added: 2026-12-17
---
# scraper text matching is hard-coded to English and French

Several places in the scraper rely on UI text:

- the title/location split on `" dans "` (with no English `" in "` equivalent);
- `EMPTY_RESULTS_EXPRESSION`;
- the location-dialog `aria-label`s;
- `Apply|Appliquer`;
- `free|gratuit`;
- `'Informations vendeur'`;
- `km|kilomètres|miles`.

With Facebook set to any other language, search fails as SCRAPE or quietly loses fields.

Unknown that settles worth: which UI languages the CLI actually runs under. If it's only EN/FR, a
note in the docs is enough. Otherwise switch to structural selectors and `aria` roles, or force the
`locale=en_US` URL parameter if Marketplace honours it.
