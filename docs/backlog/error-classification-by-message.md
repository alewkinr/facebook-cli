---
worth: yes
where: src/lib/errors.ts:22
added: 2026-12-17
---
# failures are classified by regex over error messages

`classify` maps plain `Error`s to codes by matching their message text. As a result:

- `'Failed to set Marketplace location filter'` (src/lib/marketplace.ts:388) matches `/Marketplace/` and is
  reported as SCRAPE "Marketplace layout unavailable", with recovery advice to update the CLI. There's
  no LOCATION code.
- `'Minimum price cannot exceed maximum price'` and `'Listing not found'` only reach INPUT/MISSING
  because their wording matches.
- Rewording any message silently changes the exit code that automation sees.

Fix: throw `Failure` with an explicit code at every origin, add LOCATION, and keep `classify` only
as the fallback for errors from outside the codebase.
