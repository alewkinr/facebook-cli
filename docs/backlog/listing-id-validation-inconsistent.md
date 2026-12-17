---
worth: yes
where: src/commands/marketplace.ts:108
added: 2026-12-17
---
# listing --id is validated differently for one ID and for several

The batch path rejects non-numeric IDs (`/^\d+$/`). The single-ID path navigates to
`/marketplace/item/<anything>` and reports MISSING after a full page load. In batches, duplicate IDs
are fetched twice, `1,,2` or a trailing comma creates an error entry, and URLs pasted instead of IDs are
rejected even though the ID is easy to extract from them.

Fix: normalise once in the zod schema (accept IDs or Marketplace URLs, then trim, dedupe and validate as
digits), so both paths share it and mistakes fail before Chrome starts.
