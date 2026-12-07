import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { git, pool } from './git.js';

// Files that are not "rock": generated, vendored, translations, lockfiles, minified bundles.
const VENDOR_DIRS = ['node_modules', 'vendor', 'vendors', 'third_party', 'third-party', 'bower_components', 'dist', 'build', 'out', 'coverage', '.yarn', '.pnp', 'Pods', 'Carthage'];
// Translation catalogs are machine-synced text that would swamp the real code (git/git: a third of all lines).
const LOCALE_DIRS = ['po', 'locale', 'locales', 'translations', 'l10n'];
const LOCK_FILES = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'uv.lock', 'Gemfile.lock', 'composer.lock', 'go.sum', 'flake.lock', 'mix.lock', 'pubspec.lock', 'Podfile.lock', 'packages.lock.json', 'digsite.json', 'digsite.html'];
const SKIP_EXTS = ['min.js', 'min.css', 'map', 'svg', 'snap', 'lock', 'pb.go', 'pb.cc', 'pb.h', 'ipynb', 'csv', 'tsv', 'json.gz', 'po', 'pot', 'mo', 'xlf', 'xliff'];

const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SKIP_DIR = new RegExp(`(^|/)(${VENDOR_DIRS.map(reEsc).join('|')})/`, 'i');
const SKIP_LOCALE = new RegExp(`(^|/)(${LOCALE_DIRS.map(reEsc).join('|')})/`, 'i');
const SKIP_FILE = new RegExp(`(^|/)(${LOCK_FILES.map(reEsc).join('|')})$`, 'i');
const SKIP_EXT = new RegExp(`\\.(${SKIP_EXTS.map(reEsc).join('|')})$`, 'i');

// The same exclusions as pathspecs, so "mass extinction" ignores the same files the layers ignore.
export const VENDOR_PATHSPEC = VENDOR_DIRS.map((d) => `:(glob,icase,exclude)**/${d}/**`);
export const GENERATED_PATHSPEC = [
  ...LOCALE_DIRS.map((d) => `**/${d}/**`),
  ...LOCK_FILES.map((f) => `**/${f}`),
  ...SKIP_EXTS.map((e) => `**/*.${e}`),
].map((g) => `:(glob,icase,exclude)${g}`);

export function isRock(file, { includeVendor = false } = {}) {
  if (SKIP_FILE.test(file)) return false;
  if (SKIP_EXT.test(file)) return false;
  if (SKIP_LOCALE.test(file)) return false;
  if (!includeVendor && SKIP_DIR.test(file)) return false;
  return true;
}

/**
 * Parse `git blame --incremental` output.
 * Returns chunks: { sha, finalLine, lines, author, time } (author/time resolved through `commits`).
 */
export function parseIncrementalBlame(text, commits = new Map()) {
  const chunks = [];
  const lines = text.split('\n');
  let cur = null;
  for (const line of lines) {
    if (!line) continue;
    if (cur === null) {
      const m = /^([0-9a-f]{40}|[0-9a-f]{64}) (\d+) (\d+) (\d+)$/.exec(line);
      if (!m) continue;
      cur = { sha: m[1], finalLine: Number(m[3]), lines: Number(m[4]) };
      if (!commits.has(cur.sha)) commits.set(cur.sha, { sha: cur.sha, author: '', time: 0, summary: '' });
      continue;
    }
    const sp = line.indexOf(' ');
    const key = sp === -1 ? line : line.slice(0, sp);
    const val = sp === -1 ? '' : line.slice(sp + 1);
    const c = commits.get(cur.sha);
    if (key === 'author') c.author = val;
    else if (key === 'author-time') c.time = Number(val);
    else if (key === 'summary') c.summary = val;
    else if (key === 'filename') {
      chunks.push(cur);
      cur = null;
    }
  }
  return { chunks, commits };
}

/**
 * Parse `git log --reverse -M --name-status -z --format=%x00%H%x09%at%x09%an%x09%s`.
 * With -z every field is NUL separated, so paths with quotes, tabs or newlines survive.
 * Tracks file births and deaths; returns fossils (files that died and are not alive at HEAD).
 */
export function parseLifeLog(text, aliveAtHead = new Set(), fix = (sha, t) => t) {
  const born = new Map();
  const fossils = [];
  const tok = text.split('\0');
  let cur = null;
  for (let i = 0; i < tok.length; i++) {
    const t = tok[i];
    if (!t) continue;
    const h = /^([0-9a-f]{40}|[0-9a-f]{64})\t(\d+)\t([^\t]*)\t?([\s\S]*)$/.exec(t);
    if (h) {
      cur = { sha: h[1], time: fix(h[1], Number(h[2])), author: h[3], subject: h[4] };
      continue;
    }
    const st = /^\n?([ACDMRTUXB])(\d*)$/.exec(t);
    if (!st || !cur) continue;
    const status = st[1];
    if (status === 'R' || status === 'C') {
      const from = tok[++i];
      const to = tok[++i];
      if (from === undefined || to === undefined) break;
      born.set(to, born.get(from) ?? cur.time);
      if (status === 'R') born.delete(from);
    } else {
      const p = tok[++i];
      if (p === undefined) break;
      if (status === 'A') born.set(p, cur.time);
      else if (status === 'D') {
        fossils.push({ path: p, born: born.has(p) ? born.get(p) : null, died: cur.time, sha: cur.sha, author: cur.author, subject: cur.subject });
        born.delete(p);
      }
    }
  }
  // Keep only files that are really extinct (not resurrected at HEAD); last death wins.
  const lastDeath = new Map();
  for (const f of fossils) if (!aliveAtHead.has(f.path)) lastDeath.set(f.path, f);
  return [...lastDeath.values()];
}

/** Parse `git log --no-merges --shortstat --format=%x00%H%x09%at%x09%an%x09%s` */
export function parseShortstatLog(text) {
  const out = [];
  for (const rec of text.split('\0')) {
    if (!rec.trim()) continue;
    const nl = rec.indexOf('\n');
    const header = nl === -1 ? rec : rec.slice(0, nl);
    const [sha, at, author, ...subj] = header.split('\t');
    const body = nl === -1 ? '' : rec.slice(nl + 1);
    const ins = /(\d+) insertions?\(\+\)/.exec(body);
    const del = /(\d+) deletions?\(-\)/.exec(body);
    const files = /(\d+) files? changed/.exec(body);
    out.push({
      sha,
      time: Number(at),
      author,
      subject: subj.join('\t'),
      insertions: ins ? Number(ins[1]) : 0,
      deletions: del ? Number(del[1]) : 0,
      files: files ? Number(files[1]) : 0,
    });
  }
  return out;
}

export const yearOf = (t) => new Date(t * 1000).getUTCFullYear();

const DAY = 86400;
const YEAR = 365 * DAY;
const EPOCH_FLOOR = Date.UTC(1971, 0, 1) / 1000;

function fixTimes(fix, list) {
  for (const x of list) x.time = fix(x.sha, x.time);
  return list;
}

/**
 * Build a clock corrector from `git log --format='%H %at %ct'`.
 * A commit keeps its author date unless it is before 1971, more than a year older than the
 * oldest real committer date, after its own committer date, or in the future; then the
 * committer date is used (itself capped at today).
 */
export function makeClock(text, now = Math.floor(Date.now() / 1000)) {
  const rows = [];
  let minC = Infinity;
  for (const line of text.split('\n')) {
    const [sha, at, ct] = line.split(' ');
    if (!sha || !ct) continue;
    const a = Number(at);
    const c = Number(ct);
    rows.push([sha, a, c]);
    if (c >= EPOCH_FLOOR && c <= now + DAY && c < minC) minC = c;
  }
  if (!Number.isFinite(minC)) minC = now;
  const cap = now + DAY;
  const committer = new Map();
  const fixed = new Map();
  const correct = (a, c) => {
    let cc = c;
    if (!(cc >= EPOCH_FLOOR)) cc = minC;
    if (cc > cap) cc = cap;
    if (!(a >= EPOCH_FLOOR) || a < minC - YEAR || a > cc + DAY || a > cap) return cc;
    return a;
  };
  let earliest = Infinity;
  for (const [sha, a, c] of rows) {
    committer.set(sha, c);
    const t = correct(a, c);
    fixed.set(sha, t);
    if (t < earliest) earliest = t;
  }
  const fix = (sha, t) => {
    if (fixed.has(sha)) return fixed.get(sha);
    return correct(t, committer.has(sha) ? committer.get(sha) : t);
  };
  fix.earliest = Number.isFinite(earliest) ? earliest : now;
  return fix;
}

/** Deterministic sample of n items (stable across runs for the same list). */
export function sampleStable(items, n) {
  if (items.length <= n) return items.slice();
  const step = items.length / n;
  const out = [];
  for (let i = 0; i < n; i++) out.push(items[Math.floor(i * step)]);
  return out;
}

function topN(map, n) {
  return [...map.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);
}

/**
 * Analyze a git repository. `dir` is a working tree or a bare repo.
 * Options: maxFiles, concurrency, includeVendor, rev, onProgress(phase, done, total)
 */
export async function analyze(dir, opts = {}) {
  const {
    maxFiles = 4000,
    concurrency = Math.max(2, os.cpus().length * 2),
    includeVendor = false,
    rev = 'HEAD',
    name = null,
    onProgress = () => {},
  } = opts;

  const headSha = (await git(dir, ['rev-parse', rev])).trim();
  const headTime = Number((await git(dir, ['log', '-1', '--format=%ct', headSha])).trim());
  // Broken clocks happen (1970 or far-future author dates): keep every year inside a sane window.
  // Broken clocks happen (1970, 1995 on a 2020 project, 2099). Every commit gets one corrected
  // time: its author date, unless that date is impossible next to the committer dates.
  const fix = makeClock(await git(dir, ['log', '--format=%H %at %ct', headSha]));
  const headYear = yearOf(fix(headSha, headTime));

  // Text files only: git grep -I lists files containing a match that are not binary.
  let textFiles;
  try {
    const out = await git(dir, ['grep', '-I', '-l', '-z', '-e', '', headSha]);
    const prefix = headSha + ':';
    textFiles = out.split('\0').filter(Boolean).map((s) => (s.startsWith(prefix) ? s.slice(prefix.length) : s));
  } catch (e) {
    // git grep exits 1 when nothing matched (empty repo)
    textFiles = [];
  }
  const allFiles = (await git(dir, ['ls-tree', '-r', '-z', '--name-only', headSha])).split('\0').filter(Boolean);
  const aliveAtHead = new Set(allFiles);
  const rockFiles = textFiles.filter((f) => isRock(f, { includeVendor })).sort();
  const sampled = sampleStable(rockFiles, maxFiles);
  const scale = sampled.length ? rockFiles.length / sampled.length : 1;

  // Respect a project's own blame-ignore file (formatting commits etc).
  const extra = [];
  let tmpDir = null;
  try {
    await git(dir, ['cat-file', '-e', `${headSha}:.git-blame-ignore-revs`]);
    const content = await git(dir, ['show', `${headSha}:.git-blame-ignore-revs`]);
    // Only keep full SHAs that exist; unknown revs make blame fail.
    const shas = content.split('\n').map((l) => l.trim()).filter((l) => /^[0-9a-f]{40}$/.test(l));
    const known = [];
    for (const s of shas) {
      try {
        await git(dir, ['cat-file', '-e', `${s}^{commit}`]);
        known.push(s);
      } catch {}
    }
    if (known.length) {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-'));
      const ignoreFile = path.join(tmpDir, 'ignore-revs');
      fs.writeFileSync(ignoreFile, known.join('\n') + '\n');
      extra.push('--ignore-revs-file', ignoreFile);
    }
  } catch {}

  const commits = new Map();
  const perYear = new Map(); // year -> {lines, authors: Map, files: Map}
  const fileAges = []; // for median
  let cands = []; // earliest chunks, for the oldest *meaningful* living line
  let newestTotal = 0;
  let failed = 0;

  try {
  onProgress('blame', 0, sampled.length);
  await pool(
    sampled,
    concurrency,
    async (file) => {
      let text;
      try {
        text = await git(dir, ['blame', '--incremental', '-w', ...extra, headSha, '--', file]);
      } catch {
        failed++;
        return;
      }
      const { chunks } = parseIncrementalBlame(text, commits);
      for (const ch of chunks) {
        const c = commits.get(ch.sha);
        if (!c.fixed) {
          c.time = fix(ch.sha, c.time);
          c.fixed = true;
        }
        const y = yearOf(c.time);
        let b = perYear.get(y);
        if (!b) perYear.set(y, (b = { lines: 0, authors: new Map(), files: new Map() }));
        b.lines += ch.lines;
        b.authors.set(c.author, (b.authors.get(c.author) || 0) + ch.lines);
        b.files.set(file, (b.files.get(file) || 0) + ch.lines);
        fileAges.push([c.time, ch.lines]);
        newestTotal += ch.lines;
        cands.push({ time: c.time, sha: ch.sha, file, line: ch.finalLine, n: ch.lines });
        if (cands.length > 4000) cands = trimCands(cands);
      }
    },
    (d, t) => onProgress('blame', d, t)
  );
  } finally {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const oldest = await pickOldest(dir, headSha, trimCands(cands), commits);

  // Median surviving line age
  fileAges.sort((a, b) => a[0] - b[0]);
  let acc = 0;
  let medianTime = headTime;
  for (const [t, n] of fileAges) {
    acc += n;
    if (acc >= newestTotal / 2) {
      medianTime = t;
      break;
    }
  }

  // History passes
  onProgress('history', 0, 2);
  const fmt = '--format=%x00%H%x09%at%x09%an%x09%s';
  const lifeLog = await git(dir, ['log', '--reverse', '-M', '--name-status', '-z', '--diff-filter=ACDR', fmt, headSha]);
  const fossils = parseLifeLog(lifeLog, aliveAtHead, fix);
  onProgress('history', 1, 2);
  const stat = fixTimes(fix, parseShortstatLog(await git(dir, ['log', '--no-merges', '--full-history', '--shortstat', fmt, headSha, '--', '.', ...(includeVendor ? [] : VENDOR_PATHSPEC), ...GENERATED_PATHSPEC])));
  onProgress('history', 2, 2);

  const totalCommits = Number((await git(dir, ['rev-list', '--count', headSha])).trim());
  const rootLine = (await git(dir, ['log', '--max-parents=0', '--format=%H%x09%at%x09%an%x09%s', headSha])).trim().split('\n');
  const roots = rootLine.filter(Boolean).map((l) => {
    const [sha, at, author, ...s] = l.split('\t');
    return { sha, time: fix(sha, Number(at)), author, subject: s.join('\t') };
  });
  roots.sort((a, b) => a.time - b.time);
  const bedrock = roots[0] || { sha: headSha, time: headTime, author: '', subject: '' };

  const authors = new Set(stat.map((s) => s.author));
  // Use earliest commit time we know (root or any commit) for the first layer.
  let firstYear = yearOf(fix.earliest);
  let lastYear = headYear;
  for (const y of perYear.keys()) {
    if (y < firstYear) firstYear = y;
    if (y > lastYear) lastYear = y;
  }
  // Lines whose author clock predates the first real commit join the first layer.
  for (const [y, b] of [...perYear.entries()]) {
    if (y >= firstYear) continue;
    perYear.delete(y);
    let into = perYear.get(firstYear);
    if (!into) perYear.set(firstYear, (into = { lines: 0, authors: new Map(), files: new Map() }));
    into.lines += b.lines;
    for (const [k, v] of b.authors) into.authors.set(k, (into.authors.get(k) || 0) + v);
    for (const [k, v] of b.files) into.files.set(k, (into.files.get(k) || 0) + v);
  }

  const commitsPerYear = new Map();
  const deletionsPerYear = new Map();
  for (const s of stat) {
    const y = yearOf(s.time);
    commitsPerYear.set(y, (commitsPerYear.get(y) || 0) + 1);
    deletionsPerYear.set(y, (deletionsPerYear.get(y) || 0) + s.deletions);
  }

  const layers = [];
  for (let y = firstYear; y <= lastYear; y++) {
    const b = perYear.get(y);
    layers.push({
      year: y,
      lines: b ? Math.round(b.lines * scale) : 0,
      commits: commitsPerYear.get(y) || 0,
      deletions: deletionsPerYear.get(y) || 0,
      topAuthors: b ? topN(b.authors, 3).map(([n, l]) => ({ name: n, lines: Math.round(l * scale) })) : [],
      topFiles: b ? topN(b.files, 3).map(([n, l]) => ({ path: n, lines: Math.round(l * scale) })) : [],
    });
  }
  const totalLines = layers.reduce((a, l) => a + l.lines, 0);

  // Mass extinctions: biggest deletion commits (vendored/generated paths excluded by pathspec above)
  const extinctions = stat
    .filter((s) => s.deletions > 0)
    .sort((a, b) => b.deletions - a.deletions || a.time - b.time)
    .slice(0, 3)
    .map((s) => ({ sha: s.sha, time: s.time, year: yearOf(s.time), author: s.author, subject: s.subject, deletions: s.deletions, files: s.files }));

  // Fossils: rock files only, ranked by lifespan (longest-lived first), then most recent
  const rockFossils = fossils.filter((f) => isRock(f.path, { includeVendor }));
  rockFossils.sort((a, b) => (b.born != null ? b.died - b.born : 0) - (a.born != null ? a.died - a.born : 0) || b.died - a.died);

  const repoName = name || guessName(dir);
  const firstYearLines = layers[0] ? layers[0].lines : 0;

  return {
    version: 1,
    repo: repoName,
    head: { sha: headSha, time: headTime },
    // the time of the dug commit, not the wall clock, so the same commit always gives the same files
    generatedAt: new Date(fix(headSha, headTime) * 1000).toISOString(),
    files: { rock: rockFiles.length, blamed: sampled.length - failed, sampled: sampled.length < rockFiles.length },
    totals: {
      lines: totalLines,
      commits: totalCommits,
      authors: authors.size,
      fossils: rockFossils.length,
      years: lastYear - firstYear + 1,
    },
    bedrock: { ...bedrock, year: yearOf(bedrock.time) },
    layers,
    oldest,
    medianTime,
    theseus: totalLines ? firstYearLines / totalLines : 0,
    fossils: rockFossils,
    extinctions,
  };
}

function trimCands(c) {
  return c.sort((a, b) => a.time - b.time || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line)).slice(0, 400);
}

/** A line counts as a fossil worth showing if it has at least 3 letters or digits. */
export function meaningful(line) {
  return (String(line).match(/[A-Za-z0-9]/g) || []).length >= 3;
}

async function pickOldest(dir, headSha, cands, commits) {
  if (!cands.length) return null;
  const cache = new Map();
  let reads = 0;
  for (const c of cands) {
    let lines = cache.get(c.file);
    if (!lines) {
      if (reads >= 40) break;
      reads++;
      try {
        lines = (await git(dir, ['show', `${headSha}:${c.file}`])).split('\n');
      } catch {
        lines = [];
      }
      cache.set(c.file, lines);
    }
    for (let k = 0; k < c.n; k++) {
      const text = lines[c.line - 1 + k];
      if (text !== undefined && meaningful(text)) {
        const info = commits.get(c.sha) || {};
        return { time: c.time, sha: c.sha, file: c.file, line: c.line + k, author: info.author || '', summary: info.summary || '', text: text.replace(/\t/g, '  ').trim().slice(0, 140) };
      }
    }
  }
  // Fall back to the very first chunk, even if blank.
  const c = cands[0];
  const info = commits.get(c.sha) || {};
  const text = (cache.get(c.file) || [])[c.line - 1] || '';
  return { time: c.time, sha: c.sha, file: c.file, line: c.line, author: info.author || '', summary: info.summary || '', text: text.trim().slice(0, 140) };
}

export function guessName(dir) {
  const abs = path.resolve(dir).replace(/\/\.git\/?$/, '').replace(/\.git$/, '');
  return path.basename(abs);
}
