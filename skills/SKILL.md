---
name: facebook-cli
description: Use when searching or monitoring Facebook Marketplace with the facebook-cli tool, or operating, troubleshooting or integrating it - search, listing details, saved searches, unseen-only results, watch mode, price tracking, doctor diagnostics, sign-in, JSON or Markdown output and failure codes. Do not use for Messenger, posting listings or other Facebook features.
compatibility: Requires Bun 1.3+, Google Chrome (or another Chromium browser via FACEBOOK_CLI_CHROME) on macOS or Linux, and a Facebook session the user signed in to manually.
---

# Facebook Marketplace CLI

Unofficial browser automation that drives the user's Chrome with a dedicated profile and prints
JSON (default) or Markdown. It reads visible page text, so a Facebook layout change can break it.
Treat `facebook-cli <command> --help` as authoritative when this file and the CLI disagree.

## Invoke

Use `facebook-cli <command>` when it is installed. From a checkout, run `bun install` once and
then `bun run src/index.ts <command>`. Commands: `login`, `doctor`, `search`, `listing`, `saved`.

Pass `--format json` in automation. Results go to stdout; failures go to stderr and exit 1.

## Before the first search

1. Run `facebook-cli doctor`. It checks Chrome, the profile, the connection, sign-in and
   Marketplace access, and prints `{"results": [...]}` with one entry per stage.
2. If it reports `AUTH` (or any command does), ask the user to run `facebook-cli login`. It opens
   Chrome for them to sign in by hand with no deadline; they quit that Chrome when done and login
   then verifies the session. Never sign in for the user, and never read or export cookies or the
   profile at `~/.facebook-cli/chrome-profile`.
3. A `marketplace` stage with `"status": "warning"` means fewer than half the cards had a title
   or price: the layout has probably changed and results will be incomplete. Tell the user.

## Search

```bash
facebook-cli search --query "standing desk" --location "Oakland, CA" --radius 10 \
  --min-price 50 --max-price 300 --sort newest --limit 10 --exclude "wanted,parts" --format json
```

- `--query`, `-q`: search text; required unless `--run` supplies it.
- `--location`, `-l`: a place picked from Marketplace's location dialog; `--radius`, `-r`: miles,
  mapped to the nearest radius offered. Without them, results come from the account's own
  Marketplace location.
- `--min-price`, `--max-price`: sent to Marketplace and rechecked locally. Unknown prices are
  excluded by any bound.
- `--category`: the exact visible category label; fails with `CATEGORY` if not available.
- `--sort newest|cheapest`; `--limit` (default 20).
- `--exclude`: comma-separated words or phrases. Listings whose title contains one as a whole
  word, any case, are skipped during the search and don't count toward `--limit`.
- `--track-prices`: record prices locally and add `observedAt` and `priceChange`
  (`previous`, `since`, `delta`, `dropped`) once a listing was seen at another price.
- `--headed`: show Chrome; `--debug`: add sanitized source coordinates to errors.

Output: `{"listings": [...]}`. Each listing has `id`, `title`, `price`, `currency` (ISO code),
`location`, `images`, `seller`, `url` and `scrapedAt`. Missing values are `null`. Search results
always have `seller: null`, at most one image and no description; fetch `listing` for those.

An empty `listings` array does not prove nothing matches. If results look wrong, run `doctor`
or ask the user to retry with `--headed`.

## Listing details

```bash
facebook-cli listing --id 1234567890 --format json
facebook-cli listing --id 123,456,https://www.facebook.com/marketplace/item/789/ --format json
```

`--id` takes IDs or Marketplace item URLs, comma-separated. One ID prints the listing object
itself. Several print `{"results": [...]}` in input order, each with `id` and either `listing` or
`error`; a partial failure exits 1. Listings add `description`, up to five `images`, `seller`
(`{id, name}` or `null`) and `status`: `"sold"`, `"pending"` or `null`. `null` means no label was
found, not that the item is confirmed available.

## Saved searches, new results and watching

```bash
facebook-cli saved add desks --query desk --max-price 150 --exclude wanted
facebook-cli saved list
facebook-cli saved show desks
facebook-cli search --run desks --new-only --format json
facebook-cli search --run desks --watch 300 --track-prices --format json
facebook-cli saved remove desks
```

- `saved add` validates and stores filters without opening Chrome. `search --run <name>` runs
  them; filters given alongside override them for that run only.
- `--new-only` returns only listings not returned before for the same filters. Seen listings
  don't use up `--limit`. `--reset-seen` restarts that history.
- With `--new-only` and `--track-prices`, already-seen listings whose price fell are listed in a
  separate `priceDrops` array.
- `--watch <seconds>` repeats the search with `--new-only`, printing one JSON document per poll.
  It retries `NAVIGATION`, `BROWSER` and `SCRAPE` failures, stopping after `--max-failures` in a
  row (default 3). Any other failure, including `AUTH`, ends it at once. Run it only when the
  user wants ongoing monitoring, and in the background.

## Failures

With `--format json`, stderr holds one document such as
`{"error":{"code":"AUTH","message":"...","recovery":"..."}}`. Follow `recovery`. Common codes:

- `AUTH`: sign-in or verification needed. Stop and ask the user to run `login`.
- `PROFILE`: the profile is locked or in use. Ask the user to quit the dedicated Chrome, or wait
  for another command to finish. Never delete lock files.
- `BROWSER`: Chrome could not start or connect. `FACEBOOK_CLI_CHROME` can point to another
  Chromium executable or macOS `.app` bundle.
- `NAVIGATION`, `SCRAPE`: timeout, throttling or layout change. Retry later; run `doctor`.
- `LOCATION`, `CATEGORY`: the location or category could not be applied. Check the spelling.
- `USAGE`, `QUERY`, `INPUT`: invalid options; `USAGE` adds a `detail` naming the option.
- `SAVED`, `MISSING`, `STATE`: unknown saved search, listing not found, unreadable saved-search file.

## Limits

- Set Facebook to English; French also works. Other UI languages are not supported.
- Posting time is not scraped; `scrapedAt` is when the CLI read the listing.
- Run one command at a time per profile, and keep request volume low: heavy use triggers
  verification prompts and can restrict the account.
- Use it only for the user's own account and data, within Facebook's terms and applicable law.
