---
worth: yes
where: README.md
added: 2026-12-17
---
# README and AGENTS.md are out of date and out of order

- The README's feature sections (category, sort, JSON errors, doctor, batch, saved, new-only, prices,
  watch) were appended after "License", so they read as an afterthought.
- The Markdown example shows `## 1. Vintage Road Bike - $200` and "2 days ago". The formatter produces
  neither.
- The JSON example shows a seller and images that search never returns.
- The architecture trees in both files are missing `doctor`, `login`, `chrome*`, `state`, `watch`,
  `errors` and `interrupt`.
- The clone instructions still say `<repository-url>`.

Fix: restructure the README into usage per command, and regenerate the tree in both files.
