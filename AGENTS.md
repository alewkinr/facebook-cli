# Facebook CLI - Agent Context

## Project Overview
A headless CLI tool built with Bun for exploring Facebook Marketplace using the pinned agent-browser CLI.

## Technology Stack
- **Runtime**: Bun (latest)
- **CLI Framework**: @bunli/core
- **Browser Automation**: Project-local agent-browser executable
- **Testing**: Bun's built-in test runner with actual browser tests
- **Output Formats**: JSON and Markdown (for LLM consumption)

## Architecture

### Commands
```
facebook-cli login                      Manual sign-in in dedicated Chrome, then a headless session check
facebook-cli doctor                     Staged Chrome/profile/connection/sign-in/Marketplace checks (JSON)

facebook-cli search --query <query> [options]
  --location, -l    Location string (e.g., "San Francisco, CA")
  --radius, -r      Search radius in miles with location
  --min-price       Minimum price
  --max-price       Maximum price
  --category        Exact visible Marketplace category label
  --exclude         Comma-separated title words to skip
  --sort            newest | cheapest
  --limit           Maximum results (default: 20)
  --format          Output format: json | markdown (default: json)
  --track-prices    Record prices and report changes
  --run <name>      Run a saved search; other filters override it
  --new-only, --reset-seen, --watch <seconds>, --max-failures <n>

facebook-cli saved list|show <name>|add <name> [filters]|remove <name>

facebook-cli listing --id <id|item URL>[,<id>...]
  --format          Output format: json | markdown
  --track-prices    Record prices and report changes
```

All of search, listing and login accept `--debug`; search and listing accept `--headed`.


Run `facebook-cli login` for unlimited manual sign-in in dedicated Chrome.
Quit it when finished. Chrome retains state in `~/.facebook-cli/chrome-profile`.
Search and listing close Chrome they start and release only their tab when borrowing Chrome.
Login then checks the session headlessly. Repeat login for verification or expiry.

Run `FACEBOOK_LIVE_TESTS=0 bun test --no-env-file` offline. Live tests require
explicit `FACEBOOK_LIVE_TESTS=1` and a signed-in dedicated profile.

## Command Options
Search and listing support a `--headed` flag to show the browser window:
```bash
facebook-cli search --query "laptop" --headed
facebook-cli listing --id 123 --headed
```

## Code Conventions
- Use TypeScript with strict mode
- All browser automation code in src/lib/
- All CLI commands in src/commands/
- Use Zod for validation
- Prefer async/await over promises
- Use early returns to reduce nesting
- Test files co-located with source files (*.test.ts)

## Testing Requirements
- Use Bun's built-in test runner
- Use deterministic adapter/page doubles for authentication, scraping, command, and error-path unit tests
- Use the real pinned agent-browser executable with local data/HTML fixtures for process-boundary integration tests
- Include integration tests for critical paths
- All commands must have corresponding tests

## Output Formats

### JSON (Default)
Structured data suitable for programmatic use and LLM processing.

### Markdown
Human-readable format optimized for LLM consumption with clear headers and structured content.

## File Structure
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
    browser.ts            # Browser session manager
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
    index.ts              # TypeScript type definitions
  e2e/                    # Live Marketplace tests (FACEBOOK_LIVE_TESTS=1)
```

## Linting & Type Checking
- Use `bun run lint` if available
- Use `bun run typecheck` if available
- Otherwise use `tsc --noEmit` for type checking

## Build Commands
- `bun install` - Install dependencies
- `bun run dev` - Development mode
- `bun run build` - Build for production
- `bun test` - Run all tests
- `bun test --watch` - Run tests in watch mode

## Security Notes
Keep profile data private. Use disposable fixtures in tests.
