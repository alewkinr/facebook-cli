---
worth: later
where: src/lib/chrome.ts:7
added: 2026-12-17
---
# Chrome executable and debugging port cannot be overridden

`installedChrome` checks only the standard Google Chrome locations. Chromium, Chrome Beta/Canary,
Brave, Flatpak/Snap installs and custom paths are rejected. The attach port is fixed at 9222
(src/lib/chrome-connection.ts:85).

Unknown that settles worth: whether anyone runs it without stock Google Chrome. If so, add
`FACEBOOK_CLI_CHROME` and `FACEBOOK_CLI_CDP_PORT`, keeping the ownership and listener checks.
