# Facebook CLI

A headless CLI for exploring Facebook Marketplace. It drives your regular Google Chrome
through the pinned [`agent-browser`](https://www.npmjs.com/package/agent-browser) CLI and
prints JSON or Markdown for scripts and LLMs.

- **Search** by keyword, location, radius, price range, category and sort order.
- **Listing details** for one or many IDs in a single browser session.
- **Saved searches**, **unseen-only results**, **watch mode** and **price tracking**, kept
  in local files.
- **Manual sign-in** in a dedicated Chrome profile; no credentials pass through the CLI.
- **Stable error codes** with recovery advice, as text or JSON.

This is unofficial browser automation, not a Facebook API client. See the
[disclaimer](#disclaimer).

## Installation

Requires Bun 1.3 or newer and regular Google Chrome in its standard location on macOS
or Linux. To use another Chromium-based browser (Chromium, Chrome Beta, Brave) or a custom
install, set `FACEBOOK_CLI_CHROME` to its executable, or on macOS to its `.app` bundle.
Node.js is not required: the pinned `agent-browser` launcher runs through the active Bun
runtime. Windows is not supported.

```bash
git clone https://github.com/alewkinr/facebook-cli.git
cd facebook-cli
bun install
bun run build
```

Run from the checkout with `bun run src/index.ts <command>`, or use the built
`facebook-cli` binary. The examples below use `facebook-cli`.

## Sign in

```bash
facebook-cli login
```

This opens Chrome with the dedicated profile at `~/.facebook-cli/chrome-profile`.
Complete Facebook sign-in and any Google verification yourself; there is no deadline.
Chrome runs directly, without agent-browser or remote debugging. Quit that Chrome
instance when finished (on macOS use Cmd+Q in that instance; closing the window alone
may leave Chrome running).

After Chrome exits, login checks the saved session headlessly and exits 1 with an
AUTH error if sign-in did not stick. Repeat `login` whenever a command reports an
expired session or a verification prompt.

## Commands

### search

```bash
# Basic search
facebook-cli search --query "vintage bike"

# With filters
facebook-cli search \
  --query "laptop" \
  --location "San Francisco, CA" \
  --radius 20 \
  --min-price 100 \
  --max-price 500 \
  --sort cheapest \
  --limit 10
```

| Option | Description |
| --- | --- |
| `--query`, `-q` | Search text. Required unless `--run` supplies it. |
| `--location`, `-l` | Place picked from Marketplace's location dialog. The search fails with `LOCATION` unless the page confirms it. Facebook may keep it as the account's Marketplace location afterwards. |
| `--radius`, `-r` | Radius in miles, mapped to the nearest radius Marketplace offers (miles or km). |
| `--min-price`, `--max-price` | Price bounds, sent to Marketplace and rechecked locally. |
| `--category` | Exact visible Marketplace category label. |
| `--exclude` | Comma-separated words or phrases; listings whose title contains one as a whole word (any case) are skipped and don't count toward `--limit`. |
| `--sort` | `newest` or `cheapest`. Default follows Marketplace. |
| `--limit` | Maximum results (default 20). |
| `--format` | `json` (default) or `markdown`. |
| `--track-prices` | Record prices and report changes (see [Price tracking](#price-tracking)). |
| `--headed` | Show the browser window. |
| `--debug` | Add sanitized source coordinates to errors. |

Behavior worth knowing:

- Set Facebook to English. The scraper reads visible UI text such as Apply, Free and empty-result
  messages; French also works, other languages are not supported.
- Listings with no known price appear as `null`; any price bound excludes them.
- Search reads up to 30 scroll batches, stopping at the limit or after two batches with
  no new IDs.
- `--sort newest` asks Marketplace for creation order and relies on the site honoring
  it. `--sort cheapest` also orders the collected cards locally, unknown prices last.
  Neither guarantees ordering beyond the collected results.
- `--category` fails with a CATEGORY error when the label is not visible or the
  selection cannot be confirmed, rather than silently searching unfiltered.

### listing

```bash
facebook-cli listing --id 1234567890 --format markdown
facebook-cli listing --id 123,456,789
facebook-cli listing --id https://www.facebook.com/marketplace/item/123/
```

`--id` takes listing IDs or Marketplace item URLs, comma-separated. Duplicates and empty
entries are dropped; anything else fails with `USAGE` before Chrome starts.

A single ID prints the listing object. Comma-separated IDs share one browser session
and print `{"results": [...]}` in input order, where each entry has `id` and either
`listing` or `error`. A partial failure exits 1. A verification prompt stops further
requests. `--format`, `--track-prices`, `--headed` and `--debug` work as for `search`.

### saved

```bash
facebook-cli saved add desks --query desk --max-price 150 --limit 5
facebook-cli saved list [--format markdown]
facebook-cli saved show desks
facebook-cli saved remove desks
facebook-cli search --run desks --limit 10
```

`saved add` takes the same filters as `search`, validates them without opening Chrome and
replaces an existing name. `search --run <name>` runs a saved search; filters passed with it
override the saved ones for that run only.

### Unseen results

```bash
facebook-cli search --run desks --new-only
facebook-cli search --run desks --new-only --reset-seen
```

`--new-only` returns all matches the first time, then only IDs not returned before. IDs
are remembered after output succeeds, so a failed run can be retried. The latest 2,000 IDs
returned are kept per search; a listing forgotten that way is reported as new again. A search is
identified by its filters, including sort but excluding limit and saved name.
`--reset-seen` replaces that history with the current batch. With `--new-only`, seen
listings don't count toward `--limit`: the search scrolls past them until it has `--limit`
new ones, giving up after five times the limit in matching cards.

### Watch

```bash
facebook-cli search --run desks --watch 300
```

Runs immediately with unseen tracking, then waits 300 seconds after each completed poll.
Each poll prints one result document. `--reset-seen` applies to the first poll only.
Ctrl-C interrupts the wait or stops at an operation boundary.

A network, browser or page failure (`NAVIGATION`, `BROWSER`, `SCRAPE`) is reported and the
watch tries again after the usual wait. After `--max-failures` such failures in a row (default
3) it stops and exits 1. Any other failure, including a verification prompt (`AUTH`), ends the
watch at once.

A watch only writes to stdout. To get a desktop alert for each new listing, pipe it through
`jq`, which reads one JSON document per poll. Errors go to stderr and never reach the pipe.

```bash
# macOS
facebook-cli search --run desks --watch 300 \
  | jq --unbuffered -r '.listings[] | "\(.title // "Untitled") — \(.price // "?") \(.currency // "")"' \
  | while read -r line; do
      osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "Marketplace"' -e 'end run' "$line"
    done

# Linux
facebook-cli search --run desks --watch 300 \
  | jq --unbuffered -r '.listings[] | "\(.title // "Untitled") — \(.price // "?") \(.currency // "")"' \
  | while read -r line; do notify-send Marketplace "$line"; done
```

Passing the text as an argument keeps quotes in titles from breaking the alert. To be alerted
to price drops on listings the watch already reported, add `--track-prices` and select
`.priceDrops[] | "\(.title // "Untitled") now \(.price) \(.currency // "")"` instead (see
[Price tracking](#price-tracking)).

### Price tracking

Add `--track-prices` to `search` or `listing` to record known prices in
`~/.facebook-cli/prices.json`. A price is stored only when it differs from the last one
recorded, keeping the latest 100 changes per listing. Output then includes `observedAt` and,
after an earlier observation in the same currency, `priceChange`, where `since` is when the
previous price was first seen and `delta` is 0 for an unchanged price:

```json
"priceChange": { "previous": 220, "since": "2026-12-10T09:00:00.000Z", "delta": -20, "dropped": true }
```

With `--new-only` or `--watch`, listings shown before are left out of `listings`. Adding
`--track-prices` also records their prices, and the ones whose price fell are listed in a separate
`priceDrops` array (a "Price drops" section in Markdown). Only seen listings that the search
reached are checked, so a drop beyond the scanned results is not reported.

### doctor

```bash
facebook-cli doctor
```

Checks, in order, the Chrome install, the profile, the browser connection, sign-in and
Marketplace access. It prints `{"results": [...]}` with one `ok`, `warning`, `failed` or
`skipped` entry per stage and exits 1 on failure. Stages after a failure are skipped.

The Marketplace stage also reads the listing cards on that page, with no extra requests, and
reports which share carried each field:

```json
{"stage":"marketplace","status":"ok","coverage":{"cards":24,"title":0.96,"price":1,"location":0.92,"image":1}}
```

If fewer than half the cards have a title or a price, the stage reports `warning`: Marketplace
has probably changed its layout and results will be incomplete. A warning still exits 0. Run
`doctor` on a schedule if you want early notice.

## Output

JSON goes to stdout. Pass `--format json` explicitly in automation.

```json
{
  "listings": [
    {
      "id": "123456",
      "title": "Vintage Road Bike",
      "price": 200,
      "currency": "USD",
      "location": "San Francisco, CA",
      "images": [],
      "seller": null,
      "url": "https://facebook.com/marketplace/item/123456",
      "scrapedAt": "2026-12-17T10:00:00.000Z"
    }
  ]
}
```

Know the current limits of the data:

- Search results carry at most one thumbnail and no seller. Fetch `listing` for full photos and the seller.
- `scrapedAt` is when the CLI read the listing. When it was posted is not scraped yet.
- Missing values are `null`: `title`, `price`, `currency`, `location`, `seller` (always `null`
  on search results) and `seller.id`. Markdown shows them as Unknown.
- `listing` adds `status`: `"sold"` or `"pending"` when the page shows that label, otherwise
  `null`. `null` means no label was found, not that the item is confirmed available.
- `currency` is an ISO code read from the price symbol or code (`£`, `CA$`, `zł`, `CHF`, …) and
  `null` when the price shows none. A bare `$` is reported as USD, even for other dollar currencies.

`--format markdown` renders the same data for reading. Prices use the currency symbol (`$200`,
`€300`, `CA$80`). `listing` prints the full description; `search` shows a 200-character preview.
A batch `listing` renders one document with failed IDs inline.

```markdown
# Facebook Marketplace Search

## 1. Vintage Road Bike
- **ID:** 123456
- **Price:** $200
- **Location:** San Francisco, CA
- **Seller:** Unknown
- **URL:** https://facebook.com/marketplace/item/123456
```

## Errors

Failures exit 1 and print one message with recovery advice to stderr. With
`--format json`, stderr holds a single JSON document and stdout stays empty:

```json
{"error":{"code":"AUTH","message":"Facebook sign-in or verification required","recovery":"Run facebook-cli login and quit dedicated Chrome after signing in."}}
```

Codes: `AUTH`, `PROFILE`, `BROWSER`, `NAVIGATION`, `SCRAPE`, `LOCATION`, `CATEGORY`, `SAVED`, `STATE`, `QUERY`,
`USAGE`, `INPUT`, `MISSING`, `INTERNAL`. `USAGE` errors add a `detail` naming the
offending option or value, for example
`"detail":"Error: Invalid option 'limit': Too small: expected number to be >0"`. `--debug`
adds sanitized source coordinates, never exception text, URLs or local paths. Ctrl-C exits 130.

An empty result is not proof that nothing matches. If results look wrong, run
`facebook-cli doctor` or retry with `--headed`.

## Chrome and local data

Everything lives in `~/.facebook-cli`, created owner-only (`0700`):

| Path | Contents |
| --- | --- |
| `chrome-profile/` | Dedicated Chrome profile with your Facebook session. |
| `searches.json` | Saved searches. |
| `seen.json` | Seen listing IDs per filter set. |
| `prices.json` | Price observations per listing and currency. |

An unreadable `seen.json` or `prices.json` is renamed to `*.corrupt` and started afresh.
An unreadable `searches.json` is never discarded: commands fail with `STATE` until it is
fixed or removed.

Keep the directory private. Your personal Chrome profile is never used. The CLI ignores
legacy credentials, `FACEBOOK_SESSION_DIR` and exported cookie files.

When the profile is free, `search`, `listing` and `doctor` start Chrome on a temporary
local debugging port, connect agent-browser, then quit Chrome. If the dedicated Chrome
is already running with `--remote-debugging-port=9222`, they reuse it: the CLI verifies
the profile lock, process and local listener with `ps` and `lsof`, opens a fresh tab,
and closes only that tab.

Run one command at a time. If the profile is locked, quit the dedicated Chrome instance
and wait for other commands to finish. Leave Chrome's lock files intact. Local JSON
files are not locked: searches running in parallel keep each other's seen IDs, but two
commands saving at the same instant can still lose one update.

Set `FACEBOOK_SLOW_MO` to add a delay in milliseconds between browser steps.

## Development

```bash
bun run dev -- search --query desk   # run from source
bun run typecheck
bun run lint
bun run build
```

Offline tests use page doubles and local HTML fixtures. The fixtures need the
agent-browser runtime (`bun run browser:install`):

```bash
FACEBOOK_LIVE_TESTS=0 bun test --no-env-file
```

Live tests need explicit `FACEBOOK_LIVE_TESTS=1` and a signed-in dedicated profile.

### Architecture

```
src/
  index.ts                # CLI entry, JSON error mode, interrupt handling
  config.ts               # Runtime settings and private directory checks
  commands/
    login.ts              # Manual Chrome sign-in and session check
    doctor.ts             # Staged access diagnostics
    marketplace.ts        # search and listing commands
    saved.ts              # saved list/show/add/remove
    filters.ts            # Filter options shared by search and saved add
  lib/
    agent-browser.ts      # agent-browser process adapter
    browser.ts            # Browser session manager and human-like delays
    chrome.ts             # Chrome discovery and dedicated profile paths
    chrome-connection.ts  # Launch, attach and tab ownership over CDP
    auth.ts               # Sign-in and verification detection
    marketplace.ts        # Search and listing scraping
    state.ts              # Saved searches, seen IDs and price history
    watch.ts              # Polling loop for --watch
    errors.ts             # Failure codes, classification and reporting
    interrupt.ts          # SIGINT/SIGTERM cancellation
    utils.ts              # Delays and Markdown rendering
  types/
    index.ts              # Listing and search option types
```

An agent skill for this CLI lives in `skills/SKILL.md`; install it with
`bun run install:skill`.

## Disclaimer

This tool uses browser automation to interact with Facebook, which may violate
Facebook's Terms of Service. Use it only with accounts and data you are authorized to
access, and at your own risk.

## License

MIT. See [LICENSE](LICENSE). The original code is by
[lotrez](https://github.com/lotrez/facebook-cli); this fork's changes are by alewkinr.
