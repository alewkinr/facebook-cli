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

Fix: use `null` for every unknown scalar in JSON and render "Unknown" only in Markdown. Breaking change,
so batch it with [[posted-at-is-scrape-time]].
