---
worth: yes
where: src/lib/marketplace.ts:204
added: 2026-12-17
---
# listing description heuristic drops or mangles real descriptions

The description is the first `div` in main whose text is 50–500 characters, contains no `€` and has
more than five words. So:

- descriptions over 500 characters are dropped;
- a description that mentions a euro price is skipped;
- the first matching `div` is often a wrapper that holds seller or meta text, not the description itself.

Fix: target the description block structurally (the section after the "Details"/"Description"
heading, or the "See more" expander) and expand it before reading. Add fixtures for a long description
and one that mentions euros.
