# Remove Messenger Integration

## Overview

Remove Messenger completely so `facebook-cli` exposes and maintains only Facebook Marketplace search and listing functionality. Delete the `list`, `read`, and `send` command surface, Messenger browser automation, Messenger-only configuration, types, formatters, tests, metadata, and documentation. Do not retain deprecation aliases, compatibility stubs, or dormant Messenger code.

## Context

- Files involved: `src/index.ts`, `src/index.test.ts`, `src/e2e/marketplace.e2e.test.ts`, `src/commands/messages.ts`, `src/config.ts`, `src/lib/messenger.ts`, `src/lib/messenger.test.ts`, `src/types/index.ts`, `src/lib/utils.ts`, `src/lib/utils.test.ts`, `.env.example`, `package.json`, `README.md`, `SKILL.md`, `PROJECT.md`, and `AGENTS.md`.
- Related patterns: retain command registration from `src/commands/marketplace.ts`, exact CLI help assertions in `src/index.test.ts`, Marketplace formatter tests in `src/lib/utils.test.ts`, and feature-oriented E2E `describe` blocks.
- Dependencies: no new dependencies or dependency removals; `@bunli/core`, Zod, and Playwright remain required by Marketplace functionality.
- Behavioral boundary: `list`, `read`, and `send` become unrecognized commands. This is an intentional breaking change without a fallback.
- Test prerequisites: live E2E and full-suite gates require network access and `FACEBOOK_EMAIL` and `FACEBOOK_PASSWORD` injected at runtime. Credentials must never be copied into tracked files.

## Development Approach

- **Testing approach**: Regular (code first, then tests).
- Complete each task fully before moving to the next.
- Keep Marketplace behavior and output formats unchanged.
- Every code-modifying task includes updated tests.
- The full test suite and typecheck must pass before beginning the next task.

## Implementation Steps

### Task 1: Remove the public Messenger command surface

**Files:**

- Modify: `src/index.ts`
- Modify: `src/index.test.ts`
- Modify: `src/e2e/marketplace.e2e.test.ts`
- Delete: `src/commands/messages.ts`

- [x] Remove the `listCommand`, `readCommand`, and `sendCommand` import and registrations from `src/index.ts`.
- [x] Change the CLI description in `src/index.ts` to describe Facebook Marketplace only.
- [x] Delete `src/commands/messages.ts`.
- [x] Update `src/index.test.ts` to match exact `search` and `listing` help rows and verify exact `list`, `read`, and `send` command rows are absent without treating `listing` as `list`.
- [x] Add integration assertions that invoke `list`, `read`, and `send` separately and require each invocation to exit nonzero with `Unknown command: <name>`.
- [x] Delete the complete `E2E: Messenger Operations` block from `src/e2e/marketplace.e2e.test.ts`.
- [x] Replace the mixed search/list completion test with a Marketplace-only search completion test, removing all Messenger command invocations and labels.
- [x] Preserve existing Marketplace search, listing-detail, validation, and output-format E2E cases.
- [x] Run `rtk bun test src/index.test.ts`; it passes.
- [ ] With runtime-injected credentials and network access, run `rtk bun test`; pending because credentials/network were unavailable and the sandbox blocked creation of the default session directory; the unauthenticated run was executed but had environment-only failures.
- [x] Run `rtk bun run typecheck`; it passes before Task 2.

### Task 2: Delete Messenger internals and shared artifacts

**Files:**

- Modify: `src/config.ts`
- Modify: `src/types/index.ts`
- Modify: `src/lib/utils.ts`
- Modify: `src/lib/utils.test.ts`
- Delete: `src/lib/messenger.ts`
- Delete: `src/lib/messenger.test.ts`

- [x] Delete the `MessengerManager` implementation and its credential-dependent test file.
- [x] Remove `config.facebook.pin` and its `FACEBOOK_PIN` environment-variable read from `src/config.ts`.
- [x] Remove `Conversation`, `Message`, and `MessageOptions` from `src/types/index.ts` while preserving Marketplace types and `OutputFormat`.
- [x] Remove `toMarkdownMessages` and `toMarkdownConversations` from `src/lib/utils.ts`.
- [x] Remove the deleted formatter imports, fixtures, and test suites from `src/lib/utils.test.ts`, preserving Marketplace formatter, date, and delay coverage.
- [x] Run `rtk bun test src/lib/utils.test.ts src/index.test.ts`; it passes.
- [ ] With runtime-injected credentials and network access, run `rtk bun test`; pending because credentials were unavailable and the sandbox blocked creation of the default session directory; the unauthenticated run had 8 environment-only failures.
- [x] Run `rtk bun run typecheck`; it passes.

### Task 3: Remove Messenger metadata and documentation

**Files:**

- Modify: `.env.example`
- Modify: `package.json`
- Modify: `README.md`
- Modify: `SKILL.md`
- Modify: `PROJECT.md`
- Modify: `AGENTS.md`

- [x] Remove `FACEBOOK_PIN` from `.env.example` while retaining all Marketplace authentication and browser settings.
- [x] Change the `package.json` description to Marketplace-only wording and remove the `messenger` keyword without changing the package name, version, scripts, or dependencies.
- [x] Remove the Messenger feature, command examples, workflows, and file-tree entries from `README.md`; preserve accurate Marketplace installation, authentication, usage, and output documentation.
- [x] Remove `FACEBOOK_PIN`, conversation/message commands, Messenger workflows, and Messenger troubleshooting from `SKILL.md`.
- [x] Remove Messenger goals, roadmap work, data models, command specifications, and test scope from `PROJECT.md` without rewriting the retained Marketplace plan.
- [x] Update `AGENTS.md` overview, commands, environment variables, examples, architecture, and file structure for the Marketplace-only CLI.
- [x] Correct retained `AGENTS.md` examples to use the actual top-level syntax: `facebook-cli search --query ...` and `facebook-cli listing --id ...`.
- [x] Run a case-insensitive `rtk rg` scan excluding `.git/**`, `.ralphex/**`, and `docs/plans/**` for `Messenger`, `FACEBOOK_PIN`, deleted file paths, Messenger-only export names, and `(?:facebook-cli|src/index\.ts)\s+(?:list|read|send)(?:\s|$)`; resolve every match.
- [ ] With runtime-injected credentials and network access, run `rtk bun test`; pending because credentials were unavailable and the sandbox blocked creation of the default session directory; the unauthenticated run had 8 environment-only failures.
- [x] Run `rtk bun run typecheck`; it passes.

### Task 4: Verify acceptance criteria

**Files:**

- Verify: entire repository

- [ ] Run `rtk bun test`; pending - the review run used a writable temporary session directory, but runtime Facebook credentials were unavailable and the managed Playwright download lacked its browser framework payload; 25 tests passed and 10 environment-only tests failed.
- [ ] Run `rtk bun test --coverage`; pending - the same credential and browser-runtime constraints produced 56.62% line and 48.32% function coverage, so the 80% threshold could not be evaluated against the required live suite.
- [x] Run `rtk bun run typecheck`; it passes without references to deleted Messenger exports or files.
- [x] Run `rtk bun run lint`; it exits successfully using the configured lint script.
- [x] Run `rtk bun run build`; it produces the CLI bundle successfully.
- [x] Run `rtk bun run src/index.ts --help`; the description is Marketplace-only, exact `search` and `listing` rows are present, and exact `list`, `read`, and `send` rows are absent.
- [x] Invoke `list`, `read`, and `send` separately; each exits nonzero with its exact `Unknown command: <name>` error.
- [x] Verify `src/commands/messages.ts`, `src/lib/messenger.ts`, and `src/lib/messenger.test.ts` no longer exist.
- [x] Run the final deterministic repository scan from Task 3; it returned no product-code, configuration, metadata, test, or documentation matches.
