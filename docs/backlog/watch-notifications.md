---
worth: later
added: 2026-12-17
---
# --watch only prints to stdout

A watch prints one JSON document per poll. There's no desktop notification (`osascript` /
`notify-send`), webhook, or `--exec` hook for new listings or price drops, so a watch is only useful if
something else consumes its stdout.

Unknown that settles worth: how watches are actually consumed (an agent piping stdout vs. a person
waiting for an alert). The smallest useful addition is `--on-new <cmd>`, which receives the new listings as
JSON on stdin.
