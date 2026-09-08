---
name: skills
description: Use when operating, troubleshooting, or integrating this repository's Facebook Marketplace CLI, including search and listing commands, Bun/agent-browser setup, Facebook authentication, JSON or Markdown output, and secure session-cookie persistence. Do not use for Messenger workflows; those commands and internals were removed.
compatibility: Requires Bun, the pinned agent-browser browser runtime, network access, and Facebook credentials. Browser automation and secure persistent sessions are supported on POSIX systems; secure cookie persistence is disabled on Windows.
license: MIT
---

# Facebook Marketplace CLI

Operate the repository's browser-automation CLI for Marketplace searches and listing details. Treat the current source and command help as authoritative because Facebook UI selectors and published-package behavior can drift.

## Prepare the checkout

From the repository root, install dependencies and the agent-browser browser runtime:

```bash
bun install
bun run browser:install
bun run browser:doctor
```

Set credentials in an uncommitted `.env` file:

```dotenv
FACEBOOK_EMAIL=your-email@example.com
FACEBOOK_PASSWORD=your-password
FACEBOOK_SLOW_MO=0
```

Leave `FACEBOOK_SESSION_DIR` unset to use `~/.config/facebook-cli/sessions`. If overriding it, use an absolute writable path; do not rely on shell expansion of `~` inside `.env`.

Both credentials remain required even when reusable cookies exist. Never print or commit credentials or `cookies.json`.

## Choose an invocation

Run source commands from this checkout:

```bash
bun run src/index.ts <command> [options]
```

Use `facebook-cli <command> [options]` only when the package is already built or installed. Check the live surface when uncertain:

```bash
bun run src/index.ts --help
```

Only `search` and `listing` are supported. Messenger `list`, `read`, and `send` commands and their implementation have been removed.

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
- `--headed`: show Chromium for login challenges or selector debugging.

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
- `--headed`: show Chromium.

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

The CLI attempts this flow:

1. Validate `FACEBOOK_EMAIL` and `FACEBOOK_PASSWORD`.
2. Launch an agent-browser session and load saved cookies.
3. Check whether the session is authenticated.
4. Log in with credentials when necessary.
5. Save refreshed cookies for later commands.

If Facebook presents 2FA, a checkpoint, CAPTCHA, consent UI, or a changed login form, rerun with `--headed` and complete only authorized account steps. Do not bypass account-security controls.

`--headed` is the reliable headless-mode override. `FACEBOOK_HEADLESS` is currently parsed by configuration but does not control the launched browser. `FACEBOOK_SLOW_MO` adds a TypeScript-side action delay; the adapter itself has no browser-launch slow-motion setting.

The browser uses random one-to-five-second waits and human-like scrolling, but its viewport and user agent are fixed. These measures do not guarantee avoidance of detection or bypass Facebook security controls.

## Session-cookie security

On POSIX systems, session persistence:

- creates or hardens the resolved session directory to owner-only mode `0700`;
- removes extended ACLs on macOS;
- reads only a current-user-owned regular cookie file without following a cookie-file symlink;
- hardens legacy cookie files to mode `0600` before loading;
- saves through an owner-only temporary file and atomically replaces `cookies.json` at mode `0600`;
- refuses cookie-file paths that are symlinks, special files, or owned by another user.

Failures to load or save cookies are logged and do not necessarily abort the browser command. Investigate the log rather than assuming persistence succeeded. Secure cookie persistence is disabled on Windows because the implementation cannot enforce the required filesystem guarantees there.

Treat `cookies.json` as an account credential. Never include it in prompts, logs, source control, or shared artifacts. Use an isolated absolute `FACEBOOK_SESSION_DIR` for tests and remove it through an approved, precisely targeted cleanup process when it is no longer needed.

## Troubleshoot

- Missing browser runtime: run `bun run browser:install`, then `bun run browser:doctor`.
- Missing credentials: set both required variables in `.env` or the process environment.
- Login failure or security challenge: retry with `--headed`.
- Timeout or empty output: inspect the headed browser and current Facebook UI before changing selectors.
- Session-storage error: verify that the absolute directory is writable, current-user-owned, and securable to `0700`.
- Invalid machine output: set `LOG_LEVEL=error` and validate the JSON shape.

## Validate repository changes

Use an isolated session directory so tests do not write to the real account session:

```bash
FACEBOOK_SESSION_DIR=/private/tmp/facebook-cli-test-session bun test
bun run typecheck
bun run build
```

The full suite contains live Marketplace E2E tests. Report credential-guarded, network-blocked, or otherwise unexecuted E2E coverage separately from passing local tests. Credentialed tests must show an explicit skip reason when credentials are absent. Never expose credentials or session contents in test output.

## Boundaries

This is unofficial browser automation, not a Facebook API client. Use it only on accounts and data you are authorized to access, respect Facebook's terms and applicable law, and expect locale/UI changes to break selectors. It does not support Messenger, posting listings, confirmed alerts, or reliable server-side price/category filtering.
