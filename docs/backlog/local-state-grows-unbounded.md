---
worth: yes
where: src/lib/state.ts:33
added: 2026-12-17
---
# seen.json and prices.json grow forever

`observe` appends an observation on every run, even when the price hasn't changed. With
`--watch 300 --track-prices`, that's about 288 rows per listing per day. `unseen` keeps every ID for
every filter set ever used. Each read and write parses and rewrites the whole file.

Fix: record a price only when it changes (or at most once a day), cap the history per key, expire
seen IDs after N days, and add a `state` command to inspect and prune them.
