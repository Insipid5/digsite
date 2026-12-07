import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, remoteUrl, nameFromUrl } from '../bin/digsite.js';
import { sampleRepo } from './helpers.js';

const BIN = fileURLToPath(new URL('../bin/digsite.js', import.meta.url));

test('parseArgs reads options and rejects bad values', () => {
  const o = parseArgs(['repo', '--out', 'x', '--theme', 'night', '--max-files', '10', '--fossils', '0', '--no-animate']);
  assert.equal(o.repo, 'repo');
  assert.equal(o.out, 'x');
  assert.equal(o.theme, 'night');
  assert.equal(o.maxFiles, 10);
  assert.equal(o.fossils, 0);
  assert.equal(o.animate, false);
  assert.throws(() => parseArgs(['--theme', 'neon']), /unknown theme/);
  assert.throws(() => parseArgs(['--max-files', '0']), /whole number/);
  assert.throws(() => parseArgs(['--wat']), /unknown option/);
  assert.throws(() => parseArgs(['a', 'b']), /at most one/);
  assert.throws(() => parseArgs(['--out']), /needs a value/);
});

test('remoteUrl recognises URLs and owner/name', () => {
  assert.equal(remoteUrl('https://github.com/a/b'), 'https://github.com/a/b');
  assert.equal(remoteUrl('git@github.com:a/b.git'), 'git@github.com:a/b.git');
  assert.equal(remoteUrl('expressjs/express'), 'https://github.com/expressjs/express.git');
  assert.equal(remoteUrl('.'), null);
  assert.equal(remoteUrl('../x'), null);
  assert.equal(nameFromUrl('https://github.com/a/b.git'), 'a/b');
  assert.equal(nameFromUrl('git@github.com:a/b.git'), 'a/b');
});

test('CLI digs a local repo and writes html, svg and json', () => {
  const repo = sampleRepo();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-out-'));
  const r = spawnSync(process.execPath, [BIN, repo, '--out', out, '--name', 'demo/repo'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['digsite.html', 'digsite.svg', 'digsite.json']) assert.ok(fs.existsSync(path.join(out, f)), f);
  const data = JSON.parse(fs.readFileSync(path.join(out, 'digsite.json'), 'utf8'));
  assert.equal(data.repo, 'demo/repo');
  assert.equal(data.totals.lines, 45);
  assert.match(r.stderr, /oldest living line/);
  assert.match(r.stderr, /wrote/);
  // re-render from json without git
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-out-'));
  const r2 = spawnSync(process.execPath, [BIN, '--from-json', path.join(out, 'digsite.json'), '--out', out2, '--theme', 'night', '-q'], { encoding: 'utf8' });
  assert.equal(r2.status, 0, r2.stderr);
  assert.ok(fs.readFileSync(path.join(out2, 'digsite.svg'), 'utf8').includes('demo/repo'));
});

test('CLI works from a subfolder and with --json', () => {
  const repo = sampleRepo();
  const r = spawnSync(process.execPath, [BIN, path.join(repo, 'src'), '--json', '-q'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.totals.lines, 45);
});

test('CLI fails cleanly on bad input', () => {
  const notRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-nr-'));
  let r = spawnSync(process.execPath, [BIN, notRepo], { encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(notRepo) } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^digsite: /);
  r = spawnSync(process.execPath, [BIN, '/no/such/dir/here'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no such folder/);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-empty-'));
  execFileSync('git', ['init', '-q'], { cwd: empty });
  r = spawnSync(process.execPath, [BIN, empty], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no commits yet/);
  r = spawnSync(process.execPath, [BIN, '--bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  r = spawnSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage/);
});

test('CLI refuses shallow clones instead of drawing wrong layers', () => {
  const repo = sampleRepo();
  const shallow = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-shallow-'));
  execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + repo, shallow]);
  const r = spawnSync(process.execPath, [BIN, shallow, '--json', '-q'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /shallow/);
});

test('CLI --rev digs an older commit, and digsite output files are not counted as code', () => {
  const repo = sampleRepo();
  const first = execFileSync('git', ['rev-list', '--max-parents=0', 'HEAD'], { cwd: repo }).toString().trim();
  let r = spawnSync(process.execPath, [BIN, repo, '--rev', first, '--json', '-q'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).totals.lines, 18); // a.js 10 + README 3 + legacy.py 5
  r = spawnSync(process.execPath, [BIN, repo, '--rev', 'nope', '--json', '-q'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unknown revision/);
  // write outputs into the repo and commit them: the line count must not change
  const out = path.join(repo, 'docs');
  spawnSync(process.execPath, [BIN, repo, '--out', out, '-q']);
  execFileSync('git', ['add', '-A'], { cwd: repo });
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@e.x', 'commit', '-qm', 'add poster'], { cwd: repo });
  r = spawnSync(process.execPath, [BIN, repo, '--json', '-q'], { encoding: 'utf8' });
  assert.equal(JSON.parse(r.stdout).totals.lines, 45);
});
