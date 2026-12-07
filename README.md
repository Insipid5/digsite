<p align="center">
  <img src="assets/banner.png" alt="digsite: every git repo is a dig site" width="100%">
</p>

<h1 align="center">digsite: git history visualization as rock layers</h1>

<p align="center">
  <b>Turn any git repository into a geological cross-section.</b><br>
  One rock layer per year of code that is still alive, so you see your code's age at a glance. Deleted files become fossils.<br>
  The oldest living line is preserved in amber.
</p>

<p align="center">
  <a href="https://github.com/Insipid5/digsite/actions/workflows/ci.yml"><img src="https://github.com/Insipid5/digsite/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/dependencies-0-8fb36a" alt="zero dependencies">
  <img src="https://img.shields.io/badge/node-%E2%89%A518-c98b5a" alt="node 18+">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6d5d51" alt="MIT license"></a>
</p>

```sh
npx digsite                      # dig the repo you are in
npx digsite facebook/react       # or any GitHub repo
```

<p align="center">
  <img src="assets/hero.gif" alt="React's history settling into rock layers, then fossils appearing" width="720">
</p>

## What you are looking at

| | |
|---|---|
| **Layers** | Every line in the repo today was written in some year. Each year is a layer of rock, as thick as the number of lines from that year that are *still alive*. Old code that keeps surviving is the bedrock everything stands on. |
| **Fossils** | Files that were deleted and never came back. Each one is buried in the layer of the year it died, and the longer it lived the bigger the fossil. The shape tells you the language: ammonites for JS/TS, trilobites for Python/Ruby/PHP, bones for C/C++/Rust/Go/JVM, ferns for docs, shells for styles and markup, fish for everything else. |
| **① Amber** | The oldest line that still exists (the oldest with at least a few letters in it, so not a blank line or a lone `}`), with its file, line number, author and date. |
| **② Mass extinction** | The single commit that deleted the most lines (build output, lockfiles and vendored folders don't count). |
| **Ship of Theseus** | How much of today's code was written in the very first year. |

Hover anything in the HTML version ([live examples](https://insipid5.github.io/digsite/)) to read it: who wrote the most of 2019, which file is the thickest part of a layer, what a fossil was and why it died.

## Things digsite dug up

<table>
<tr>
<td width="33%"><a href="https://insipid5.github.io/digsite/gallery/git/digsite.html"><img src="docs/gallery/git/thumb.png" alt="git/git"></a></td>
<td width="33%"><a href="https://insipid5.github.io/digsite/gallery/jquery/digsite.html"><img src="docs/gallery/jquery/thumb.png" alt="jquery/jquery"></a></td>
<td width="33%"><a href="https://insipid5.github.io/digsite/gallery/bitcoin/digsite.html"><img src="docs/gallery/bitcoin/thumb.png" alt="bitcoin/bitcoin"></a></td>
</tr>
<tr>
<td><b>git/git</b><br>The oldest living line is <code>return 0;</code>, written by Linus Torvalds on 2005-04-07 in the very first commit, “Initial revision of "git", the information manager from hell”.</td>
<td><b>jquery/jquery</b><br>The oldest living line is <code>jQuery.fn = jQuery.prototype = {</code>, written on 2006-06-22. 21 layers deep.</td>
<td><b>bitcoin/bitcoin</b><br>The oldest living line is the MIT license text in <code>COPYING</code> from 2009. 670,585 living lines, 1,376 fossils.</td>
</tr>
<tr>
<td width="33%"><a href="https://insipid5.github.io/digsite/gallery/react/digsite.html"><img src="docs/gallery/react/thumb.png" alt="facebook/react"></a></td>
<td width="33%"><a href="https://insipid5.github.io/digsite/gallery/express/digsite.html"><img src="docs/gallery/express/thumb.png" alt="expressjs/express"></a></td>
<td></td>
</tr>
<tr>
<td><b>facebook/react</b><br>About a million living lines (sampled from 4,000 of 7,106 files) and 5,185 fossils. The oldest living line is <code>root = true</code> in <code>.editorconfig</code>.</td>
<td><b>expressjs/express</b><br>The oldest living line is <code>* Initial release</code> from 2009. 0.03% of today's code is from the first year.</td>
<td></td>
</tr>
</table>

<sub>Dug on 2026-12-07. The numbers change every time someone commits, which is the point.</sub>

## Put your dig site in your README

Run it once and commit the poster:

```sh
npx digsite --out .github
```

```md
![dig site](./.github/digsite.svg)
```

The SVG animates once when it loads (layers settle, fossils appear) and respects `prefers-reduced-motion`. Use `--no-animate` for a still image.

### Keep it fresh with GitHub Actions

Copy [`examples/update-readme.yml`](examples/update-readme.yml) to `.github/workflows/digsite.yml`. Every Monday it digs again and commits `.github/digsite.svg` if something changed. It digs at the last commit that isn't its own, so a quiet repo doesn't get a new commit every week:

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0          # digsite needs the whole history
- uses: Insipid5/digsite@v0.1.1
  with:
    output: .github         # where digsite.svg goes
    theme: earth            # or night
    json: false             # true also writes digsite.json
```

## In the terminal

<p align="center">
  <img src="assets/terminal.gif" alt="digsite running in a terminal and printing the layers as coloured bars" width="720">
</p>

Every run writes three files:

| File | What it is |
|---|---|
| `digsite.html` | Interactive page: hover layers and fossils, download SVG or PNG, copy the README embed. One file, no network requests. |
| `digsite.svg` | The poster. Drop it in a README, a slide or a blog post. |
| `digsite.json` | Everything that was measured, if you want to make your own art. |

## Ask your coding agent

`skills/digsite/SKILL.md` is an agent skill for Claude Code, Codex and other agents that read skills. Copy the `skills/digsite` folder into your agent's skills folder (for Claude Code: `~/.claude/skills/`) and say *"dig this repo"*. The agent runs digsite and writes a short field report: the thickest layer, the type fossil, the mass extinction and the notable fossils, using only facts from `digsite.json`.

## Options

```
npx digsite [repo] [options]

repo                    a local path (default .), a git URL, or owner/name on GitHub
-o, --out <dir>         where to write digsite.html, .svg and .json (default .)
--theme <earth|night>   colour theme
--name <text>           title on the poster (default: owner/repo)
--max-files <n>         blame at most n files, sampled evenly (default 4000)
--fossils <n>           draw at most n fossils (default 64)
--include-vendor        also dig node_modules, vendor, dist and other build folders
--no-animate            still SVG
--open                  open the HTML when done
--json                  print the analysis as JSON, write nothing
--rev <commit>          dig at this commit instead of HEAD
--from-json <file>      re-render a saved digsite.json without touching git
```

Don't have npm? Clone this repo and run `node bin/digsite.js`. It has zero dependencies and needs only Node 18+ and git 2.24 or newer.

## How it works

1. **Layers.** `git blame -w` on every text file at `HEAD` tells digsite the year each living line was written. Whitespace-only changes don't count, and if the repo has a `.git-blame-ignore-revs` file (formatting commits), those commits are skipped too. Lockfiles, minified bundles, SVGs, translation catalogs (`po/`, `locale/`, `.po`, `.xlf`) and vendored folders aren't rock and are left out. On repos with more than 4,000 files it blames an even sample and scales the counts; the output says when it did.
2. **Fossils.** One pass over `git log --name-status` with rename detection follows every file from birth to death. Renamed files keep their birthday, files that were deleted and later restored aren't fossils.
3. **Extinctions.** `git log --shortstat` finds the commits that deleted the most lines, ignoring the same files the layers ignore. Commit counts per layer are non-merge commits that touch real code.
4. **Clocks.** Some commits carry impossible dates (1970, or a 2099 typo). A commit keeps its author date unless that date is before 1971, more than a year older than the project's first real commit, later than when it was committed, or in the future; then the commit date is used.
5. **Art.** The cross-section is drawn as plain SVG. Wobbly layer edges, pebbles and fossil positions come from a random generator seeded with the repo name, so the same repo always gets the same picture, and every repo gets its own.

How long it takes depends on the number of files and the length of history: On a 4-core machine: express (6,000 commits) about 5 seconds, jQuery 9 seconds, React (4,000 sampled files) about 5 minutes, bitcoin 6 minutes, git/git (83,000 commits, 4,000 sampled files) 18 minutes. Most of that is `git blame`; `--max-files 1000` makes big repos much faster. Remote repos are cloned once into `~/.cache/digsite` and updated on the next run; delete that folder to free the space. digsite needs the full history, so it refuses shallow clones (run `git fetch --unshallow` first).

Everything runs on your machine with your own git. Nothing is uploaded anywhere, so it works on private repos too.

## FAQ

**Why is my newest layer so thick?** Code that was written recently hasn't had time to be replaced yet. Watch it get thinner over the years.

**Why is a year missing its fossils?** Fossils only go in layers thick enough to hold them, and at most 64 are drawn (`--fossils` to change). Every fossil is in `digsite.json`.

**Does a reformat ruin my strata?** Add the formatting commit to `.git-blame-ignore-revs` and digsite will look through it, just like GitHub's blame view does.

**Can I use the picture anywhere?** Yes. The posters are yours. A link back is appreciated, not required.

## Contributing

Ideas that would make great pull requests: more fossil shapes, new themes, a "time-lapse" mode that digs at several points in history, faster blame on huge repos. Run `npm test` before sending one (there are no dependencies to install).

If digsite dug up something fun in your repo, share the poster and tag the repo. A ⭐ helps other people find it.

## License

[MIT](LICENSE)
