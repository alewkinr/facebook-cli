---
worth: later
where: src/lib/marketplace.ts:198
added: 2026-12-17
---
# listing age is not scraped

Listings carry `scrapedAt` only. Marketplace shows the age on detail pages ("Listed 3 days ago",
"il y a 3 jours") and sometimes on cards, but nothing reads it, so "newest" questions rely on
`--sort newest` alone. Replaced the misleading `postedAt` (which held the scrape time) in the same change
that filed this.

Unknown that settles worth: whether the age text has a stable location and a parseable format across
locales. Capture real detail pages during [[backlog-run-unverified-live]]. If they work, add a nullable
`listedAt` derived from the relative text plus `scrapedAt`.
