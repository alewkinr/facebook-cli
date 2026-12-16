---
worth: yes
where: src/lib/marketplace.ts:255
added: 2026-12-16
---
# Collect enough unique matches for the requested limit

Search always scrolls three times and reads cards once. Collect and deduplicate by ID after each batch, count only matches and stop at the limit, exhaustion or a safety cap. Test duplicate cards, disappearing cards and a feed that stops growing.
