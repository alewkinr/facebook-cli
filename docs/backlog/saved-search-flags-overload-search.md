---
worth: yes
where: src/commands/marketplace.ts:50
added: 2026-12-17
---
# saved-search management is packed into search flags

`search` carries `--save`, `--run`, `--list-saved`, `--remove-saved`, `--new-only`, `--reset-seen` and
`--watch`. Consequences:

- `--query` is optional at parse time, so leaving it out gives a generic USAGE error;
- conflicting combinations (`--watch --save`, `--list-saved --run`) are rejected only at runtime;
- `--list-saved` prints single-line JSON and ignores `--format markdown`;
- `--help` for `search` is crowded.

`LocalState.saved(name?, change?: Filters|null)` mirrors this: `undefined` lists, `null` removes and an
object saves.

Fix: add a `saved` command (`list | show | add | remove | run`), keep `search` for searching, and split
`LocalState.saved` into `list/get/put/remove`. Keep `--run` as an alias for one release.
