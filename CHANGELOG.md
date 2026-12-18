# Unreleased

## Upgrade from 2.0

- Listings no longer carry `postedAt`, which always held the scrape time rather than the posting time. Read `scrapedAt` (an ISO string) for when the CLI saw the listing. Markdown output drops its "Posted" line.
- `currency` is now `null` when the price shows no recognisable symbol or code, instead of defaulting to EUR. Prices in pounds, francs, złoty and other currencies now parse with their ISO code. A bare `$` is still reported as USD. Price history for listings whose detected currency changes starts a new series.
- Markdown shows free listings as `Free` and omits the code when the currency is unknown.
- Missing values are `null` instead of placeholder strings: `title` (was `Unknown Item` on listings), `location` (was `Unknown Location`) and `seller` (was `Unknown Seller` / `Unknown`). Search results have `seller: null`, since cards never show one, and a seller without a profile ID has `id: null` instead of `""`. Markdown still prints Unknown.

## Changes

- Search results include the card thumbnail in `images` when Facebook serves one.
- Saved searches moved to their own command: `search --save NAME` is now `saved add NAME`, `search --list-saved` is `saved list` and `search --remove-saved NAME` is `saved remove NAME`. `saved list` prints `{"searches": {...}}` and honors `--format markdown`. `search --run NAME` is unchanged. A search without a query now fails with the `QUERY` code instead of a generic `USAGE` error.
- Error codes no longer depend on message wording. A failed `--location` or `--radius` now reports `LOCATION` instead of `SCRAPE`, Chrome exiting abnormally during `login` reports `BROWSER` instead of `AUTH`, and permission problems on `~/.facebook-cli` report `PROFILE` instead of `INTERNAL`.
- Local tracking files stay bounded. `--track-prices` stores a price only when it changes and keeps the latest 100 changes per listing, so `priceChange.since` is when the previous price was first seen. `--new-only` remembers the latest 2,000 IDs returned per search. Markdown omits unchanged prices.
- A damaged `seen.json` or `prices.json` is moved aside as `*.corrupt` with a warning instead of failing every search. A damaged `searches.json` fails with the new `STATE` code naming the file, rather than `INTERNAL`.
- `--new-only` searches running in parallel no longer erase each other's seen IDs: a search re-reads `seen.json` when it commits and replaces only its own entry.
- `listing --id` accepts Marketplace item URLs, ignores duplicate and empty entries, and rejects malformed IDs with `USAGE` before Chrome starts, for one ID and for several. A malformed ID in a batch now fails the whole command instead of producing a per-ID error entry.
- `--new-only` (and therefore `--watch`) no longer returns nothing when the first `--limit` results are all seen: seen listings don't count toward the limit, and the search scrolls up to five times the limit in matching cards to find new ones.
- `USAGE` errors include a `detail` naming the invalid option or value, in JSON and text output. With `--format json`, diagnostics written while a command runs (such as the damaged-cache warning) are no longer turned into a spurious `USAGE` error.
- `search` and `listing` no longer load the Facebook home page before every run and every `--watch` poll. They confirm the session on the Marketplace page they load anyway. `login` and `doctor` still check the home page.
- `FACEBOOK_CLI_CHROME` selects another Chromium-based browser or a custom Chrome install instead of stock Google Chrome.
- `listing` expands a description collapsed behind "See more" before reading it.
- `doctor` reports the share of Marketplace cards with a title, price, location and image, and warns when title or price coverage drops below half, a sign of layout drift.
- `--watch` keeps polling through network, browser and page failures, stopping after `--max-failures` in a row (default 3). Verification prompts and other failures still end it at once.
- `--radius` no longer fails with LOCATION on Marketplace's current location dialog, whose radius control is a label covered by the place suggestions. `--location` and `--radius` work again: the place and radius are chosen with real key presses and Apply with a real click, because Facebook's dialog ignores script clicks. Before, the location was silently not applied and results came from the account's own Marketplace location. The search now checks the location the page reports after Apply and fails with LOCATION if it doesn't match.
- Search no longer returns an item from the top bar's Notifications panel as a result.
- `search --new-only` (and `--watch`) with `--track-prices` reports listings already shown whose price dropped in a separate `priceDrops` array.
- Search cards read title, price and place from the card's separate text elements, so places without a US-style state code ("Paris, France", "Köln") and titles after a leading currency symbol are recognized. Cards that can't be split report `null` instead of a price or title as the place. Listing pages accept any "Place, Region" location.
- `listing` reports `status: "sold" | "pending" | null` from the page's Sold or Pending label (English or French).
- `search` and `saved add` accept `--exclude case,wanted` to skip listings by title words; skipped listings don't use up `--limit` or get marked seen.
- The README shows how to turn `--watch` output into macOS or Linux desktop alerts with `jq`.
- Markdown output formats prices with currency symbols (`€300`, `CA$80`), titles missing listings "Untitled listing", heads `listing` output "Facebook Marketplace Listing" with the full description, and renders batch `listing` results as one numbered document with errors inline.
- English Facebook is the supported UI language. Card titles split on " in " as well as " dans ", at the last occurrence, and `--radius` picks the nearest option whether Marketplace labels it in miles or kilometers.

# 2.0.0

## Upgrade from 1.x

- Install Bun 1.3 or newer and regular Google Chrome on macOS or Linux.
- Run `facebook-cli login`, complete verification yourself, then quit the dedicated Chrome instance. Run `facebook-cli doctor` to check access. If you already signed in with the dedicated profile, start with `doctor`.
- The CLI uses `~/.facebook-cli/chrome-profile`. It ignores legacy Facebook password variables, exported cookies and `FACEBOOK_SESSION_DIR`. Keep this directory private.
- Update JSON consumers to accept `null` for unknown prices. Zero means a free listing. Price bounds exclude unknown prices.
- Pass `--format json` explicitly for structured errors on stderr. Check exit status before treating an empty response as a successful search.

## Changes

- Search collects unique results across scrolls, applies price bounds and checks category selection. Use `--sort newest` or `--sort cheapest`.
- Save filters with `search --save desks -q desk`. Use `search --run desks --new-only` to see unseen results or `search --run desks --watch 300` to repeat every five minutes.
- Fetch multiple listings in order with `listing --id 123,456`. Each result includes a listing or an error. Partial failure exits with status 1.
- Add `--track-prices` to record local price history by listing and currency.
- Chrome can recover a stale local profile lock when its owner has exited. The CLI leaves lock files to Chrome.
