---
worth: yes
where: src/lib/marketplace.ts:51
added: 2026-12-17
---
# currency falls back to EUR and only knows $ and €

`parsePrice` returns `'EUR' | 'USD'`. A price with no symbol becomes EUR. Any `$` becomes USD,
including CAD, AUD, MXN and others. £, CHF, zł and other symbols are not matched, so the price
is null or the number is misread. The detail snapshot repeats the same EUR/USD guess. Price tracking keys on
currency, so a wrong currency splits or merges the history.

Fix: recognise a symbol/ISO-code table, derive the default from the Marketplace locale (or
`<html lang>`) instead of hard-coding EUR, and emit `null` currency when it really is unknown.
