---
worth: later
where: src/index.ts:28
added: 2026-12-17
---
# JSON error mode works by monkey-patching console.error

To get JSON errors for Bunli's parse-time validation, `main` sniffs argv for `--format json`, then
replaces `console.error`. Every non-JSON stderr line is swallowed and replaced with one generic USAGE
error, so the actual validation message (which flag, why) is lost. Any upgrade that changes Bunli's output
can break it.

Unknown that settles worth: whether `@bunli/core` offers a validation/error hook. If it does, use it
and include the field name in the JSON error. If not, keep the patch but pass the original text through as
`detail`.
