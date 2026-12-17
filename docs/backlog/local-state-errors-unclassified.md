---
worth: yes
where: src/lib/state.ts:20
added: 2026-12-17
---
# a corrupt or old-schema state file fails as INTERNAL

`LocalState.read` calls `JSON.parse` and `schema.parse` directly. A truncated or hand-edited
`searches.json`, `seen.json` or `prices.json` (or one written by a future schema) throws a raw
SyntaxError/ZodError. That's classified INTERNAL ("Retry with --debug"), which doesn't help, and it
breaks every `search` that touches state.

Fix: wrap it in a `Failure('STATE')` whose recovery names the file to fix or remove. Consider
moving the bad file aside as `*.corrupt` and starting fresh for the seen and prices caches.
