---
worth: later
where: src/lib/marketplace.ts:242
added: 2026-12-17
---
# listing descriptions stop at Facebook's "See more" cut

The detail script now takes the longest prose block after the title, so long descriptions are no
longer dropped. But Marketplace collapses long descriptions behind a "See more" / "Voir plus" control, and
the script reads only what is rendered, so the end of a long description can still be missing.

Unknown that settles worth: whether the collapsed text is already in the DOM (hidden), or only appears
after a click, and what the control looks like. Capture a long-description page during
[[backlog-run-unverified-live]]. If a click is needed, click the control scoped to the description
element and wait for its text to grow before the snapshot.
