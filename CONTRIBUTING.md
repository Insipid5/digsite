# Contributing

Thanks for digging in.

- `npm test` runs everything (Node's built-in test runner, no dependencies to install). Tests build tiny git repos with backdated commits, so you need git 2.28 or newer.
- `node bin/digsite.js <repo> --out /tmp/x` to try a change; `--from-json /tmp/x/digsite.json` re-renders without running git again, which is handy when working on the art.
- The renderer is plain string SVG in `src/render.js`. Keep it dependency-free and deterministic: the same `digsite.json` must always give the same picture (randomness comes from `rng(hashString(repo))`).
- Everything that comes from a repository (paths, names, commit subjects) must go through `esc()`.

Good first contributions: a new fossil shape, a new theme, a smarter label layout for repos with 40+ years of layers.
