---
worth: yes
where: src/lib/agent-browser.ts:554
added: 2026-12-16
---
# Remove obsolete cookie import and export code

Chrome now persists the session. Check remaining callers, remove unused cookie conversion and transfer methods and retire their obsolete tests. Keep coverage for sensitive output handling and profile isolation.
