# Replace Playwright with agent-browser

## Overview

Migrate Facebook CLI’s browser automation from Playwright’s in-process API to a pinned, project-local `agent-browser` CLI while preserving existing search, listing, authentication, headed-mode, output-format, and hardened cookie-storage behavior.

Regression coverage will be strengthened before the migration. Playwright will remain installed through candidate validation and will be removed only after Ramil explicitly confirms the cutover.

## Context

- Files involved:
  - `package.json`
  - `bun.lock`
  - `agent-browser.json`
  - `src/lib/agent-browser.ts`
  - `src/lib/browser.ts`
  - `src/lib/auth.ts`
  - `src/lib/marketplace.ts`
  - `src/commands/marketplace.ts`
  - `src/lib/agent-browser.test.ts`
  - `src/lib/auth.test.ts`
  - `src/lib/browser.test.ts`
  - `src/lib/browser.storage.test.ts`
  - `src/lib/marketplace.test.ts`
  - `src/e2e/marketplace.e2e.test.ts`
  - `src/index.test.ts`
  - `.env.example`
  - `README.md`
  - `PROJECT.md`
  - `AGENTS.md`
  - `skills/SKILL.md`
  - `dist/index.js`
- Current architecture:
  - `src/lib/browser.ts` owns Playwright startup, session cookies, and shutdown.
  - `src/lib/auth.ts` and `src/lib/marketplace.ts` depend directly on Playwright `Page` and `Locator` behavior.
  - Existing cookie persistence includes ownership checks, symlink rejection, ACL cleanup, atomic writes, and `0600` permissions; these protections must remain.
  - Several credentialed tests currently return early or swallow failures, so they do not reliably prove regressions.
- Integration design:
  - Add a narrow TypeScript adapter around the project-local `agent-browser` executable instead of exposing its command protocol throughout the codebase.
  - `runObservedBatch()` will use `batch --bail --json` only for non-sensitive observations and parse its JSON envelope.
  - `runSensitiveBatch()` will use non-JSON `batch --bail`, pass command arrays through stdin, and discard or sanitize raw output. Passwords, cookies, and other secrets must never appear in shell strings, process arguments, JSON batch output, logs, or thrown errors.
  - Each `BrowserManager` will receive a unique valid session identifier and close that session deterministically.
  - A packaged `agent-browser.json` will be resolved by an absolute module-relative path so behavior does not depend on the caller’s working directory.
  - Child-process environment construction will use an explicit allowlist for required runtime variables and remove inherited `FACEBOOK_*` and `AGENT_BROWSER_*` overrides, including profile, restore, plugin, provider, proxy, CDP, and executable settings.
- Cookie migration policy:
  - Continue using the existing canonical `cookies.json` array rather than an `agent-browser` profile or restore store.
  - Map supported cookie attributes explicitly; do not use `cookies set --curl`, because it discards attributes beyond name and value.
  - Playwright cookies containing `partitionKey` cannot be represented faithfully by the current `agent-browser` cookie model. Omit them from injection and emit only an aggregate warning count, never cookie names or values.
  - Preserve the original cookie file until `AuthManager` has positively completed authentication. Closing an unauthenticated or failed session must not overwrite it.
  - Once authenticated, export cookies from `agent-browser` and persist them through the existing hardened atomic-write path.
- Browser behavior:
  - Preserve `--headed`, configured user agent, viewport, timeouts, and human-delay behavior.
  - Emulate `slowMo` in TypeScript because the browser backend no longer supplies Playwright’s launch option.
- External dependencies:
  - Pin `agent-browser` to the reviewed exact version `0.36.0`, rather than a floating range.
  - Bun blocks dependency lifecycle scripts unless explicitly trusted, so `agent-browser` must be listed in `trustedDependencies`.
  - Add reproducible install and diagnostic scripts using `agent-browser install` and `agent-browser doctor`.
  - Sources: [agent-browser README](https://github.com/vercel-labs/agent-browser#readme), [command reference](https://github.com/vercel-labs/agent-browser/blob/main/docs/commands.md), [package manifest](https://github.com/vercel-labs/agent-browser/blob/main/package.json), and [Bun lifecycle-script documentation](https://bun.com/docs/pm/lifecycle).
- Workspace constraint:
  - `bun.lock` already contains unrelated user changes. Preserve those hunks and inspect only migration-specific dependency changes.

## Development Approach

- **Testing approach**: TDD. Establish reliable regression coverage before replacing each Playwright-backed component.
- Complete each task fully before moving to the next.
- Prefix repository shell commands with `rtk` as required by the project.
- Keep all sensitive browser commands off shell strings and process arguments.
- Preserve current CLI flags, JSON and Markdown schemas, exit behavior, and secure session-file semantics.
- Do not add a Playwright fallback or alternate browser provider.
- **CRITICAL: every task that changes code must include new or updated tests.**
- **CRITICAL: all tests must pass before starting the next task.**

## Implementation Steps

### Task 1: Establish truthful Playwright regression coverage

**Files:**

- Create: `src/lib/auth.test.ts`
- Modify: `src/lib/browser.test.ts`
- Modify: `src/lib/browser.storage.test.ts`
- Modify: `src/lib/marketplace.test.ts`
- Modify: `src/e2e/marketplace.e2e.test.ts`
- Modify: `src/index.test.ts`

- [x] Add deterministic page and locator doubles covering login detection, successful login, checkpoint handling, failed authentication, navigation, search parsing, listing details, radius handling, and empty-result behavior.
- [x] Freeze or inject time and randomness where required so regression expectations are stable.
- [x] Add coverage for headed-mode propagation, browser initialization, cookie loading, authenticated cookie replacement, and deterministic close behavior.
- [x] Retain and extend the existing ownership, symlink, ACL, atomic-write, and file-mode cookie-storage tests.
- [x] Replace credential-related early returns with explicit test skips whose reasons are visible in test output.
- [x] Remove caught-and-ignored failures so any test that runs either passes or fails truthfully.
- [x] Lock down CLI help, validation, JSON output, Markdown output, and error-exit behavior.
- [x] Run the full test suite with an isolated `FACEBOOK_SESSION_DIR`; all tests must pass before Task 2.
- [x] Run type checking and the production build; both must pass before Task 2.

### Task 2: Add and validate the agent-browser adapter alongside Playwright

**Files:**

- Modify: `package.json`
- Modify: `bun.lock`
- Create: `agent-browser.json`
- Create: `src/lib/agent-browser.ts`
- Create: `src/lib/agent-browser.test.ts`

- [x] Add exact dependency `agent-browser@0.36.0`, trust only its required lifecycle script, include `agent-browser.json` in the published package files, and preserve unrelated existing lockfile changes.
- [x] Add `browser:install` and `browser:doctor` scripts and verify the pinned local executable can install and diagnose its browser.
- [x] Create a controlled configuration that disables persistent profiles, restore state, extensions, providers, proxies, remote CDP, and executable overrides.
- [x] Resolve the executable and configuration relative to the installed module, and test invocation from an unrelated working directory.
- [x] Implement and test an allowlisted child-process environment that removes inherited Facebook credentials and agent-browser configuration overrides.
- [x] Implement the typed process runner, unique session lifecycle, timeout handling, `runObservedBatch()`, `runSensitiveBatch()`, and the smallest navigation, observation, interaction, evaluation, cookie, and close helpers needed by the current code.
- [x] Pass all command batches through stdin without shell interpolation; reserve JSON mode for commands whose inputs contain no sensitive values.
- [x] Implement explicit supported-cookie mapping and the partitioned-cookie omission policy without using curl-cookie import.
- [x] Add an early real-process sentinel regression test for both successful and failing sensitive batches; assert the sentinel is absent from captured stdout, stderr, logs, and errors. If the installed version echoes sensitive input, stop the migration at this task.
- [x] Add unit tests for malformed JSON, non-zero exits, timeouts, output sanitization, executable resolution, session validation, environment sanitization, cookie conversion, and close behavior.
- [x] Add a local non-Facebook data-page smoke test proving the adapter can navigate, interact, evaluate, and read state through the actual executable.
- [x] Run the focused adapter tests and full project suite; all tests must pass before Task 3.
- [x] Run type checking and the production build; both must pass before Task 3.

### Task 3: Migrate browser lifecycle and authentication

**Files:**

- Modify: `src/lib/browser.ts`
- Modify: `src/lib/auth.ts`
- Modify: `src/lib/browser.test.ts`
- Modify: `src/lib/browser.storage.test.ts`
- Modify: `src/lib/auth.test.ts`

- [x] Replace Playwright browser, context, page, and locator fields with the narrow agent-browser adapter contract.
- [x] Start each browser at a blank page with explicit headed mode, viewport, user agent, timeout, and unique session configuration.
- [x] Preserve configured slow-motion and human-like delays in TypeScript.
- [x] Load canonical cookies using the supported attribute map, omit partitioned cookies with a count-only warning, and leave the source file untouched during initialization.
- [x] Set an authenticated-session marker only after `AuthManager` positively confirms successful authentication.
- [x] On close, export and atomically replace canonical cookies only for authenticated sessions; preserve the prior file after initialization, login, or navigation failure.
- [x] Reimplement authentication using bounded URL and element-state polling through the adapter, including checkpoint and failure paths.
- [x] Update tests for initialization, headed mode, cookie migration, partitioned-cookie handling, authentication marking, failed-auth preservation, successful replacement, permissions, and cleanup after every exit path.
- [x] Run focused browser, storage, and authentication tests plus the full suite; all tests must pass before Task 4.
- [x] Run type checking and the production build; both must pass before Task 4.

### Task 4: Migrate Marketplace scraping and validate the candidate

**Files:**

- Modify: `src/lib/marketplace.ts`
- Modify: `src/lib/marketplace.test.ts`
- Modify: `src/e2e/marketplace.e2e.test.ts`
- Modify: `src/commands/marketplace.ts`
- Modify: `src/index.test.ts`
- Modify: `dist/index.js`

- [x] Replace Playwright locator chains and page evaluation with narrow adapter methods and bounded page-side evaluations that return plain JSON.
- [x] Validate page-evaluation results before converting them to existing Marketplace result types.
- [x] Preserve query encoding, location and radius behavior, price filters, result limits, field normalization, and JSON and Markdown output schemas.
- [x] Add local HTML or data-page fixtures covering search cards, missing fields, listing details, malformed values, scrolling, filtering, and empty results through the real adapter.
- [x] Ensure every command closes its browser session on success, validation failure, authentication failure, scraping failure, and output-format failure.
- [x] Update unit, integration, and CLI tests to preserve the Task 1 expectations under the new backend.
- [x] Scan active source files to confirm no Playwright import, type, locator, or page API remains.
- [x] Run the full suite with credentialed tests explicitly skipped only when credentials are absent; no executed test may swallow a failure.
- [x] Generate coverage and require at least 80% project coverage.
- [x] Run type checking, linting when configured, and the production build; all checks must pass.

After Task 4, stop at a confirmation gate. Present Ramil with the dependency diff, test results, coverage, type-check, lint, build, pinned agent-browser version, doctor result, local smoke-test result, and the exact status of skipped credentialed tests. Do not remove Playwright or begin Task 5 until Ramil explicitly confirms the cutover.

### Task 5: Remove Playwright after confirmation and update documentation

**Files:**

- Modify: `package.json`
- Modify: `bun.lock`
- Modify: `src/lib/agent-browser.test.ts`
- Modify: `src/index.test.ts`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `PROJECT.md`
- Modify: `AGENTS.md`
- Modify: `skills/SKILL.md`
- Modify: `dist/index.js`

- [x] After explicit confirmation, remove Playwright with `rtk bun remove playwright` and inspect the resulting manifest and lockfile changes without disturbing pre-existing user hunks.
- [x] Delete any temporary Playwright-only test utilities or migration scaffolding.
- [x] Add dependency assertions proving the shipped package uses agent-browser and does not declare, import, bundle, or resolve Playwright.
- [x] Update installation, browser-download, troubleshooting, authentication, headed-mode, and test instructions for agent-browser.
- [x] Document the trusted lifecycle-script rationale, isolated session-directory test convention, explicit credentialed-test skips, and cookie-partition limitation.
- [x] Remove obsolete Playwright and stealth-plugin claims from active documentation.
- [x] Rebuild the distributable and rerun CLI output regression tests.
- [x] Scan the active project, excluding Git metadata, Ralphex state, and historical plans, and require zero Playwright references.
- [x] Run the full test suite, type checking, linting when configured, and the production build; all checks must pass before Task 6.

### Task 6: Verify acceptance criteria

- [x] Run a frozen dependency install followed by the browser install and doctor commands. (Passed: frozen install unchanged; agent-browser install confirmed Chrome 152.0.7977.82; doctor reported 9 pass, 0 warn, 0 fail.)
- [x] Run the real agent-browser data-page and local-fixture tests to prove execution no longer depends on Playwright. (Passed: adapter and Marketplace fixture tests reported 19 pass, 3 credentialed/live skips, 0 fail.)
- [x] Run the full test suite and report zero failures plus the names and reasons of any explicitly skipped credentialed tests. (Passed: 60 pass, 15 skip, 0 fail; all skips state that FACEBOOK_EMAIL and FACEBOOK_PASSWORD are absent.)
- [x] Generate coverage and verify project coverage is at least 80%. (Passed: 93.14% lines and 89.46% functions across project source.)
- [x] Run type checking, linting when configured, and the production build. (Passed: bun run typecheck, bun run lint, and bun run build.)
- [x] Confirm the active dependency tree, source, tests, documentation, and bundle contain no Playwright dependency or API references. (Passed: bun pm ls contains agent-browser 0.36.0 and the active-project scan returned no Playwright references.)
- [x] Verify `search`, `listing`, global help, command help, JSON output, Markdown output, validation failures, and exit codes remain compatible. (Passed: global and command help, validation exit behavior, and JSON/Markdown schema tests; live credentialed output checks remain explicitly skipped because credentials are absent.)
- [x] Review the final diff to ensure only migration-related files changed and pre-existing user edits remain intact. (Passed: worktree was clean before this acceptance record; the final diff contains only this migration-plan update.)

## Post-Completion

When Ramil supplies test credentials and requests live verification, run isolated JSON and Markdown Marketplace searches plus a JSON listing-detail lookup. Validate the existing schemas, browser cleanup, cookie persistence, and absence of secrets in output. Missing credentials, network restrictions, Facebook challenges, or upstream page changes must be reported as unrun or failed external verification, never counted as a passing automated check.
