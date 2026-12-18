---
worth: yes
where: src/lib/marketplace.ts:540
added: 2026-12-18
---
# --location and --radius are never applied

Found in the live pass on 2026-12-18. After `setLocationFilter` returns, the "Change location"
dialog is still open and the page's location button still reads the account default ("Location:
Berkeley, California, Within 20 mi"). A search for `desk` 1 mile around Oakland returned 7 of 12
results from San Francisco and none from Oakland. Every `--location` result so far came from the
account's default area.

Why the selection doesn't take:

- The suggestion is picked with a script `click()` on `[role="option"]`, which doesn't select it:
  the input keeps only the typed text and the suggestion list stays open.
- Apply is a `div[role="button"][aria-label="Apply"]` clicked by script, which doesn't commit.

The CLI no longer passes silently: after Apply it reads the page's `Location:` button and fails
with LOCATION unless the dialog closed and the label names the requested place. So every
`--location` search currently fails, and the README and skill tell users to omit it.

Pointer clicks through agent-browser don't work as-is either: the `Location:` button and the
radius control are reported as covered by other elements (a top-bar layer, the suggestion list).

Remaining fix: make the selection stick. Try keyboard input (ArrowDown, Enter) on the place input
and on the radius control, or pointer clicks once the covering layer is dismissed, and Apply by
pointer or Enter. Each attempt needs a live page, and Facebook throttled the session after about
15 page loads in a day, so capture the dialog's markup once into a fixture and keep live attempts
few. When it works, remove the "currently fails" notes from README.md and skills/SKILL.md.
