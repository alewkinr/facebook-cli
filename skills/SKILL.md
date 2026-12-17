---
name: skills
description: Use when operating, troubleshooting, or integrating this repository's Facebook Marketplace CLI, including search and listing commands, Bun/agent-browser setup, Facebook authentication, JSON or Markdown output, and dedicated Chrome profiles. Do not use for Messenger workflows; those commands and internals were removed.
compatibility: Requires Bun, installed Google Chrome on macOS or Linux, and a manual Facebook session for live commands.
---

# Facebook Marketplace CLI

Operate the repository's browser-automation CLI for Marketplace searches and listing details. Treat the current source and command help as authoritative because Facebook UI selectors and published-package behavior can drift.

## Prepare the checkout

Run `bun install` from the repository root. Use regular Google Chrome.
Have the user run `facebook-cli login` to complete Facebook and Google verification
manually, then quit the dedicated Chrome instance. Login has no deadline. It then
checks the session headlessly and exits 1 if sign-in did not stick.

## Choose an invocation

Run source commands from this checkout:

```bash
bun run src/index.ts <command> [options]
```

Use `facebook-cli <command> [options]` only when the package is already built or installed. Check the live surface when uncertain:

```bash
bun run src/index.ts --help
```

Only `login`, `search` and `listing` are supported. Messenger `list`, `read`, and `send` commands and their implementation have been removed.

## Search Marketplace

```bash
LOG_LEVEL=error bun run src/index.ts search \
  --query "laptop" \
  --location "San Francisco, CA" \
  --radius 25 \
  --limit 10 \
  --format json
```

Options:

- `--query`, `-q`: required non-empty search text.
- `--location`, `-l`: best-effort Marketplace location selection.
- `--radius`, `-r`: best-effort radius in miles; the UI adapter maps it to available kilometer choices.
- `--min-price`, `--max-price`: client-side filters applied to successfully parsed listing prices.
- `--category`: accepted by the CLI but currently not applied by the scraper. Do not rely on it for filtering.
- `--limit`: maximum results returned after normalization, price filtering, and deduplication; defaults to `20`.
- `--format`: `json` or `markdown`; defaults to `json`.
- `--headed`: show Chrome for selector debugging.

Search JSON has this top-level shape:

```json
{
  "listings": [
    {
      "id": "123456",
      "title": "Vintage Road Bike",
      "price": 200,
      "currency": "EUR",
      "location": "Paris, IDF",
      "images": [],
      "seller": { "id": "", "name": "Unknown" },
      "url": "https://facebook.com/marketplace/item/123456",
      "postedAt": "2026-08-03T12:00:00.000Z"
    }
  ]
}
```

The current selectors parse French Marketplace text and euro prices. A search result may have `title: null`, price `0`, unknown seller/location fields, or no images when Facebook omits data. Fetch the listing detail before treating those fields as final.

## Get listing details

Use an ID returned by search:

```bash
LOG_LEVEL=error bun run src/index.ts listing \
  --id 883624684520276 \
  --format json
```

Options:

- `--id`: required listing ID.
- `--format`: `json` or `markdown`; defaults to `json`.
- `--headed`: show Chrome.

Unlike search, JSON listing output is the listing object itself rather than `{ "listings": [...] }`. Detail extraction is heuristic and may return `Unknown Item`, `Unknown Seller`, `Unknown Location`, price `0`, or a truncated/omitted description.

Prefer JSON for downstream processing. The Markdown formatter is human-readable but currently prefixes prices with `$` even when the emitted currency is `EUR`.

## Use output safely

The logger writes informational messages during normal execution. Set `LOG_LEVEL=error` when a consumer expects clean JSON, then validate before acting:

```bash
LOG_LEVEL=error bun run src/index.ts search \
  --query "desk" \
  --limit 5 \
  --format json | jq -e '.listings | type == "array"'
```

Do not interpret an empty result as proof that no matching listings exist. It can also indicate a timeout, selector drift, a location-dialog failure, a login challenge, or Facebook throttling.

## Authentication and browser behavior

Search and listing use agent-browser with the same installed Chrome and private
`~/.facebook-cli/chrome-profile`. Keep this directory private. Never inspect or
export credentials or cookies. Search and listing attach to the verified dedicated
Chrome process on local port 9222 when available, using a fresh command tab.
Otherwise they start regular Chrome directly if the profile is free.
Run one command at a time. For a lock error, quit the
dedicated instance and wait for other commands. For expired sessions, repeat
manual login. Leave security checks and lock files intact.

## Validate repository changes

```bash
FACEBOOK_LIVE_TESTS=0 bun test --no-env-file
bun run typecheck
bun run build
```

Live tests require explicit opt-in and a signed-in CLI profile.

## Boundaries

This is unofficial browser automation, not a Facebook API client. Use it only on accounts and data you are authorized to access, respect Facebook's terms and applicable law, and expect locale/UI changes to break selectors. It does not support Messenger, posting listings, confirmed alerts, or reliable server-side price/category filtering.
