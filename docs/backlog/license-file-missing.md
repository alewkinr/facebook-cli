---
worth: yes
where: package.json
added: 2026-12-17
---
# the MIT license notice is missing from the repository

`package.json` declares `"license": "MIT"`, but the repo has no `LICENSE` file, and `files` would not
publish one. MIT requires the original copyright and permission notice to accompany copies, and this
fork is a copy of `lotrez/facebook-cli`.

Fix: copy upstream's `LICENSE` verbatim, keeping its copyright line. Optionally add a line for this
fork's own changes. Add `LICENSE` to `files`. Get the exact upstream wording from the upstream repo
rather than reconstructing it.
