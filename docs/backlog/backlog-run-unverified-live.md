---
worth: yes
added: 2026-12-17
---
# the Dec 16 backlog run was never verified against live Marketplace

`docs/backlog-run-20261216.md` reports about 20 commits verified only against offline fixtures: price
bounds in the URL, scroll collection, category verification, sort, error codes, doctor, batch
listings, saved searches, new-only, price tracking and watch. Category labels and the sort URL
parameters are explicitly called unverified.

Do one signed-in pass:

1. `doctor`
2. a search with each filter
3. `--sort newest|cheapest`
4. `--category`
5. `--location` with `--radius`
6. a batch listing
7. one short `--watch` with `--new-only` and `--track-prices`

Record the results, and file anything broken as a separate item. Do this before more feature work.
