---
worth: later
added: 2026-12-17
---
# no way to enrich search results with listing details in one call

To get descriptions, sellers and images, a consumer has to run `search` and then `listing --id a,b,c`,
which starts Chrome twice and checks auth twice. A `search --details` option could fetch each result's detail
page in the same session.

Unknown that settles worth: whether the per-listing page loads (about 5–10 s each, plus higher
verification risk) are acceptable for typical limits. Depends on [[auth-check-costs-extra-page-load]].
