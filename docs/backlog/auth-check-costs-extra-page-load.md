---
worth: later
where: src/lib/auth.ts:17
added: 2026-12-17
---
# every command loads the Facebook home page first and sleeps a lot

`ensureLoggedIn` navigates to facebook.com before every search or listing, and before every watch
poll. Then `humanDelay` adds a random 1–5 s after most steps. The location filter alone adds at least 12 s
of fixed delays. A located search takes roughly 20–40 s.

Unknown that settles worth: whether fewer page loads and delays raise verification prompts. Measure
first: check the session on the target Marketplace page itself (`assertNoLoginPrompt` already
does) and drop the home-page visit, then tune the delays.
