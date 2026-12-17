---
worth: later
where: src/lib/state.ts:20
added: 2026-12-17
---
# concurrent state writers silently lose updates

Each write is atomic (a temp file plus rename), but every operation reads, changes and rewrites the
whole file with no lock. A `--watch` loop running alongside an ad hoc `search --track-prices` or
`--save` can overwrite the other's changes. The README says "run one writer at a time".

Unknown that settles worth: whether concurrent use actually happens. The Chrome profile lock already
serialises browser commands, but `--save` and the post-close commit don't hold it. If it happens, add
an advisory lock file around read-modify-write.
