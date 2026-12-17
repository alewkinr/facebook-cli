---
worth: yes
where: src/commands/login.ts:14
added: 2026-12-17
---
# login ends without checking that sign-in worked

After Chrome exits, `login` prints "Run facebook-cli search to verify". Quitting Chrome doesn't mean
the session is good, and the user only finds out on the next command. The profile is free right after
exit, so `login` can run the `doctor` sign-in stage headlessly and report the result.
