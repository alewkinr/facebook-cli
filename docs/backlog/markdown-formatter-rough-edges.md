---
worth: yes
where: src/lib/utils.ts:16
added: 2026-12-17
---
# Markdown formatter has several rendering bugs

`toMarkdownListings(listings: any[])` has these problems:

- a null title renders as `## 1. null`;
- the heading is always "Facebook Marketplace Search", including for `listing`;
- batch `listing` output repeats that H1 and numbers every item "1.", and error entries are bare text;
- only USD gets a symbol (`$200 USD` vs `200 EUR`);
- detail descriptions are cut to 200 characters;
- "Posted" uses `toLocaleDateString()`, so the output depends on the machine's locale (and shows the
  scrape date, see [[posted-at-is-scrape-time]]);
- the `any` type hides all of this from the type checker.

Fix: type it as `Listing[]` and add a title option, render batch results as one document, and
format prices with `Intl.NumberFormat` and the currency code.
