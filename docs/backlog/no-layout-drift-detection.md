---
worth: later
added: 2026-12-17
---
# nothing notices when Marketplace changes its layout

Live tests exist (`FACEBOOK_LIVE_TESTS=1`) but run only by hand. Selector drift shows up as a user-facing
SCRAPE error or quietly missing fields.

Unknown that settles worth: whether a scheduled live run (for example, a weekly local cron of `doctor`
plus one search, with field-coverage checks such as "% of cards with title, price and location") is worth
the extra traffic on the account. A cheaper alternative: save sanitized HTML snapshots from live
runs as new fixtures.
