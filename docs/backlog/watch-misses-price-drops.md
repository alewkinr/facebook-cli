---
worth: later
where: src/commands/marketplace.ts:191
added: 2026-12-17
---
# --watch with --track-prices almost never reports price drops

The watch handler forces `--new-only` on every poll. Each listing it prints is new to that
search, so `priceChange` appears only if another command recorded it earlier. A listing that drops
its price after it was first seen is filtered out as seen. `--watch --track-prices` records prices
but can't report a drop, and the README alert recipe can only alert on new listings.

Unknown that settles worth: whether price drops on known listings matter enough to change the
watch output. One option is to also emit seen listings whose price dropped, for example a
`priceDrops` array next to `listings`, without disabling new-only for everything else. Another is
`--watch --all` to print every listing on every poll.
