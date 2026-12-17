---
worth: later
where: src/commands/marketplace.ts:81
added: 2026-12-17
---
# --new-only applies the limit before filtering out seen IDs

`marketplace.search` stops collecting at `limit` matches, and only then does `state.unseen` remove
known IDs. With the default sort, if the first 20 results are already seen, `--new-only` returns
nothing even when newer listings sit further down the feed. This is documented, but it surprises users.

Unknown that settles worth: whether it misses listings in practice. With `--sort newest`, new items
should come first. Fix if needed: pass the seen set into the scraper so seen IDs don't count toward
`limit`.
