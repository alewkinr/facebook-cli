# Offline backlog run, 2026-12-16

## cli-version-drift

Removed the duplicate version constant. Source and bundle both reported v1.0.2.

## outdated-auth-docs

Replaced stale automatic sign-in guidance with Chrome ownership and explicit live opt-in. Checked command help.

## obsolete-cookie-management

No callers outside transfer tests. Removed conversion and private JSON path, retaining sensitive input and profile tests.

## placeholder-lint-command

Pinned Oxlint with warnings fatal. A disposable debugger statement failed lint and the cleaned tree passed.

## offline-ci

Frozen lockfile, pinned Bun and explicit live disable keep CI independent of accounts. Verified local E2E skips. Hosted runner untested.

## unknown-price-looks-free

Missing prices serialize as null and render as Unknown. Any bound excludes them because matching cannot be established. Tested free and unknown cards.

## price-filters-miss-matches

Send whole-unit bounds rounded outward and retain exact inclusive checks if the site ignores them. Tested equal bounds against unfiltered cards.

## fixed-scroll-count

Collect by ID before each scroll. Stop after two stagnant batches or 30 total to bound infinite feeds. Tested disappearing and duplicate cards.

## ignored-category-filter

Use visible category names and require selected state or matching route. Reject unsupported or unconfirmed choices. Tested three outcomes with doubles. Live labels unverified.

## search-sort-order

Creation time is unavailable locally, so request newest from the site. Stable local price sorting covers collected cards. Tested ties, nulls and limit.

## classify-failures

Centralized stable codes with original causes. Navigation now rejects stale content. Only explicit empty states bypass selector errors. Tested failure categories and page doubles.

## concise-cli-errors

Removed duplicate scraper logs. Default stderr includes recovery. Debug allows only stack coordinates to avoid leaking exception text. Tested expiry and locks.

## structured-json-errors

Explicit JSON covers parser and handler errors. Subprocess tests parse stderr directly and check exit 1 with empty stdout.

## marketplace-layout-fixtures

Extended data pages for French empty results, login forms, unknown layouts and alternate headings with missing fields. Real adapter fixture checks.

## chrome-lifecycle-ownership

Chrome connection owns manual and automated children or a borrowed tab. Adapter owns its session. Signals stop manual login or unwind automation at operation boundaries, with no login deadline. Checked startup and borrowed-tab cleanup.

## doctor-command

Five ordered stages avoid cascading errors. Only fixed labels and guidance leave the diagnostic. Simulated each failure and verified cleanup. Never invoked live doctor.

## batch-listings

Sequential requests preserve input order and single-ID compatibility. Per-ID errors survive partial failure. Tested one cleanup and exit 1.

## saved-searches

Save only validated filters in owner-only files with atomic replacement. Explicit overrides are temporary. Verified restart, list and removal using a disposable home.

## new-only-results

Track per normalized filter set excluding limit. Commit after cleanup and output so failed requests can retry. Tested repeat, reset, uncommitted and overlapping searches.

## listing-price-history

Opt-in local observations preserve default output. Compare against last known amount for each ID and currency. Checked repeats, nulls, currency switches and drops.

## watch-searches

Wait after each successful poll so requests never overlap. Stop on any failure including verification. Signals cancel sleeps. Fake clock tests cover ordering and cancellation.

## Final verification

The first full run exposed an old hard-coded version expectation. The integration
test now checks package metadata. Nested Bun test commands explicitly disable
environment file loading. Live assertions allow unknown prices. Updated headed
mode and radius guidance to match help.

- FACEBOOK_LIVE_TESTS=0 bun test --no-env-file passed 89, skipped 12 live tests and failed 0.
- Typecheck, Oxlint, build and git diff main --check passed.
- Source and bundle reported v1.0.2. Root and all four command help screens passed.
- Live Marketplace behavior and hosted CI remain unverified. No push or merge.

## Item commits

- 2256e76 🐛 fix(cli): derive version from package
- bb9ee0f 📝 docs: explain dedicated Chrome login
- 5714a22 ♻️ refactor: retire cookie transfer APIs
- 1c73d2b ⚙️ build: enforce local oxlint checks
- 1391864 ⚙️ ci: run offline browser fixtures
- 18d94b2 🐛 fix: keep missing prices nullable
- 33695ad 🐛 fix(search): send price bounds to Marketplace
- 0022de4 🐛 fix(search): retain matches across scrolls
- f929158 🐛 fix(search): verify category selection
- 0eb8acf ✨ feat(search): add newest and cheapest order
- ed16162 🐛 fix: distinguish navigation and layout errors
- cf5a03a 🐛 fix(cli): report failures once with recovery
- 5ca7d2c ✨ feat(cli): emit structured JSON failures
- afaeaab 🧪 test: expand local Marketplace layouts
- d65db94 ♻️ refactor: centralize Chrome process cleanup
- 182e146 ✨ feat(cli): diagnose Marketplace access
- dbe751b ✨ feat(listing): share a session across IDs
- e0920ae ✨ feat(search): persist named filters
- d12c036 ✨ feat(search): remember unseen listing IDs
- ba66974 ✨ feat: track prices by listing and currency
- 9a478a5 ✨ feat(search): watch for unseen results
