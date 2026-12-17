---
worth: yes
where: src/lib/marketplace.ts:119
added: 2026-12-17
---
# search results hard-code empty images and an Unknown seller

`normalizeSearchCard` always emits `images: []` and `seller: {id:'', name:'Unknown'}`. The card's
`<img src>` is already in the DOM the snapshot reads: only `alt` is captured. Consumers can't
show a thumbnail without a detail fetch per result.

Fix: capture the card image `src` (fbcdn only) in `SEARCH_SNAPSHOT_EXPRESSION`. Make `seller` nullable
or optional on search results instead of returning a fake placeholder. See also
[[unknown-fields-use-sentinel-strings]].
