---
worth: yes
where: src/lib/marketplace.ts:262
added: 2026-12-16
---
# Apply price bounds before collecting results

Local filtering can discard the entire first batch while matching listings remain farther down. Apply supported minimum and maximum prices in Marketplace, retain local checks and test inclusive bounds and fallback behavior.
