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

The regex also starts at the first letter or digit, so with the symbol before the amount
(`$125 Desk Oakland, CA`, `£45 Lamp London, UK`) the location swallows the amount and title
(`125 Desk Oakland, CA`) and the title comes back as the bare symbol or null. Cards only get a
usable title today when `imgAlt`/`aria-label` carries the French ` dans ` form.

Fix: rely on the card's DOM structure (separate spans for price, title and location) instead of
regexes over the flattened `textContent`. Add fixtures for non-US and non-FR formats.
