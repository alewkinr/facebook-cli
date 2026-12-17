---
worth: yes
where: skills/SKILL.md
added: 2026-12-17
---
# shipped SKILL.md contradicts current behavior

`skills/SKILL.md` is published in the package and installed by `install:skill`. Problems:

- It says `--category` is not applied and price bounds are client-side only. Both were fixed.
- It mentions a Markdown `$`-prefix bug and a `price 0` sentinel. Unknown prices are now null.
- It tells agents to set `LOG_LEVEL=error`, but the logger is unused (see [[logger-module-unused]]).
- It says only `login`, `search` and `listing` exist. `doctor`, saved searches, `--new-only`,
  `--watch`, `--track-prices`, `--sort`, batch IDs and JSON error output are missing.
- The frontmatter `name` is `skills`; it should be `facebook-cli`.

Agents follow this file, so stale guidance leads to wrong usage. Rewrite it from the current `--help` output.
