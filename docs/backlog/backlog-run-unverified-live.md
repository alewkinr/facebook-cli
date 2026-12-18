---
worth: yes
added: 2026-12-17
---
# some changes are still verified only offline

A signed-in live pass on 2026-12-18 (about 16 page loads, no verification prompt) confirmed:

- `doctor`: all stages ok. Card coverage on the Marketplace page was title 1, price 1, location
  1, image 0.9 over 10 cards, so the 50% warning threshold sits well below it, and the card-piece
  parser reads real US cards.
- `search` with `--location`, `--min-price`, `--max-price`, `--sort cheapest|newest`, `--limit`
  and `--category` with a visible label ("Office Supplies"). "Furniture" correctly fails with
  CATEGORY because the page doesn't offer it.
- The Marketplace-page session check (`ACCOUNT_MENU`) passes when signed in.
- Batch `listing` with an ID and an item URL: price, currency, place, seller, images and
  descriptions; `status` is `null` for available items.
- `--exclude` fills the list past skipped titles.
- `--watch` with `--reset-seen` and `--track-prices`: the second poll returned five new listings
  past the seen ones (`SCAN_BUDGET`), `priceDrops` is present, Ctrl-C exits 130.

It found and fixed two bugs: the radius control is now a `<label role="combobox">` covered by
the place suggestions, and an item link in the top bar's Notifications panel was returned as a
search result.

Still unverified:

1. `--radius`: 10 miles from Oakland returned Belmont, about 25 miles away. Check whether the
   chosen option is applied, for example by reading the dialog's radius label after Apply.
2. "See more" expansion (`EXPAND_DESCRIPTION_EXPRESSION`): the listings fetched had none. Use a
   listing whose description is visibly truncated.
3. `status`: open a sold and a pending listing and check the label's wording and position.
4. Non-US cards: run a UK and a French result page and check titles and places. Setting
   `--location` there may change the account's saved Marketplace location.
5. A signed-out profile must fail with AUTH rather than return public results.
