import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, parseIncrementalBlame, parseLifeLog, parseShortstatLog, isRock, sampleStable, meaningful } from '../src/analyze.js';
import { sampleRepo, makeRepo, lines } from './helpers.js';

test('isRock skips lockfiles, vendored folders and minified bundles', () => {
  assert.equal(isRock('src/index.js'), true);
  assert.equal(isRock('package-lock.json'), false);
  assert.equal(isRock('web/yarn.lock'), false);
  assert.equal(isRock('node_modules/x/index.js'), false);
  assert.equal(isRock('vendor/lib.go'), false);
  assert.equal(isRock('vendor/lib.go', { includeVendor: true }), true);
  assert.equal(isRock('dist/app.min.js', { includeVendor: true }), false);
  assert.equal(isRock('docs/logo.svg'), false);
});

test('parseIncrementalBlame reads chunks and reuses commit headers', () => {
  const sha1 = 'a'.repeat(40);
  const sha2 = 'b'.repeat(40);
  const text = [
    `${sha1} 1 1 3`,
    'author Ada',
    'author-time 1550000000',
    'summary first',
    'filename x.js',
    `${sha2} 4 4 2`,
    'author Grace',
    'author-time 1650000000',
    'summary second',
    'previous ' + sha1 + ' x.js',
    'filename x.js',
    `${sha1} 6 6 1`,
    'filename x.js',
    '',
  ].join('\n');
  const { chunks, commits } = parseIncrementalBlame(text);
  assert.equal(chunks.length, 3);
  assert.deepEqual(
    chunks.map((c) => [c.sha[0], c.finalLine, c.lines]),
    [
      ['a', 1, 3],
      ['b', 4, 2],
      ['a', 6, 1],
    ]
  );
  assert.equal(commits.get(sha1).author, 'Ada');
  assert.equal(commits.get(sha2).time, 1650000000);
});

test('parseLifeLog tracks births through renames and ignores resurrected files', () => {
  const H = (c) => c.repeat(40);
  const log = [
    `\0${H('1')}\t100\tAda\tadd\0\nA\0one.js\0A\0two.js\0A\0three.js\0A\0say "hi".txt\0`,
    `\0${H('2')}\t200\tAda\trename\0\nR100\0one.js\0uno.js\0`,
    `\0${H('3')}\t300\tBob\tdelete\0\nD\0uno.js\0D\0two.js\0D\0say "hi".txt\0`,
    `\0${H('4')}\t400\tBob\tbring back two\0\nA\0two.js\0A\0say "hi".txt\0`,
  ].join('');
  const fossils = parseLifeLog(log, new Set(['two.js', 'three.js', 'say "hi".txt']));
  assert.equal(fossils.length, 1);
  assert.equal(fossils[0].path, 'uno.js');
  assert.equal(fossils[0].born, 100);
  assert.equal(fossils[0].died, 300);
  assert.equal(fossils[0].author, 'Bob');
});

test('parseShortstatLog reads insertions and deletions', () => {
  const log = '\0s1\t100\tAda\tbig cleanup\n\n 3 files changed, 10 insertions(+), 250 deletions(-)\n\0s2\t200\tBob\tone line\n\n 1 file changed, 1 insertion(+)\n';
  const out = parseShortstatLog(log);
  assert.equal(out.length, 2);
  assert.equal(out[0].deletions, 250);
  assert.equal(out[0].files, 3);
  assert.equal(out[1].insertions, 1);
  assert.equal(out[1].deletions, 0);
});

test('sampleStable is deterministic and bounded', () => {
  const items = Array.from({ length: 100 }, (_, i) => i);
  assert.deepEqual(sampleStable(items, 4), [0, 25, 50, 75]);
  assert.deepEqual(sampleStable(items, 200).length, 100);
});

test('meaningful ignores blank and punctuation-only lines', () => {
  assert.equal(meaningful(''), false);
  assert.equal(meaningful('  });'), false);
  assert.equal(meaningful('root = true'), true);
});

test('analyze builds one layer per year with exact surviving line counts', async () => {
  const dir = sampleRepo();
  const data = await analyze(dir, { name: 'demo' });
  assert.equal(data.repo, 'demo');
  assert.deepEqual(
    data.layers.map((l) => l.year),
    [2019, 2020, 2021, 2022, 2023]
  );
  const by = Object.fromEntries(data.layers.map((l) => [l.year, l.lines]));
  // 2019: a.js 10 + README 3 = 13 (legacy.py deleted later)
  assert.equal(by[2019], 13);
  assert.equal(by[2020], 0);
  // 2021: b.js 20 + 5 new lines in a.js; lockfile and binary are not rock
  assert.equal(by[2021], 25);
  assert.equal(by[2023], 7);
  assert.equal(data.totals.lines, 45);
  assert.equal(data.totals.commits, 3);
  assert.equal(data.totals.authors, 3);
  assert.equal(data.bedrock.subject, 'Initial commit');
  assert.equal(data.bedrock.year, 2019);
  assert.ok(Math.abs(data.theseus - 13 / 45) < 1e-9);
  assert.equal(data.files.sampled, false);
});

test('analyze finds fossils, the oldest meaningful line and the biggest extinction', async () => {
  const dir = sampleRepo();
  const data = await analyze(dir);
  assert.equal(data.fossils.length, 1);
  const f = data.fossils[0];
  assert.equal(f.path, 'old/legacy.py');
  assert.equal(new Date(f.born * 1000).getUTCFullYear(), 2019);
  assert.equal(new Date(f.died * 1000).getUTCFullYear(), 2023);
  assert.equal(f.subject, 'Remove legacy code');
  // the oldest line must have text (README line 2 is blank, so it is skipped if chosen)
  assert.ok(data.oldest);
  assert.equal(new Date(data.oldest.time * 1000).getUTCFullYear(), 2019);
  assert.ok(data.oldest.text.length > 0);
  assert.equal(data.extinctions[0].subject, 'Remove legacy code');
  assert.equal(data.extinctions[0].deletions, 5);
});

test('analyze samples files when asked and scales counts', async () => {
  const files = {};
  for (let i = 0; i < 10; i++) files[`f${i}.txt`] = lines('x' + i, 4);
  const dir = makeRepo([{ date: '2020-01-01T00:00:00Z', files }]);
  const data = await analyze(dir, { maxFiles: 5 });
  assert.equal(data.files.sampled, true);
  assert.equal(data.files.blamed, 5);
  assert.equal(data.totals.lines, 40);
});

test('analyze respects .git-blame-ignore-revs', async () => {
  const dir = makeRepo([
    { date: '2018-01-01T00:00:00Z', msg: 'code', files: { 'a.js': 'let a = 1\nlet b = 2\n' } },
    { date: '2024-01-01T00:00:00Z', msg: 'format', files: { 'a.js': 'let a = 1;\nlet b = 2;\n' } },
  ]);
  const { execFileSync } = await import('node:child_process');
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
  const fs = await import('node:fs');
  fs.writeFileSync(dir + '/.git-blame-ignore-revs', sha + '\n');
  execFileSync('git', ['add', '.git-blame-ignore-revs'], { cwd: dir });
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@e.x', 'commit', '-q', '-m', 'ignore fmt'], {
    cwd: dir,
    env: { ...process.env, GIT_AUTHOR_DATE: '2024-02-01T00:00:00Z', GIT_COMMITTER_DATE: '2024-02-01T00:00:00Z' },
  });
  const data = await analyze(dir);
  const by = Object.fromEntries(data.layers.map((l) => [l.year, l.lines]));
  assert.equal(by[2018], 2);
});

test('a commit with a broken clock does not stretch the core sample', async () => {
  const dir = makeRepo([
    { date: '2020-01-01T00:00:00Z', files: { 'a.js': lines('a', 3) } },
    { date: '1970-01-02T00:00:00Z', files: { 'b.js': lines('b', 2) } },
    { date: '2021-01-01T00:00:00Z', files: { 'c.js': lines('c', 1) } },
  ]);
  const data = await analyze(dir);
  assert.deepEqual(
    data.layers.map((l) => l.year),
    [2020, 2021]
  );
  assert.equal(data.totals.lines, 6);
  assert.equal(data.layers[0].lines, 5); // the 1970 lines join the first real layer
});

test('makeClock keeps honest old history and corrects impossible dates', async () => {
  const { makeClock } = await import('../src/analyze.js');
  const T = (y, m = 0) => Date.UTC(y, m, 1) / 1000;
  const now = T(2026, 11);
  const log = [
    `a ${T(1985)} ${T(1985)}`, // an honest old project
    `b ${T(1990)} ${T(1990)}`,
    `c ${T(1995)} ${T(2020)}`, // older author date than its commit, but inside the project era: kept
    `d ${0} ${T(2021)}`, // epoch zero
    `e ${T(2099)} ${T(2099)}`, // future
    `f ${T(2022)} ${T(2021)}`, // author after committer
  ].join('\n');
  const fix = makeClock(log, now);
  const y = (sha) => new Date(fix(sha, 0) * 1000).getUTCFullYear();
  assert.equal(y('a'), 1985);
  assert.equal(y('b'), 1990);
  assert.equal(y('c'), 1995);
  assert.equal(y('d'), 2021);
  assert.equal(y('e'), 2026);
  assert.equal(y('f'), 2021);
  assert.equal(new Date(fix.earliest * 1000).getUTCFullYear(), 1985);
  // a stray 1995 author date in a project whose first commit is 2020 is corrected
  const fix2 = makeClock([`x ${T(2020)} ${T(2020)}`, `y ${T(1995)} ${T(2021)}`].join('\n'), now);
  assert.equal(new Date(fix2('y', 0) * 1000).getUTCFullYear(), 2021);
  assert.equal(new Date(fix2.earliest * 1000).getUTCFullYear(), 2020);
});

test('analyze keeps a layer for every honest year of a very old project', async () => {
  const dir = makeRepo([
    { date: '1988-03-01T00:00:00Z', files: { 'a.c': lines('a', 2) } },
    { date: '1990-03-01T00:00:00Z', files: { 'b.c': lines('b', 2) } },
    { date: '1992-03-01T00:00:00Z', files: { 'c.c': lines('c', 2) } },
  ]);
  const data = await analyze(dir);
  const by = Object.fromEntries(data.layers.map((l) => [l.year, l.lines]));
  assert.equal(by[1988], 2);
  assert.equal(by[1990], 2);
  assert.equal(by[1992], 2);
  assert.equal(data.bedrock.year, 1988);
});
