---
worth: yes
where: src/lib/logger.ts
added: 2026-12-17
---
# logger module is dead code

Nothing outside `logger.test.ts` imports `src/lib/logger.ts`. The `LOG_LEVEL` variable it reads is
still recommended in SKILL.md. Delete the module and its test, and drop the `LOG_LEVEL` guidance
(see [[skill-doc-stale]]), unless there's a plan to add a `--verbose` progress log to stderr.
