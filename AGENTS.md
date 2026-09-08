# Facebook CLI - Agent Context

## Project Overview
A headless CLI tool built with Bun for exploring Facebook Marketplace using the pinned agent-browser CLI.

## Technology Stack
- **Runtime**: Bun (latest)
- **CLI Framework**: @bunli/core
- **Browser Automation**: Project-local agent-browser executable
- **Authentication**: Auto-login with credentials from .env
- **Testing**: Bun's built-in test runner with actual browser tests
- **Output Formats**: JSON and Markdown (for LLM consumption)

## Architecture

### Commands
```
facebook-cli search --query <query> [options]
  --location, -l    Location string (e.g., "San Francisco, CA")
  --radius, -r      Search radius in miles (default: 20)
  --min-price       Minimum price
  --max-price       Maximum price
  --category        Category filter
  --limit           Maximum results (default: 20)
  --format          Output format: json | markdown (default: json)

facebook-cli listing --id <id>
  --format          Output format: json | markdown
```

### Auto-Login Flow
1. Check for valid session cookies in ~/.config/facebook-cli/sessions/
2. If expired/missing, login automatically using FACEBOOK_EMAIL and FACEBOOK_PASSWORD from .env
3. Save new session cookies for reuse
4. Continue with command execution

### Browser pacing and session safety
- Unique agent-browser sessions with explicit headed mode and secure cookie handling
- Random delays (1-5 seconds) between actions
- Human-like scrolling behavior
- Session persistence to reduce login frequency

## Environment Variables
```bash
FACEBOOK_EMAIL=          # Facebook login email
FACEBOOK_PASSWORD=       # Facebook login password
FACEBOOK_SESSION_DIR=    # Session storage path (default: ~/.config/facebook-cli/sessions)
FACEBOOK_HEADLESS=       # true | false (default: true)
FACEBOOK_SLOW_MO=        # Slow motion delay in ms for debugging (default: 0)
```

## Command Options
All commands support a `--headed` flag to show the browser window:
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
- Keep live Facebook E2E tests credential-gated with explicit skip reasons
- Include integration tests for critical paths
- Test authentication flow with test credentials
- All commands must have corresponding tests

## Output Formats

### JSON (Default)
Structured data suitable for programmatic use and LLM processing.

### Markdown
Human-readable format optimized for LLM consumption with clear headers and structured content.

## File Structure
```
src/
  commands/
    marketplace.ts      # Marketplace commands
  lib/
    agent-browser.ts    # agent-browser process adapter
    browser.ts          # browser session and cookie manager
    auth.ts             # Authentication & session handling
    marketplace.ts      # Marketplace scraping logic
    utils.ts            # Utility functions
  types/
    index.ts            # TypeScript type definitions
  config.ts             # Configuration management
  index.ts              # CLI entry point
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
- Credentials stored in .env (not committed)
- Sessions stored in user's home directory
- No credential logging or exposure
