import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { renderSVG, layout, esc, compact, pickFossils, fossilKind, rng, hashString } from '../src/render.js';
import { renderHTML } from '../src/html.js';
import { analyze } from '../src/analyze.js';
import { sampleRepo } from './helpers.js';

function fakeData(overrides = {}) {
  const layers = [];
  for (let y = 2015; y <= 2024; y++) layers.push({ year: y, lines: (y - 2014) * 100, commits: 10, deletions: 5, topAuthors: [{ name: 'Ada', lines: 50 }], topFiles: [{ path: 'a.js', lines: 50 }] });
  const t = (y) => Date.UTC(y, 5, 1) / 1000;
  return {
    version: 1,
    repo: 'acme/<rocket> & "co"',
    head: { sha: 'f'.repeat(40), time: t(2024) },
    generatedAt: '2024-07-01T00:00:00.000Z',
    files: { rock: 10, blamed: 10, sampled: false },
    totals: { lines: layers.reduce((s, l) => s + l.lines, 0), commits: 100, authors: 7, fossils: 30, years: 10 },
    bedrock: { sha: 'a'.repeat(40), time: t(2015), author: 'Ada <x>', subject: 'init & go', year: 2015 },
    layers,
    oldest: { time: t(2015), sha: 'a'.repeat(40), file: 'src/a.js', line: 3, author: 'Ada', text: 'if (a < b && c > d) {', summary: '' },
    medianTime: t(2021),
    theseus: 100 / 5500,
    fossils: Array.from({ length: 30 }, (_, i) => ({ path: `src/f${i}.${['js', 'py', 'rs', 'md', 'css', 'txt'][i % 6]}`, born: t(2015 + (i % 5)), died: t(2016 + (i % 8)), sha: 'b'.repeat(40), author: 'Bob', subject: 'remove <old> stuff' })),
    extinctions: [{ sha: 'c'.repeat(40), time: t(2019), year: 2019, author: 'Eve', subject: 'nuke "legacy"', deletions: 12345, files: 40 }],
    ...overrides,
  };
}

function assertWellFormed(svg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-xml-'));
  const f = path.join(dir, 'x.svg');
  fs.writeFileSync(f, svg);
  try {
    execFileSync('xmllint', ['--noout', f], { stdio: 'pipe' });
  } catch (e) {
    if (e.code === 'ENOENT') return; // xmllint not installed: skip the strict check
    throw new Error('SVG is not well-formed XML: ' + e.stderr?.toString());
  }
}

test('esc escapes markup and strips invalid XML characters', () => {
  assert.equal(esc('<a href="x">&\'</a>\u0001'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
});

test('compact formats counts', () => {
  assert.equal(compact(950), '950');
  assert.equal(compact(1500), '1.5k');
  assert.equal(compact(25000), '25k');
  assert.equal(compact(1200000), '1.2M');
});

test('layout fills exactly the strata height, newest layer on top', () => {
  const { bands, height } = layout(fakeData());
  assert.equal(bands[0].year, 2024);
  assert.equal(bands[bands.length - 1].year, 2015);
  assert.ok(Math.abs(bands[bands.length - 1].y1 - height) < 1e-6);
  for (const b of bands) assert.ok(b.t >= 5);
  // thicker for more lines
  assert.ok(bands[0].t > bands[bands.length - 1].t);
});

test('renderSVG produces well-formed, escaped, deterministic SVG', () => {
  const d = fakeData();
  const a = renderSVG(d);
  const b = renderSVG(d);
  assert.equal(a, b, 'same input renders the same picture');
  assert.match(a, /^<svg /);
  assert.ok(a.includes('acme/&lt;rocket&gt; &amp; &quot;co&quot;'));
  assert.ok(!a.includes('<rocket>'));
  assert.ok(a.includes('Mass extinction, 2019'));
  assert.ok(a.includes('Oldest living line'));
  assert.ok(a.includes('@keyframes ds-dep'));
  assertWellFormed(a);
  const still = renderSVG(d, { animate: false, theme: 'night' });
  assert.ok(!still.includes('@keyframes'));
  assertWellFormed(still);
});

test('renderSVG handles a one-commit repo and empty fossil lists', () => {
  const t = Date.UTC(2024, 0, 1) / 1000;
  const d = fakeData({
    layers: [{ year: 2024, lines: 3, commits: 1, deletions: 0, topAuthors: [], topFiles: [] }],
    totals: { lines: 3, commits: 1, authors: 1, fossils: 0, years: 1 },
    bedrock: { sha: 'a'.repeat(40), time: t, author: 'Ada', subject: 'init', year: 2024 },
    fossils: [],
    extinctions: [],
    oldest: null,
    theseus: 1,
  });
  const svg = renderSVG(d);
  assertWellFormed(svg);
  assert.ok(svg.includes('Ship of Theseus'));
});

test('pickFossils spreads fossils over layers and respects the limit', () => {
  const d = fakeData();
  const { bands } = layout(d);
  const picked = pickFossils(d.fossils, bands, 12);
  assert.equal(picked.length, 12);
  const years = new Set(picked.map((f) => new Date(f.died * 1000).getUTCFullYear()));
  assert.ok(years.size >= 6, `expected fossils in many layers, got ${[...years]}`);
  assert.equal(pickFossils(d.fossils, bands, 1000).length, 30);
});

test('fossilKind maps languages to fossils', () => {
  assert.equal(fossilKind('a/b.tsx'), 'ammonite');
  assert.equal(fossilKind('x.py'), 'trilobite');
  assert.equal(fossilKind('main.rs'), 'bone');
  assert.equal(fossilKind('README'), 'fern');
  assert.equal(fossilKind('s.scss'), 'shell');
  assert.equal(fossilKind('Makefile'), 'fish');
});

test('rng is seeded', () => {
  const a = rng(hashString('x'));
  const b = rng(hashString('x'));
  assert.equal(a(), b());
});

test('renderHTML embeds the SVG and has no external requests', async () => {
  const data = await analyze(sampleRepo(), { name: 'demo' });
  const svg = renderSVG(data);
  assertWellFormed(svg);
  const html = renderHTML(data, svg);
  assert.ok(html.includes(svg));
  assert.ok(!/<(script|link|img)[^>]+(src|href)=["']https?:/i.test(html), 'no external assets');
  assert.ok(html.includes('Copy README embed'));
});

test('renderHTML cannot be broken out of by a hostile repo name', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const html = renderHTML(fakeData({ repo: 'x</script><script>alert(1)</script>' }), svg);
  const scripts = html.match(/<script>/g) || [];
  assert.equal(scripts.length, 1);
  assert.ok(!html.includes('</script><script>alert'));
});

test('a thin layer under 1% that still gets a label keeps the SVG well-formed', () => {
  const t = (y) => Date.UTC(y, 5, 1) / 1000;
  // 21 layers like jQuery: one with 0.95% of the lines is thick enough to get a label
  const layers = Array.from({ length: 21 }, (_, i) => ({ year: 2000 + i, lines: i === 0 ? 95 : 9905 / 20, commits: 1, deletions: 0, topAuthors: [], topFiles: [] }));
  const d = fakeData({ layers, totals: { lines: 10000, commits: 2, authors: 1, fossils: 0, years: 21 }, bedrock: { sha: 'a'.repeat(40), time: t(2000), author: 'A', subject: 's', year: 2000 } });
  const svg = renderSVG(d);
  assert.ok(svg.includes('&lt;1%'), 'the <1% label is escaped');
  assert.ok(!/>\s*<[^a-zA-Z/!?]/.test(svg), 'no raw < inside text');
  assertWellFormed(svg);
});

test('hand-edited JSON cannot inject markup through numeric fields', () => {
  const evil = '2019</text><script>alert(1)</script>';
  const d = fakeData();
  d.layers[0].year = evil;
  d.totals.years = evil;
  d.bedrock.year = evil;
  d.theseus = '<img src=x onerror=alert(1)>';
  const svg = renderSVG(d);
  const html = renderHTML(d, svg);
  for (const out of [svg, html]) {
    assert.ok(!out.includes('<script>alert'), 'no injected script');
    assert.ok(!out.includes('onerror=alert'), 'no injected handler');
  }
  assertWellFormed(svg);
});
