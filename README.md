# Facebook CLI

A headless CLI tool for exploring Facebook Marketplace using the pinned `agent-browser` CLI.

## Features

- **Marketplace Search**: Search for listings by keyword, location, price range, and category
- **Listing Details**: Get detailed information about specific listings
- **Automatic Authentication**: Uses credentials from `.env` file, maintains sessions
- **Headless Operation**: Runs entirely in background, no browser window shown
- **LLM-Ready Output**: Supports JSON and Markdown output formats

## Installation

```bash
# Clone the repository
git clone <repository-url>
cd facebook-cli

# Install dependencies
bun install

# Install the agent-browser-managed browser
bun run browser:install
bun run browser:doctor

# Copy environment file
cp .env.example .env

# Edit .env with your Facebook credentials
# FACEBOOK_EMAIL=your-email@example.com
# FACEBOOK_PASSWORD=your-password
```

## Usage

### Global Options

All commands support the following option:
- `--headed` - Show the browser window (defaults to headless)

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

Create a `.env` file in the project root:

```bash
FACEBOOK_EMAIL=your-email@example.com
FACEBOOK_PASSWORD=your-password
# Optional: set an absolute path for isolated tests. If omitted, the secure
# default is ~/.config/facebook-cli/sessions.
# FACEBOOK_SESSION_DIR=/private/tmp/facebook-cli-test-session
FACEBOOK_HEADLESS=true
FACEBOOK_SLOW_MO=0
```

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

**Note:** The full suite includes live Facebook E2E tests and requires `FACEBOOK_EMAIL`, `FACEBOOK_PASSWORD`, network access, an installed agent-browser browser, and a writable `FACEBOOK_SESSION_DIR`. Credentialed tests are explicitly skipped, with their reasons shown in test output, when credentials are absent. Use an isolated absolute session directory for local test runs:

```bash
FACEBOOK_SESSION_DIR=/private/tmp/facebook-cli-test-session bun test
```

## Browser behavior

The CLI uses the project-local `agent-browser` executable at the exact version pinned in `package.json`. It starts a unique, non-persistent browser session for each command, uses a fixed desktop viewport and user agent, and preserves the configured human-like delays and scrolling. These measures do not guarantee avoidance of detection or bypass Facebook security controls.

## Session and cookie security

The canonical `cookies.json` remains the source of session state. The adapter maps supported cookie attributes explicitly and preserves the existing owner-only directory/file checks, ACL cleanup, atomic replacement, and `0600` file mode. Partitioned cookies are not representable by the current agent-browser cookie model; they are omitted from injection and reported only as an aggregate count. The source cookie file is replaced only after authentication succeeds.

Never put credentials or cookies in shell arguments, logs, prompts, or shared artifacts. `agent-browser` is trusted in Bun because its required lifecycle script installs its browser runtime; no other dependency lifecycle scripts are trusted.

## Browser diagnostics

```bash
bun run browser:install
bun run browser:doctor
```

If the doctor check reports a missing browser, rerun `bun run browser:install`. For login challenges, rerun a command with `--headed` and complete only authorized account steps. Do not bypass 2FA, CAPTCHA, checkpoint, or consent controls.

The CLI includes several measures to reduce unnecessary automation bursts:
- Random delays (1-5 seconds) between actions
- Human-like scrolling behavior
- Session persistence to reduce login frequency

## Architecture

```
src/
  commands/
    marketplace.ts    # Marketplace commands
  lib/
    agent-browser.ts  # agent-browser process adapter
    browser.ts        # browser session and cookie manager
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

## Security Notes

- Credentials are stored in `.env` (do not commit this file)
- On POSIX systems, session cookies are stored in `~/.config/facebook-cli/sessions/` with owner-only directory and file permissions. Cookie persistence is disabled on Windows because its filesystem permission model cannot provide these guarantees through the Node/Bun APIs used here.
- No credential logging or exposure in output

## Disclaimer

This tool uses browser automation to interact with Facebook. This may violate Facebook's Terms of Service. Use at your own risk and consider using Facebook's official APIs where available.

## License

MIT
