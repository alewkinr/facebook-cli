# Facebook CLI

A headless CLI tool for exploring Facebook Marketplace using the pinned `agent-browser` CLI.

## Features

- **Marketplace Search**: Search for listings by keyword, location, price range, and category
- **Listing Details**: Get detailed information about specific listings
- **Manual login**: Sign in once in regular Google Chrome
- **Headless Operation**: Search and listing run in the background by default
- **LLM-Ready Output**: Supports JSON and Markdown output formats

## Installation

Requires Bun 1.3 or newer. Node.js is not required: the project invokes the
pinned `agent-browser` launcher through the active Bun runtime.

```bash
# Clone the repository
git clone <repository-url>
cd facebook-cli

# Install dependencies
bun install

bun run build
```

## Usage

### Sign in

Install regular Google Chrome in its standard location on macOS or Linux.
Run `facebook-cli login` (or `bun run src/index.ts login` from the checkout).
Complete Facebook sign-in and any Google verification yourself. Chrome runs
directly without agent-browser or a login deadline. Quit the dedicated Chrome
instance when finished (on macOS use Cmd+Q in that instance). Closing the window
alone may leave Chrome running. Exiting Chrome does not confirm authentication.

Run `facebook-cli search --query laptop --limit 1`, then
`facebook-cli listing --id <returned-id>` to check reuse. Both commands use
the pinned agent-browser with the same regular Chrome executable and profile.
When the profile is free, the CLI starts Chrome directly on a temporary local
debugging port, connects agent-browser, then quits that Chrome process. Add
`--headed` to see it.

If the dedicated browser is already running with `--remote-debugging-port=9222`,
search and listing reuse it. The CLI checks the profile lock, Chrome process and
local listener with `ps` and `lsof` before connecting. Each command opens and
selects a fresh tab, then closes only that tab. Existing windows stay open and
retain their current display mode. Manual login always runs without debugging.

### Marketplace Commands

**Search for listings:**
```bash
# Basic search
bun run src/index.ts search --query "vintage bike"

# With filters
bun run src/index.ts search \
  --query "laptop" \
  --location "San Francisco, CA" \
  --radius 20 \
  --min-price 100 \
  --max-price 500 \
  --limit 10 \
  --format json

# Output as markdown
bun run src/index.ts search --query "furniture" --format markdown

# Show browser window (headed mode)
bun run src/index.ts search --query "car" --headed
```

**Get listing details:**
```bash
bun run src/index.ts listing --id 1234567890 --format markdown
```

## Configuration

Chrome manages session state in `~/.facebook-cli/chrome-profile` (owner-only,
outside the checkout). Keep the entire directory private. The CLI ignores legacy
credentials, `FACEBOOK_SESSION_DIR` and exported cookie files. Your personal Chrome
profile stays separate. Use `FACEBOOK_SLOW_MO` for extra delay in milliseconds.

Run one command at a time. If the profile is locked, quit the dedicated Chrome
instance and wait for other commands to finish. Leave Chrome's locks intact.
For an expired session or verification prompt, run `facebook-cli login` again.

## Output Formats

### JSON (default)
Structured data suitable for programmatic use:
```json
{
  "listings": [
    {
      "id": "123456",
      "title": "Vintage Road Bike",
      "price": 200,
      "currency": "USD",
      "location": "San Francisco, CA",
      "seller": { "name": "John D.", "id": "789" },
      "url": "https://facebook.com/marketplace/item/123456",
      "images": ["https://..."],
      "postedAt": "2026-02-08T10:00:00.000Z"
    }
  ]
}
```

### Markdown
Human-readable format optimized for LLM consumption:
```markdown
# Facebook Marketplace Search

## 1. Vintage Road Bike - $200
- **Location:** San Francisco, CA
- **Seller:** John D.
- **Posted:** 2 days ago
- **URL:** https://facebook.com/marketplace/item/123456
```

## Testing

Run the test suite:
```bash
# Run all tests
bun test

# Run tests in watch mode
bun test --watch

# Run specific test file
bun test src/lib/browser.test.ts
```

Use `FACEBOOK_LIVE_TESTS=0 bun test --no-env-file` for offline testing.
Local HTML fixtures require the agent-browser test runtime (`bun run browser:install`).
Live tests require explicit `FACEBOOK_LIVE_TESTS=1` and a signed-in CLI profile.

## Architecture

```
src/
  commands/
    marketplace.ts    # Marketplace commands
  lib/
    agent-browser.ts  # agent-browser process adapter
    browser.ts        # browser session manager
    auth.ts           # Authentication & session handling
    marketplace.ts    # Marketplace scraping logic
    utils.ts          # Utility functions
  types/
    index.ts          # TypeScript type definitions
  config.ts           # Configuration management
  index.ts            # CLI entry point
```

## Development

```bash
# Type checking
bun run typecheck

# Development mode
bun run dev

# Build for production
bun run build
```

## Disclaimer

This tool uses browser automation to interact with Facebook. This may violate Facebook's Terms of Service. Use at your own risk and consider using Facebook's official APIs where available.

## License

MIT

Search accepts an exact visible category label via `--category`. Prices without
a known amount appear as null and any price bound excludes them. Search reads
up to 30 batches, stopping at the limit or after two batches without new IDs.
Default order follows Marketplace. `--sort newest` requests Marketplace creation
order and relies on the site honoring it. `--sort cheapest` requests ascending
prices and stably orders collected cards before truncating, unknown prices last.
Neither option guarantees ordering beyond the collected results.

For automation pass `--format json` explicitly. Search and listing failures exit
1 and write one JSON document to stderr, e.g.
`{"error":{"code":"AUTH","message":"…","recovery":"…"}}`.
Successful JSON stays on stdout. `--debug` adds sanitized source coordinates.

`facebook-cli doctor` runs live access checks in order, reporting JSON on stdout and exiting 1 on failure. Dependent checks are marked skipped.

`listing --id 123,456` shares a session and returns ordered `results` on stdout.
Each entry contains `id` and either `listing` or `error`. Partial failure exits 1.
A verification prompt blocks further requests. Single IDs retain their original output.

Save filters without opening Chrome using `search --save desks --query desk --limit 5`.
Use `search --list-saved`, `search --run desks --limit 10` or
`search --remove-saved desks`. Saving replaces that name. Explicit filter overrides
apply to one run. Local JSON files live under `~/.facebook-cli`. Run one writer at a time.

`search --new-only` shows all collected matches the first time and remembers
IDs after successful output. Filters including sort identify a search, excluding
limit and saved name. `--reset-seen` replaces that history with the current batch.
The limit applies before unseen filtering.

Add `--track-prices` to search or listing to record known displayed prices
in prices.json. JSON includes observedAt and, after a prior observation in the same
currency, priceChange with previous price, date, signed delta and dropped flag.

`search --run desks --watch 300` runs immediately with unseen tracking and waits
300 seconds after each completed poll. Each poll prints one result document.
Reset applies once. Ctrl-C interrupts the wait or stops at an operation boundary.
Any failure, including a verification prompt, ends the watch.
