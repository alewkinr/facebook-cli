---
worth: yes
where: src/lib/marketplace.ts:198
added: 2026-12-17
---
# listing price is the first currency match anywhere on the page

`DETAILS_SNAPSHOT_EXPRESSION` runs the price regex over `document.body.textContent`, which includes
the nav, the "similar items" and "sponsored" rails, and anything the seller wrote. The first match wins, so a
listing can be reported with another item's price, and `--track-prices` then records false
changes.

Fix: anchor the lookup next to the `h1` title (the price span that follows it inside the main
column). Add a fixture where a related-items price appears before the real one.
