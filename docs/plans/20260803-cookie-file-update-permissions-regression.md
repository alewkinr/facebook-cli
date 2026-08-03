# Add Regression Coverage for Cookie-File Update Permissions

## Overview

Add focused regression coverage proving that saving cookies over a pre-existing permissive `cookies.json` file replaces it atomically with an owner-only `0600` regular file. The production implementation is already present; this plan verifies it without adding new runtime behavior.

## Context

- Files involved: `src/lib/browser.storage.test.ts` (modify), `src/lib/browser.ts` (verify only), `README.md` (verify only), and `package.json` (verification commands)
- Related patterns: temporary directories registered in `temporaryRoots`; explicit `chmodSync` after fixture creation to avoid umask-dependent modes; `BrowserManager` page stubs; content, file-type, mode, and temporary-file cleanup assertions in the existing atomic-replacement test
- Dependencies: Bun test runner and built-in filesystem APIs only; no new dependencies
- Existing behavior: `writeCookieFile()` creates an exclusive `0600` temporary file, fsyncs it, and atomically renames it over `cookies.json`; `README.md:174` already documents owner-only session storage
- Validation constraint: `bun test` includes live Facebook E2E tests and therefore requires the credentials, network, browser, and writable session directory documented in `README.md`; Ralphex nevertheless requires the full suite to pass
- Tooling constraint: `package.json` currently defines `lint` as a successful no-op message, while Ralphex still requires the configured lint command to run

## Development Approach

- **Testing approach**: Regular—extend regression coverage around the existing implementation
- Complete each task fully before moving to the next
- Keep the implementation test-only; if the regression fails, stop and revise the plan instead of changing `src/lib/browser.ts` outside the accepted scope
- Prefix every shell command with `rtk`, as required by the repository instructions
- **CRITICAL: every task that modifies code includes new or updated tests**
- **CRITICAL: all tests for a task must pass before starting the next task**

## Implementation Steps

### Task 1: Cover updating a pre-existing permissive cookie file

**Files:**

- Modify: `src/lib/browser.storage.test.ts`
- Verify: `src/lib/browser.ts`

- [x] Rename the existing atomic-replacement test so its name states that the destination begins permissive and finishes owner-only.
- [x] Create the existing `cookies.json` fixture with stale content, then call `chmodSync(sessionPath, 0o644)` explicitly so the precondition is independent of the process umask.
- [x] Assert the `0644` precondition before `BrowserManager.saveCookies()` runs, so the test cannot pass without exercising the permissive-file case.
- [x] Preserve the existing post-save assertions: fresh serialized cookie content, a regular `cookies.json` file, mode `0600`, and no leftover temporary files in the session directory.
- [x] Run `rtk bun test src/lib/browser.storage.test.ts`; all tests must pass before Task 2.

### Task 2: Verify acceptance criteria

**Files:**

- Verify: `package.json`
- Verify: `src/config.test.ts`
- Verify: `src/lib/browser.storage.test.ts`
- Verify: `src/lib/browser.test.ts`

- [ ] Run `rtk bun test`; the full project test suite must pass.
- [ ] Run `rtk bun run typecheck`; TypeScript must report no errors.
- [ ] Run `rtk bun run lint`; the configured lint command must exit successfully, while its existing no-op limitation remains documented in Context.
- [ ] Run `rtk bun test --coverage`; the reported total coverage must be at least 80%, as required by Ralphex.
- [ ] Re-run `rtk bun test src/lib/browser.storage.test.ts --test-name-pattern "permissive"`; the focused regression must pass and its assertions must cover the `0644` pre-save and `0600` post-save states.

### Task 3: Verify documentation and diff hygiene

**Files:**

- Verify: `README.md`

- [ ] Run `rtk rg -c -F 'On POSIX systems, session cookies are stored in `~/.config/facebook-cli/sessions/` with owner-only directory and file permissions.' README.md`; require output `1` to prove the existing security note remains present for the unchanged runtime behavior.
- [ ] Run `rtk git diff --check`; it must report no whitespace errors in the test-only change.
