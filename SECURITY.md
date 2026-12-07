# Security

digsite runs `git` on repositories you point it at (including ones it clones for you) and writes HTML and SVG files built from their history. If you find a way to make it run something it shouldn't, write outside the output folder, or produce an HTML/SVG file that executes script, please report it privately with GitHub's **Report a vulnerability** button on the Security tab of this repository instead of opening a public issue.

Please include the digsite version (`npx digsite --version`), your OS, git version, and a repo or `digsite.json` that reproduces it. I'll reply within a week.
