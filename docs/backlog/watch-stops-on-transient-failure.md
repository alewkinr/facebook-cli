---
worth: later
where: src/commands/marketplace.ts:197
added: 2026-12-17
---
# --watch ends on any failure, including transient ones

The watch loop stops on any non-zero exit. That's right for AUTH (verification), but a single
NAVIGATION timeout or a Chrome hiccup ends a long-running watch overnight.

Unknown that settles worth: how often transient NAVIGATION/BROWSER failures happen live. If they're
common, retry those codes with capped backoff, keep stopping on AUTH/PROFILE/USAGE, and add a
`--max-failures`.
