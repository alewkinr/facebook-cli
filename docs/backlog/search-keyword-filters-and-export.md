---
worth: later
added: 2026-12-17
---
# no title include/exclude filters or CSV export

Marketplace keyword search is fuzzy, so results often include accessories and "wanted" posts.
There's no `--exclude <word>` / `--require <word>` filter on titles, and no `--format csv` for
spreadsheets.

Unknown that settles worth: whether filtering belongs in the CLI or in the consumer (jq or an LLM).
The exclude filter is the cheaper and more useful of the two, especially with `--watch`.
