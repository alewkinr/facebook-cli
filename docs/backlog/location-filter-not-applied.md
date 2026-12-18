---
worth: yes
where: src/lib/marketplace.ts:530
added: 2026-12-18
---
# --location and --radius are never applied, and the CLI doesn't notice

Found in the live pass on 2026-12-18. After `setLocationFilter` returns, the "Change location"
dialog is still open and the page's location button still reads the account default ("Location:
Berkeley, California, Within 20 mi"). A search for `desk` 1 mile around Oakland returned 7 of 12
results from San Francisco and none from Oakland. Every `--location` result so far came from the
account's default area.

Why it passes silently:

- The suggestion is picked with a script `click()` on `[role="option"]`, which doesn't select it:
  the input keeps only the typed text and the suggestion list stays open.
- The "retained" check compares the input's value with the typed text, so it always passes.
- Apply is a `div[role="button"][aria-label="Apply"]` clicked by script, which doesn't commit.

Pointer clicks through agent-browser don't work as-is either: the `Location:` button and the
radius control are reported as covered by other elements (a top-bar layer, the suggestion list).

Fix direction: select the suggestion with keyboard input (ArrowDown, Enter) or a pointer click
after the list settles, then verify success from the page itself (the `Location:` button's label
naming the chosen place and radius, and the dialog closed) instead of the input's value. Fail with
LOCATION when that label doesn't change. Each attempt needs a live page, so capture the dialog's
markup once into a fixture.
