---
worth: yes
added: 2026-12-17
---
# the Dec 16 backlog run was never verified against live Marketplace

`docs/backlog-run-20261216.md` reports about 20 commits verified only against offline fixtures: price
bounds in the URL, scroll collection, category verification, sort, error codes, doctor, batch
listings, saved searches, new-only, price tracking and watch. Category labels and the sort URL
parameters are explicitly called unverified.

Do one signed-in pass:

1. `doctor`
2. a search with each filter
3. `--sort newest|cheapest`
4. `--category`
5. `--location` with `--radius`
6. a batch listing
7. one short `--watch` with `--new-only` and `--track-prices`

Also check these later changes, which are verified only offline:

- `search` and `listing` confirm the session on the Marketplace page itself, using the top-bar
  account menu (`ACCOUNT_MENU` in `src/lib/auth.ts`), instead of loading the home page first.
  A signed-out profile must fail with AUTH rather than return public results. Watch whether
  skipping the home page raises more verification prompts.
- `--new-only` scrolls past seen listings up to `SCAN_BUDGET` × limit cards.
- `doctor` reports card field coverage on the Marketplace page. Record the real numbers and
  check that the 50% warning threshold (`COVERAGE_WARNING`) sits well below them.
- `listing` presses a "See more" control to expand long descriptions (`EXPAND_DESCRIPTION_EXPRESSION`).
  Capture a long-description page: check that the control is a `role="button"` matching the guard,
  that the full text appears, and that no other control is pressed.
- `listing` reads a standalone Sold/Pending (Vendu/En attente) label between the title and the
  first related item as `status`. Open a sold and a pending listing and check the label's wording
  and position, and that an available listing gives `null`.
- Search cards are read from their innermost text elements in page order: prices, then title,
  then place, then mileage. Check a US, a UK and a French result page: titles and places must be
  correct, and doctor's title and location coverage must not drop. If cards add badges before the
  title, the title shifts to the badge.
- `search --exclude` skips listings by title words during the scrape; check that skipped listings
  are replaced by further results rather than shortening the list.

Record the results, and file anything broken as a separate item. Do this before more feature work.
