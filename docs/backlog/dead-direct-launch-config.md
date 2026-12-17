---
worth: yes
where: src/config.ts:13
added: 2026-12-17
---
# direct-launch path and its config are only reachable from tests

`BrowserManager` always passes `chrome`, so production always uses the CDP path. The non-CDP branch
in `AgentBrowserProcessRunner` (`--user-agent` with a hard-coded Chrome 120 UA, `set viewport`
1920×1080) only runs in tests. `config.runtime.headless` is global mutable state, set by
`setHeadless` and read by constructors, which couples commands and tests through module state.

Fix: remove the UA/viewport config and the direct-launch branch, or make it an explicit
test-only factory. Pass `headed` as an argument instead of mutating `config`.
