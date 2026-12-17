---
worth: yes
where: src/lib/marketplace.ts:122
added: 2026-12-17
---
# postedAt reports scrape time, not posting time

Both `normalizeSearchCard` and `normalizeDetails` (line 150) set `postedAt` to the page clock. JSON
consumers and the Markdown "Posted:" line see the current time and read it as listing age. The type also
declares `Date`, but the JSON output holds an ISO string.

Fix options: scrape the relative age text ("Listed 3 days ago" / "il y a 3 jours") on the detail page and
make it nullable, or rename the field to `scrapedAt` and drop `postedAt`. Either way it is a
breaking output change worth a minor-version note.
