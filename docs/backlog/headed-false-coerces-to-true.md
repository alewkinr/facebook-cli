---
worth: yes
where: src/commands/marketplace.ts:187
added: 2026-12-17
---
# --headed uses z.coerce.boolean, so "false" means true

`search` and `listing` (line 216) declare `headed` with `z.coerce.boolean()`, while every other flag
uses `z.boolean()`. Checked: the schema parses the string `"false"` as `true`. So `--headed false` (or
a saved or scripted value) opens a visible window. Switch to `z.boolean().default(false)` like
the other flags, and add a test.
