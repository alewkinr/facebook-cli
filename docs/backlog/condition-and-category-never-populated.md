---
worth: later
where: src/types/index.ts
added: 2026-12-17
---
# Listing.condition and Listing.category are declared but never filled

`Listing` declares `condition?`, `category?` and `seller.rating?`, but no scraper path sets them. The
README examples suggest richer data than the CLI ever returns.

Unknown that settles worth: whether the detail page exposes condition and category in a stable
structure. If it does, scrape them. If not, delete the fields from the type.
