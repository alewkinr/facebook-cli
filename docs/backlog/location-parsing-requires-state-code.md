---
worth: yes
where: src/lib/marketplace.ts:89
added: 2026-12-17
---
# location parsing only accepts "City, XX" with a 2–3 letter uppercase code

Search cards and listing details both find the location with `,\s*[A-Z]{2,3}`. "Paris, France",
"London, United Kingdom", "Köln, Nordrhein-Westfalen" and other locations without a state code
fail. The card title then comes back null (title is cut at the location), and the location is
"Unknown Location".

Fix: rely on the card's DOM structure (separate spans for price, title and location) instead of
regexes over the flattened `textContent`. Add fixtures for non-US and non-FR formats.
