---
worth: yes
added: 2026-12-17
---
# some changes are still verified only offline

A signed-in live pass on 2026-12-18 (about 16 page loads, no verification prompt) confirmed:

- `doctor`: all stages ok. Card coverage on the Marketplace page was title 1, price 1, location
  1, image 0.9 over 10 cards, so the 50% warning threshold sits well below it, and the card-piece
  parser reads real US cards.
- `search` with `--min-price`, `--max-price`, `--sort cheapest|newest`, `--limit` and
  `--category` with a visible label ("Office Supplies"). "Furniture" correctly fails with
  CATEGORY because the page doesn't offer it.
- The Marketplace-page session check (`ACCOUNT_MENU`) passes when signed in, and a second pass
  confirmed that `search` and `listing` fail with AUTH on an empty, signed-out profile.
- Batch `listing` with an ID and an item URL: price, currency, place, seller, images and
  descriptions; `status` is `null` for available items.
- `--exclude` fills the list past skipped titles.
- `--watch` with `--reset-seen` and `--track-prices`: the second poll returned five new listings
  past the seen ones (`SCAN_BUDGET`), `priceDrops` is present, Ctrl-C exits 130.

It found and fixed two bugs: the radius control is now a `<label role="combobox">` covered by
the place suggestions, and an item link in the top bar's Notifications panel was returned as a
search result. A second pass found that `--location` and `--radius` were never applied; they
now select by keyboard, and a 1-mile Oakland search returned only Oakland listings.

Still unverified:

1. "See more" expansion (`EXPAND_DESCRIPTION_EXPRESSION`): the listings fetched had none. Use a
   listing whose description is visibly truncated. Vehicle listings are good candidates.

   A third pass on 2026-12-18 stopped before this. A "honda civic" search showed 15 results in
   one page load, then twice "No listings found for "honda civic" within 20 miles" with no item
   links, after about 15 page loads that day. This looks like Facebook throttling an automated
   session, and the CLI correctly returned an empty list. Space live checks over days, and treat
   an empty result during a session as possible throttling, as the README already warns.
2. `status`: open a sold and a pending listing and check the label's wording and position.
3. Non-US cards: check titles and places on a UK and a French result page, for example with
   `--location "London, UK"` and `--location "Paris, France"`. Facebook may keep the last
   location on the account, so finish with the account's usual place.
