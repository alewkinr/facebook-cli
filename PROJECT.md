# Facebook CLI - Project Specification

## Overview
A command-line interface for automating Facebook Marketplace browsing using browser automation.

## Goals
- Provide programmatic access to Facebook Marketplace
- Output data in formats suitable for LLM consumption (JSON/Markdown)

## Non-Goals
- Official Facebook API integration
- Support for multiple Facebook accounts simultaneously

## Features

### Phase 1: Core Infrastructure
- [ ] Bunli CLI framework setup
- [x] agent-browser browser automation
- [ ] Configuration management (.env support)
- [ ] Logging system

### Phase 2: Authentication

Run `facebook-cli login` for unlimited manual sign-in in dedicated Chrome.
Quit it when finished. Chrome retains state in `~/.facebook-cli/chrome-profile`.
Search and listing close Chrome they start and release only their tab when borrowing Chrome.
Repeat login for verification or expiry.

Run `FACEBOOK_LIVE_TESTS=0 bun test --no-env-file` offline. Live tests require
explicit `FACEBOOK_LIVE_TESTS=1` and a signed-in dedicated profile.


### Phase 3: Marketplace
- [ ] Search listings by keyword
- [ ] Filter by location, price, category
- [ ] Extract listing details (title, price, description, images, seller)
- [ ] Pagination support
- [ ] Get single listing details

## Technical Requirements

### Dependencies
```json
{
  "dependencies": {
    "@bunli/core": "latest",
    "agent-browser": "0.36.0",
    "zod": "latest",
    "dotenv": "latest"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "typescript": "^5"
  }
}
```

### Browser Configuration
- **Engine**: Chromium (managed by agent-browser)
- **Mode**: Headless (default), can be overridden with `--headed` flag
- **Viewport**: 1920x1080
- **User Agent**: Fixed desktop user agent configured by the CLI
- **Session**: Unique non-persistent agent-browser session per command

## Command Line Options

### Global Options
All commands support:
- `--headed` - Show browser window (headless mode off)

### Browser pacing strategy
1. Random delays (1000-5000ms) between actions
2. Human-like mouse movements
3. Natural scrolling patterns
5. Request rate limiting (max 1 req/3 seconds)

## Data Models

### Listing
```typescript
interface Listing {
  id: string;
  title: string;
  price: number;
  currency: string;
  location: string;
  description?: string;
  images: string[];
  seller: {
    id: string;
    name: string;
    rating?: number;
  };
  url: string;
  postedAt: Date;
  category?: string;
  condition?: string;
}
```

## Command Specifications

### search
```bash
facebook-cli search --query "query" \
  --location "City, State" \
  --radius 20 \
  --min-price 0 \
  --max-price 1000 \
  --category vehicles \
  --limit 20 \
  --format json
```

### listing
```bash
facebook-cli listing --id <listing-id> --format markdown
```

## Testing Strategy

### Unit Tests
- Utility functions
- Data transformation
- Configuration parsing
- Deterministic adapter/page doubles for authentication, scraping, commands, and error paths

### Integration Tests
- Authentication flow
- Marketplace search
- Session management
- Real pinned agent-browser execution against local data/HTML fixtures

### E2E Tests
- Full command execution
- Browser automation
- Output validation

### Test Requirements
- Use deterministic doubles for unit coverage and the actual local agent-browser executable for process-boundary integration coverage
- Validate output formats
- Test error scenarios
- Include timeout handling

## Error Handling
- Graceful degradation on network issues
- Clear error messages for authentication failures
- Retry logic with exponential backoff

## Future Enhancements
- Support for posting listings
- Image upload functionality
- Price monitoring/alerts
- Export to CSV/Excel
- Webhook notifications
