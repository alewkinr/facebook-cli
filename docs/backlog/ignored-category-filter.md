---
worth: yes
where: src/commands/marketplace.ts:110
added: 2026-12-16
---
# Apply the requested Marketplace category

Search accepts `--category` and passes it to the scraper, which ignores it. Apply the category before collecting cards and verify the selection. Give an actionable error for unsupported categories.
