---
"drawcast": minor
---

Keep installs current without manual steps. An installed `drawcast` command looks up the latest release on npm (on every `guide`, otherwise at most once an hour), installs a newer one in its cache, and runs the command with it. Each run also updates installed copies of the Drawcast skill that are older than the running release. Copies run with `npx` or another package runner, project dependencies, CI and source checkouts keep their version. Set `DRAWCAST_NO_UPDATE=1` to turn both off. `drawcast setup` reports whether updates are on.
