---
worth: yes
where: src/lib/marketplace.ts:147
added: 2026-12-17
---
# missing fields are filled with sentinel strings instead of null

Missing data is represented four different ways: `title: null` (search), `'Unknown Item'` (detail),
`'Unknown Location'`, `'Unknown Seller'` / `'Unknown'`, and `seller.id: ''`. The detail
snapshot also returns its own `'Unknown Item'`/`'Unknown Seller'` before normalisation. LLM and jq consumers have to
know each sentinel to tell missing data from real values.

Search cards never show a seller, yet every search result carries a fake
`seller: {id:'', name:'Unknown'}` (src/lib/marketplace.ts `normalizeSearchCard`). Moved here from
search-cards-drop-images-and-seller when that item's thumbnail half was fixed: make `seller` nullable
(null on search results) as part of this change. The live E2E test asserts `listing.seller.name`
(src/e2e/marketplace.e2e.test.ts:57) and must change with it.

Fix: use `null` for every unknown scalar in JSON and render "Unknown" only in Markdown. Breaking change,
so put it in the same Unreleased changelog section as the `scrapedAt` and null-currency changes.
