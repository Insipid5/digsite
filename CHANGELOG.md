# Changelog

## 0.1.1 (2026-12-07)

- GitHub Action listed on the Marketplace as "digsite geological README poster" (`Insipid5/digsite@v0.1.1`).
- Tests run on Windows (empty git config file instead of `os.devNull`).

## 0.1.0 (2026-12-07)

First release.

- `npx digsite [path | git URL | owner/name]` writes `digsite.html`, `digsite.svg` and `digsite.json`.
- Layers per year from `git blame -w` (honours `.git-blame-ignore-revs`), fossils from `git log` with rename tracking, oldest living line, biggest deletion commit, Ship of Theseus share.
- Earth and night themes, deposition animation, reduced-motion support.
- GitHub Action (`Insipid5/digsite@v0.1.0`) and an example weekly workflow.
- Agent skill in `skills/digsite`.
