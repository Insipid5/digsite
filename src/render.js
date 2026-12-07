// Renders analysis data as a geological cross-section SVG. Pure string output, no dependencies.

const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const str = (v) => (v == null ? '' : String(v));
const int = (v, d = 0) => Math.round(num(v, d));
// times in seconds, kept between 1970 and 2100 so date formatting can never throw
const time = (v, d = 0) => Math.min(4102444800, Math.max(0, int(v, d)));

/**
 * Coerce an analysis object (possibly a hand-edited digsite.json) into the exact shape the
 * renderers expect: numbers are numbers, strings are strings. Nothing from the input reaches
 * the output unescaped, whatever the file contains.
 */
export function normalizeData(d) {
  if (!d || typeof d !== 'object') throw new Error('not a digsite analysis');
  const arr = (a) => (Array.isArray(a) ? a : []);
  const who = (a) => arr(a).map((x) => ({ name: str(x && x.name), path: str(x && x.path), lines: int(x && x.lines) }));
  return {
    version: 1,
    repo: str(d.repo),
    head: { sha: str(d.head && d.head.sha), time: time(d.head && d.head.time) },
    generatedAt: Number.isFinite(Date.parse(d.generatedAt)) ? new Date(Date.parse(d.generatedAt)).toISOString() : new Date(0).toISOString(),
    files: { rock: int(d.files && d.files.rock), blamed: int(d.files && d.files.blamed), sampled: !!(d.files && d.files.sampled) },
    totals: {
      lines: int(d.totals && d.totals.lines),
      commits: int(d.totals && d.totals.commits),
      authors: int(d.totals && d.totals.authors),
      fossils: int(d.totals && d.totals.fossils),
      years: int(d.totals && d.totals.years, 1),
    },
    bedrock: { sha: str(d.bedrock && d.bedrock.sha), time: time(d.bedrock && d.bedrock.time), author: str(d.bedrock && d.bedrock.author), subject: str(d.bedrock && d.bedrock.subject), year: int(d.bedrock && d.bedrock.year, 1970) },
    layers: arr(d.layers).slice(0, 200).map((l) => ({
      year: int(l && l.year, 1970),
      lines: Math.max(0, int(l && l.lines)),
      commits: int(l && l.commits),
      deletions: int(l && l.deletions),
      topAuthors: who(l && l.topAuthors),
      topFiles: who(l && l.topFiles),
    })),
    oldest:
      d.oldest && typeof d.oldest === 'object'
        ? { time: time(d.oldest.time), sha: str(d.oldest.sha), file: str(d.oldest.file), line: int(d.oldest.line), author: str(d.oldest.author), summary: str(d.oldest.summary), text: str(d.oldest.text) }
        : null,
    medianTime: time(d.medianTime),
    theseus: Math.min(1, Math.max(0, num(d.theseus))),
    fossils: arr(d.fossils).slice(0, 50000).map((f) => ({ path: str(f && f.path), born: f && f.born != null ? time(f.born) : null, died: time(f && f.died), sha: str(f && f.sha), author: str(f && f.author), subject: str(f && f.subject) })),
    extinctions: arr(d.extinctions).slice(0, 10).map((e) => ({ sha: str(e && e.sha), time: time(e && e.time), year: int(e && e.year), author: str(e && e.author), subject: str(e && e.subject), deletions: int(e && e.deletions), files: int(e && e.files) })),
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    // strip characters that are invalid in XML 1.0
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
}

export function fmtInt(n) {
  return Math.round(n).toLocaleString('en-US');
}

export function compact(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n));
}

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
function ramp(stops, t) {
  t = Math.max(0, Math.min(1, t));
  const x = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}

export const THEMES = {
  earth: {
    sky: ['#f3dcb2', '#f7ead2', '#cfe0e3'],
    sun: '#f4b860',
    hills: '#9db08a',
    grass: '#6f8f4e',
    rock: ['#e2c08a', '#cf9d62', '#b87c4f', '#9a6444', '#7d5340', '#614439', '#4a3732', '#352a28'],
    unconformity: '#8d8478',
    bedrock: '#2a2221',
    ink: '#2b211c',
    paper: '#fbf5ea',
    footer: '#1f1917',
    footerInk: '#f3e9d8',
    bone: '#f1e6cc',
    boneInk: '#4a3626',
    amber: '#ffb238',
    danger: '#c2402f',
  },
  night: {
    sky: ['#0d1326', '#18203a', '#2b2c4a'],
    sun: '#f1efe6',
    hills: '#243043',
    grass: '#3c5a4a',
    rock: ['#6d7fa8', '#5f6f9a', '#5a5f92', '#544f86', '#4a4374', '#3e3a5f', '#30304a', '#232436'],
    unconformity: '#6f6a80',
    bedrock: '#121320',
    ink: '#e9e6f5',
    paper: '#151827',
    footer: '#0b0d17',
    footerInk: '#e8e6f2',
    bone: '#d9e3ff',
    boneInk: '#1b2240',
    amber: '#ffcf5a',
    danger: '#ff6b5b',
  },
};

// ---------- fossil icons (viewBox 0 0 40 40) ----------
function ammonitePath() {
  const pts = [];
  const turns = 3.2;
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const ang = t * turns * Math.PI * 2;
    const r = 1.2 + t * 16.5;
    pts.push([20 + r * Math.cos(ang), 20 + r * Math.sin(ang)]);
  }
  let ribs = '';
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2;
    const r1 = 12.5;
    const r2 = 17.8;
    ribs += `M${(20 + r1 * Math.cos(ang)).toFixed(1)} ${(20 + r1 * Math.sin(ang)).toFixed(1)}L${(20 + r2 * Math.cos(ang)).toFixed(1)} ${(20 + r2 * Math.sin(ang)).toFixed(1)}`;
  }
  return { spiral: 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'), ribs };
}

export function fossilDefs(th) {
  const a = ammonitePath();
  const sw = (w) => `stroke="${th.boneInk}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  const s = sw(1.3);
  return `
<symbol id="f-ammonite" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18.4" fill="${th.bone}" ${s}/><path d="${a.ribs}" fill="none" ${sw(0.8)}/><path d="${a.spiral}" fill="none" ${s}/></symbol>
<symbol id="f-trilobite" viewBox="0 0 40 40"><path d="M20 3C10 3 6 9 6 14c0 3 1 5 3 6l2 14c1 3 5 4 9 4s8-1 9-4l2-14c2-1 3-3 3-6 0-5-4-11-14-11z" fill="${th.bone}" ${s}/><path d="M15 14c0-4 2-7 5-7s5 3 5 7v20M15 14v20M9 20h22M10 24h20M11 28h18M12 32h16" fill="none" ${sw(0.9)}/><circle cx="14" cy="11" r="1.4" fill="${th.boneInk}"/><circle cx="26" cy="11" r="1.4" fill="${th.boneInk}"/></symbol>
<symbol id="f-bone" viewBox="0 0 40 40"><path d="M9 6a4 4 0 0 1 6 3l14 14a4 4 0 0 1 3 6 4 4 0 0 1-4 5 4 4 0 0 1-6-3L8 17a4 4 0 0 1-3-6 4 4 0 0 1 4-5z" fill="${th.bone}" ${s}/><path d="M14 15l11 11" fill="none" ${sw(0.7)} opacity=".6"/></symbol>
<symbol id="f-fern" viewBox="0 0 40 40"><path d="M20 38C20 26 21 14 25 3" fill="none" ${sw(1.6)}/>${[0, 1, 2, 3, 4, 5, 6]
    .map((i) => {
      const y = 33 - i * 4.4;
      const x = 20 + i * 0.7;
      const w = 11 - i * 1.2;
      return `<path d="M${x} ${y}q${-w * 0.6} ${-1} ${-w} ${-4} q${w * 0.5} ${-0.5} ${w} ${2.5}z" fill="${th.bone}" ${sw(0.9)}/><path d="M${x} ${y}q${w * 0.6} ${-2} ${w} ${-5.5} q${-w * 0.6} ${0} ${-w} ${3.5}z" fill="${th.bone}" ${sw(0.9)}/>`;
    })
    .join('')}</symbol>
<symbol id="f-shell" viewBox="0 0 40 40"><path d="M20 36L4 16C6 8 13 4 20 4s14 4 16 12z" fill="${th.bone}" ${s}/>${[-12, -8, -4, 0, 4, 8, 12]
    .map((dx) => `<path d="M20 35L${20 + dx * 1.25} ${6 + Math.abs(dx) * 0.55}" fill="none" ${sw(0.8)}/>`)
    .join('')}<path d="M15 36h10l-2 3h-6z" fill="${th.bone}" ${s}/></symbol>
<symbol id="f-fish" viewBox="0 0 40 40"><path d="M3 20c4-7 12-10 20-8 3 1 6 3 8 5 2-3 4-5 7-6-1 4-1 9 0 13-3-1-5-3-7-6-2 2-5 4-8 5-8 2-16-1-20-8z" fill="${th.bone}" ${s}/><path d="M9 20h22" fill="none" ${sw(1.4)}/>${[13, 16.5, 20, 23.5, 27]
    .map((x) => `<path d="M${x} 14.5q1.2 5.5 0 11" fill="none" ${sw(0.9)}/>`)
    .join('')}<circle cx="7.5" cy="18.4" r="1.1" fill="${th.boneInk}"/></symbol>`;
}

export const FOSSIL_KINDS = [
  { id: 'ammonite', label: 'JavaScript / TypeScript', re: /\.(m?[jt]sx?|cjs|vue|svelte|astro|coffee)$/i },
  { id: 'trilobite', label: 'Python / Ruby / PHP', re: /\.(py|pyi|pyx|rb|erb|php|pl|pm|lua|r)$/i },
  { id: 'bone', label: 'C / C++ / Rust / Go / JVM', re: /\.(c|h|cc|cpp|cxx|hpp|hh|rs|go|java|kt|kts|scala|swift|m|mm|cs|fs|zig|d|hs|ml|ex|exs|erl|clj|dart|nim|v)$/i },
  { id: 'fern', label: 'Docs & text', re: /(\.(md|mdx|rst|txt|adoc|tex|org)$)|(^|\/)(readme|changelog|license|authors|contributing)[^/]*$/i },
  { id: 'shell', label: 'Styles & markup', re: /\.(css|scss|sass|less|styl|html?|xml|xsl|ejs|hbs|pug|jsx?\.snap)$/i },
  { id: 'fish', label: 'Everything else', re: /./ },
];

export function fossilKind(path) {
  for (const k of FOSSIL_KINDS) if (k.re.test(path)) return k.id;
  return 'fish';
}

// ---------- geometry ----------
function makeNoise(r) {
  const waves = [];
  for (let i = 0; i < 4; i++) waves.push({ f: (0.004 + r() * 0.012) * (i + 1), p: r() * Math.PI * 2, a: 1 / (i + 1) });
  const norm = waves.reduce((s, w) => s + w.a, 0);
  return (x) => waves.reduce((s, w) => s + w.a * Math.sin(x * w.f + w.p), 0) / norm;
}

function polyline(points) {
  return points.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
}

/**
 * Lay out the strata. Returns layout object used by renderers and tests.
 */
export function layout(data, { width = 1200, strataHeight } = {}) {
  const layers = data.layers.slice().reverse(); // top = newest
  const n = layers.length;
  const H = strataHeight ?? Math.max(640, Math.min(1100, 520 + n * 22));
  const minT = n > 40 ? 5 : n > 25 ? 8 : 12;
  const total = layers.reduce((s, l) => s + l.lines, 0);
  const free = Math.max(0, H - n * minT);
  const thick = layers.map((l) => minT + (total ? (l.lines / total) * free : free / Math.max(1, n)));
  // normalize to exactly H
  const sum = thick.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < n; i++) thick[i] = (thick[i] * H) / sum;
  let y = 0;
  const bands = layers.map((l, i) => {
    const b = { ...l, y0: y, y1: y + thick[i], t: thick[i] };
    y += thick[i];
    return b;
  });
  return { bands, height: H, width };
}

/**
 * Render the SVG. Options: theme, width, animate, maxFossils, credit
 */
export function renderSVG(data, opts = {}) {
  data = normalizeData(data);
  const th = THEMES[opts.theme] || THEMES.earth;
  const W = opts.width || 1200;
  const animate = opts.animate !== false;
  const maxFossils = opts.maxFossils ?? 64;
  const r = rng(hashString(data.repo + '|' + (opts.seed ?? '')));
  const X0 = 150; // left ruler
  const X1 = W;
  const SKY = 250;
  const { bands, height: HS } = layout(data, { width: W });
  const BED = 64;
  const FOOT = 250;
  const H = SKY + HS + BED + FOOT;
  const top = SKY; // strata start

  // boundaries: k = 0..n (0 = surface, n = bedrock contact)
  const n = bands.length;
  const step = 12;
  const xs = [];
  for (let x = X0 - 2; x <= X1 + 2; x += step) xs.push(x);
  if (xs[xs.length - 1] < X1 + 2) xs.push(X1 + 2);
  const boundaries = [];
  for (let k = 0; k <= n; k++) {
    const base = top + (k === 0 ? 0 : bands[k - 1].y1);
    const above = k > 0 ? bands[k - 1].t : 40;
    const below = k < n ? bands[k].t : 40;
    const amp = k === 0 ? 6 : Math.min(9, 0.32 * Math.min(above, below));
    const noise = makeNoise(r);
    boundaries.push(xs.map((x) => [x, base + amp * noise(x)]));
  }
  const yAt = (k, x) => {
    const pts = boundaries[k];
    const i = Math.max(0, Math.min(pts.length - 2, Math.floor((x - xs[0]) / step)));
    const [xa, ya] = pts[i];
    const [xb, yb] = pts[i + 1];
    const t = (x - xa) / (xb - xa || 1);
    return ya + (yb - ya) * t;
  };

  const totalLines = data.totals.lines || 0;
  const out = [];
  const push = (s) => out.push(s);

  push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="ds-title ds-desc" font-family="ui-sans-serif, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">`);
  push(`<title id="ds-title">${esc(data.repo)}: a geological cross-section of its git history</title>`);
  push(
    `<desc id="ds-desc">${esc(
      `${data.totals.years} layers of code, one per year. ${fmtInt(totalLines)} living lines, ${fmtInt(data.totals.commits)} commits, ${fmtInt(data.totals.fossils)} fossil files.`
    )}</desc>`
  );
  push('<defs>');
  push(`<linearGradient id="ds-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${th.sky[2]}"/><stop offset=".65" stop-color="${th.sky[1]}"/><stop offset="1" stop-color="${th.sky[0]}"/></linearGradient>`);
  push(`<radialGradient id="ds-amber" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff4c2"/><stop offset=".45" stop-color="${th.amber}"/><stop offset="1" stop-color="#b8650f"/></radialGradient>`);
  push(`<radialGradient id="ds-glow"><stop offset="0" stop-color="${th.amber}" stop-opacity=".75"/><stop offset="1" stop-color="${th.amber}" stop-opacity="0"/></radialGradient>`);
  push(`<linearGradient id="ds-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>`);
  push(fossilDefs(th));
  push('</defs>');
  if (animate) {
    push(`<style>
.ds-ly{animation:ds-dep .8s cubic-bezier(.2,.8,.2,1) both}
.ds-fo{animation:ds-pop .55s cubic-bezier(.2,1.4,.4,1) both;transform-box:fill-box;transform-origin:center}
.ds-in{animation:ds-fade .8s ease-out both}
.ds-glow{animation:ds-pulse 2.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes ds-dep{from{opacity:0;transform:translateY(-26px)}to{opacity:1;transform:none}}
@keyframes ds-pop{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:none}}
@keyframes ds-fade{from{opacity:0}to{opacity:1}}
@keyframes ds-pulse{0%,100%{opacity:.55;transform:scale(.9)}50%{opacity:1;transform:scale(1.1)}}
@media (prefers-reduced-motion:reduce){.ds-ly,.ds-fo,.ds-in,.ds-glow{animation:none}}
</style>`);
  }

  // ---------- sky ----------
  push(`<rect width="${W}" height="${top + 40}" fill="url(#ds-sky)"/>`);
  const sunX = W - 210 - r() * 120;
  push(`<circle cx="${sunX.toFixed(0)}" cy="${(top - 150).toFixed(0)}" r="34" fill="${th.sun}" opacity=".9"/>`);
  for (let i = 0; i < 3; i++) {
    const cx = 380 + r() * (W - 640);
    const cy = 148 + r() * 26;
    const k = 0.7 + r() * 0.6;
    push(`<g opacity="${th === THEMES.night ? '.12' : '.55'}" fill="#ffffff"><ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${(46 * k).toFixed(0)}" ry="${(13 * k).toFixed(0)}"/><ellipse cx="${(cx + 22 * k).toFixed(0)}" cy="${(cy - 9 * k).toFixed(0)}" rx="${(26 * k).toFixed(0)}" ry="${(13 * k).toFixed(0)}"/></g>`);
  }
  if (th === THEMES.night) {
    let st = '';
    for (let i = 0; i < 70; i++) st += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * (top - 70)).toFixed(0)}" r="${(0.5 + r() * 1.2).toFixed(1)}"/>`;
    push(`<g fill="#ffffff" opacity=".7">${st}</g>`);
  }
  // distant hills
  const hillNoise = makeNoise(r);
  const hill = [[0, top]];
  for (let x = 0; x <= W; x += 16) hill.push([x, top - 38 - 22 * hillNoise(x * 0.6)]);
  hill.push([W, top]);
  push(`<path d="${polyline(hill)}Z" fill="${th.hills}" opacity=".55"/>`);
  // pines
  for (let i = 0; i < 9; i++) {
    const px = X0 + 20 + r() * (W - X0 - 60);
    if (Math.abs(px - (W - 120)) < 90) continue;
    const ph = 18 + r() * 26;
    const py = top + 2;
    push(`<path d="M${px.toFixed(1)} ${(py - ph).toFixed(1)}l${(ph * 0.32).toFixed(1)} ${ph.toFixed(1)}h${(-ph * 0.64).toFixed(1)}z" fill="${th.grass}" opacity=".8"/>`);
  }
  // title
  push(`<g class="${animate ? 'ds-in' : ''}">`);
  push(`<text x="40" y="74" font-family="ui-serif, Georgia, 'Times New Roman', serif" font-size="44" font-weight="700" fill="${th.ink}">${esc(data.repo)}</text>`);
  const span = `${data.bedrock.year}–${data.layers.length ? data.layers[data.layers.length - 1].year : data.bedrock.year}`;
  push(
    `<text x="42" y="108" font-size="17" fill="${th.ink}" opacity=".78">A core sample of ${esc(data.totals.years)} year${data.totals.years === 1 ? '' : 's'} of history (${esc(span)}) · ${fmtInt(totalLines)} living lines · ${fmtInt(data.totals.commits)} commits · ${fmtInt(data.totals.authors)} diggers</text>`
  );
  push(`</g>`);

  // excavator flag at HEAD
  const fx = W - 120;
  const fy = yAt(0, fx) - 2;
  push(`<g class="${animate ? 'ds-in' : ''}"><path d="M${fx} ${fy}v-54" stroke="${th.ink}" stroke-width="2.5"/><path d="M${fx} ${fy - 54}l38 9-38 9z" fill="${th.danger}"/><text x="${fx - 8}" y="${fy - 62}" font-size="12" text-anchor="end" fill="${th.ink}" opacity=".8">HEAD · ${esc(data.head.sha.slice(0, 7))}</text></g>`);

  // ---------- strata ----------
  // the open pit the layers settle into (visible only while they animate in)
  push(`<rect x="${X0 - 2}" y="${top - 10}" width="${X1 - X0 + 4}" height="${HS + 20}" fill="${mix(th.sky[0], th.rock[0], 0.35)}"/>`);
  const nLayers = n;
  const shades = bands.map((b, i) => {
    const depth = nLayers > 1 ? i / (nLayers - 1) : 0;
    let c = ramp(th.rock, depth);
    if (i % 2 === 1) c = mix(c, '#ffffff', 0.06);
    if (b.lines === 0) c = mix(c, th.unconformity, 0.7);
    return c;
  });
  const delay = (i) => (0.15 + (nLayers - 1 - i) * Math.min(0.18, 2.6 / Math.max(1, nLayers))).toFixed(2);

  bands.forEach((b, i) => {
    const pct = totalLines ? (b.lines / totalLines) * 100 : 0;
    const topPts = boundaries[i];
    const botPts = boundaries[i + 1].slice().reverse();
    const d = polyline(topPts) + polyline(botPts).replace(/^M/, 'L') + 'Z';
    const tip = `${b.year} · ${fmtInt(b.lines)} living lines (${pct.toFixed(pct < 1 ? 1 : 0)}%) · ${fmtInt(b.commits)} commits${b.topAuthors[0] ? ` · top digger: ${b.topAuthors[0].name}` : ''}${b.topFiles[0] ? ` · thickest file: ${b.topFiles[0].path}` : ''}`;
    push(`<g class="${animate ? 'ds-ly' : ''}" style="${animate ? `animation-delay:${delay(i)}s` : ''}" data-tip="${esc(tip)}" data-year="${esc(b.year)}">`);
    push(`<title>${esc(tip)}</title>`);
    push(`<path d="${d}" fill="${shades[i]}"/>`);
    // texture: grains & laminae
    const area = (X1 - X0) * b.t;
    const grains = Math.min(140, Math.floor(area / 2200));
    const dark = mix(shades[i], '#000000', 0.35);
    const light = mix(shades[i], '#ffffff', 0.35);
    let g = '';
    for (let k = 0; k < grains; k++) {
      const x = X0 + r() * (X1 - X0);
      const ya = yAt(i, x) + 3;
      const yb = yAt(i + 1, x) - 3;
      if (yb - ya < 3) continue;
      const y = ya + r() * (yb - ya);
      const rr = 0.8 + r() * (b.t > 40 ? 3.2 : 1.6);
      g += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rr.toFixed(1)}" ry="${(rr * (0.55 + r() * 0.4)).toFixed(1)}" fill="${r() < 0.7 ? dark : light}" opacity="${(0.25 + r() * 0.3).toFixed(2)}"/>`;
    }
    push(g);
    if (b.t > 26) {
      const lam = Math.min(3, Math.floor(b.t / 26));
      for (let k = 1; k <= lam; k++) {
        const f = k / (lam + 1);
        const pts = xs.map((x, j) => [x, boundaries[i][j][1] * (1 - f) + boundaries[i + 1][j][1] * f]);
        push(`<path d="${polyline(pts)}" fill="none" stroke="${dark}" stroke-width=".8" stroke-dasharray="${(6 + r() * 30).toFixed(0)} ${(4 + r() * 12).toFixed(0)}" opacity=".35"/>`);
      }
    }
    if (b.lines === 0) {
      const mid = xs.map((x, j) => [x, (boundaries[i][j][1] + boundaries[i + 1][j][1]) / 2]);
      push(`<path d="${polyline(mid)}" fill="none" stroke="${th.ink}" stroke-width="1" stroke-dasharray="2 4" opacity=".45"/>`);
    }
    // right side percentage
    if (b.t >= 18 && b.lines > 0) {
      const ty = (yAt(i, X1 - 40) + yAt(i + 1, X1 - 40)) / 2 + 5;
      push(`<text x="${X1 - 16}" y="${ty.toFixed(1)}" text-anchor="end" font-size="${b.t > 40 ? 15 : 12}" font-weight="600" fill="#fff" opacity=".72">${pct < 1 ? '&lt;1' : pct.toFixed(0)}%</text>`);
    }
    push('</g>');
  });

  // depth shading + surface grass
  push(`<path d="${polyline(boundaries[0])}L${X1 + 2} ${top + HS}L${X0 - 2} ${top + HS}Z" fill="url(#ds-shade)" pointer-events="none"/>`);
  const grass = boundaries[0];
  push(`<path d="${polyline(grass)}" fill="none" stroke="${th.grass}" stroke-width="7" stroke-linecap="round"/>`);
  let tufts = '';
  for (let x = X0; x < X1; x += 9 + r() * 14) {
    const y = yAt(0, x) - 2;
    tufts += `M${x.toFixed(1)} ${y.toFixed(1)}l${(-2 + r() * 4).toFixed(1)} ${(-4 - r() * 7).toFixed(1)}`;
  }
  push(`<path d="${tufts}" stroke="${th.grass}" stroke-width="2" stroke-linecap="round" fill="none"/>`);

  // left ruler
  push(`<g class="${animate ? 'ds-in' : ''}" font-variant-numeric="tabular-nums">`);
  push(`<rect x="0" y="${top - 6}" width="${X0 - 2}" height="${HS + BED + 12}" fill="${th.paper}"/>`);
  push(`<path d="M${X0 - 14} ${top}V${top + HS + BED}" stroke="${th.ink}" stroke-width="1.5" opacity=".6"/>`);
  let lastBottom = top - 4;
  bands.forEach((b, i) => {
    const yb = top + b.y1;
    push(`<path d="M${X0 - 22} ${yb.toFixed(1)}h12" stroke="${th.ink}" stroke-width="1" opacity=".5"/>`);
    const big = b.t >= 34;
    const h = big ? 34 : 13;
    const cy = top + (b.y0 + b.y1) / 2;
    const y0 = Math.max(cy - h / 2, lastBottom + 3);
    if (y0 + h > top + b.y1 + 6) return; // no room: skip this label (tooltip still has it)
    if (big) {
      push(`<text x="${X0 - 28}" y="${(y0 + 15).toFixed(1)}" text-anchor="end" font-size="18" font-weight="700" fill="${th.ink}">${esc(b.year)}</text>`);
      push(`<text x="${X0 - 28}" y="${(y0 + 31).toFixed(1)}" text-anchor="end" font-size="11.5" fill="${th.ink}" opacity=".65">${b.lines ? compact(b.lines) + (b.lines === 1 ? ' line' : ' lines') : 'no survivors'}</text>`);
    } else {
      push(`<text x="${X0 - 28}" y="${(y0 + 11).toFixed(1)}" text-anchor="end" font-size="12" font-weight="700" fill="${th.ink}">${esc(b.year)}</text>`);
    }
    lastBottom = y0 + h;
  });
  push(`<text x="${X0 - 28}" y="${top + HS + BED / 2 + 5}" text-anchor="end" font-size="12" font-weight="700" fill="${th.ink}" opacity=".8">bedrock</text>`);
  push(`<text x="18" y="${top - 12}" font-size="10.5" letter-spacing="1.5" fill="${th.ink}" opacity=".6">YEAR WRITTEN</text>`);
  push('</g>');

  // bedrock
  const bedTop = boundaries[n].map((p) => p.slice());
  push(`<path d="${polyline(bedTop)}L${X1 + 2} ${top + HS + BED}L${X0 - 2} ${top + HS + BED}Z" fill="${th.bedrock}"/>`);
  push(
    `<text x="${X0 + 16}" y="${top + HS + BED / 2 + 9}" font-size="13" fill="${th.footerInk}" opacity=".85" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">initial commit ${esc(data.bedrock.sha.slice(0, 7))} · ${esc(new Date(data.bedrock.time * 1000).toISOString().slice(0, 10))} · ${esc(trunc(data.bedrock.author, 28))} · “${esc(trunc(data.bedrock.subject, 48))}”</text>`
  );

  // ---------- mass extinctions (positions first, so fossils avoid them) ----------
  const byYear = new Map(bands.map((b, i) => [b.year, i]));
  const placed = [];
  const marks = [];
  data.extinctions.slice(0, 1).forEach((e, k) => {
    const i = byYear.get(e.year);
    if (i === undefined) return;
    const x = X0 + 120 + r() * 220;
    const y = (yAt(i, x) + yAt(i + 1, x)) / 2;
    marks.push({ ...e, x, y, n: k + 2 });
    for (let dx = -70; dx <= 95; dx += 22) placed.push({ x: x + dx, y, s: 16 });
  });

  // ---------- fossils ----------
  const fossilDelayBase = Number(delay(0)) + 0.6;
  let fossilsDrawn = 0;
  const legendKinds = new Set();
  for (const f of pickFossils(data.fossils, bands, maxFossils * 2)) {
    if (fossilsDrawn >= maxFossils) break;
    const yr = new Date(f.died * 1000).getUTCFullYear();
    const i = byYear.get(yr);
    if (i === undefined) continue;
    const b = bands[i];
    const life = f.born != null ? (f.died - f.born) / (365.25 * 86400) : 0;
    let size = 20 + Math.min(1, life / 5) * 20;
    size = Math.min(size, b.t - 6);
    if (size < 12) continue;
    let pos = null;
    for (let tries = 0; tries < 16 && !pos; tries++) {
      const x = X0 + 20 + r() * (X1 - X0 - 100);
      const ya = yAt(i, x) + size / 2 + 2;
      const yb = yAt(i + 1, x) - size / 2 - 2;
      if (yb < ya) continue;
      const y = ya + r() * (yb - ya);
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > (p.s + size) * 0.62)) pos = { x, y, s: size };
    }
    if (!pos) continue;
    placed.push(pos);
    const kind = fossilKind(f.path);
    legendKinds.add(kind);
    const rot = (r() * 360).toFixed(0);
    const lived = f.born != null ? `${fmtDate(f.born)} → ${fmtDate(f.died)} (${life >= 1 ? life.toFixed(1) + ' years' : Math.max(1, Math.round(life * 365.25)) + ' days'})` : `died ${fmtDate(f.died)}`;
    const tip = `Fossil: ${f.path} · ${lived} · removed in ${f.sha.slice(0, 7)} by ${f.author}: “${trunc(f.subject, 70)}”`;
    push(
      `<g class="${animate ? 'ds-fo' : ''}" style="${animate ? `animation-delay:${(fossilDelayBase + fossilsDrawn * 0.045).toFixed(2)}s` : ''}" data-tip="${esc(tip)}"><title>${esc(tip)}</title><use href="#f-${kind}" x="${(pos.x - size / 2).toFixed(1)}" y="${(pos.y - size / 2).toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" transform="rotate(${rot} ${pos.x.toFixed(1)} ${pos.y.toFixed(1)})" opacity=".92"/></g>`
    );
    fossilsDrawn++;
  }

  marks.forEach((m) => {
    const tip = `Mass extinction: ${fmtInt(m.deletions)} lines deleted in ${m.sha.slice(0, 7)} by ${m.author}: “${trunc(m.subject, 70)}”`;
    let zig = `M${(m.x - 70).toFixed(1)} ${m.y.toFixed(1)}`;
    for (let k = 1; k <= 14; k++) zig += `L${(m.x - 70 + k * 10).toFixed(1)} ${(m.y + (k % 2 ? -4 : 4)).toFixed(1)}`;
    push(
      `<g class="${animate ? 'ds-fo' : ''}" style="${animate ? `animation-delay:${(fossilDelayBase + 0.4 + m.n * 0.2).toFixed(2)}s` : ''}" data-tip="${esc(tip)}"><title>${esc(tip)}</title><path d="${zig}" fill="none" stroke="${th.danger}" stroke-width="2.4" stroke-linejoin="round"/>${badge(m.x + 82, m.y, m.n, th.danger, '#fff')}</g>`
    );
  });

  // ---------- type fossil (oldest living line) ----------
  let amber = null;
  if (data.oldest) {
    const yr = new Date(data.oldest.time * 1000).getUTCFullYear();
    const i = byYear.get(yr);
    if (i !== undefined) {
      let best = null;
      for (let tries = 0; tries < 30; tries++) {
        const x = X0 + 60 + r() * (X1 - X0 - 160);
        const ya = yAt(i, x);
        const yb = yAt(i + 1, x);
        const y = (ya + yb) / 2;
        const clear = placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.s / 2 + 22) && marks.every((m) => Math.abs(m.y - y) > 16 || Math.abs(m.x - x) > 110);
        if (clear || !best) best = { x, y, t: yb - ya };
        if (clear) break;
      }
      amber = best;
      const s = Math.max(7, Math.min(13, amber.t / 2 - 1));
      const tip = `Oldest living line: ${data.oldest.file}:${data.oldest.line} · written ${fmtDate(data.oldest.time)} by ${data.oldest.author}`;
      push(
        `<g data-tip="${esc(tip)}" class="${animate ? 'ds-fo' : ''}" style="${animate ? `animation-delay:${(fossilDelayBase + 0.3).toFixed(2)}s` : ''}"><title>${esc(tip)}</title><circle class="${animate ? 'ds-glow' : ''}" cx="${amber.x.toFixed(1)}" cy="${amber.y.toFixed(1)}" r="${(s * 2.6).toFixed(1)}" fill="url(#ds-glow)"/><path d="M${amber.x.toFixed(1)} ${(amber.y - s).toFixed(1)}c${(s * 0.9).toFixed(1)} ${(s * 0.7).toFixed(1)} ${(s * 0.9).toFixed(1)} ${(s * 1.7).toFixed(1)} 0 ${(s * 2).toFixed(1)}c${(-s * 0.9).toFixed(1)} ${(-s * 0.3).toFixed(1)} ${(-s * 0.9).toFixed(1)} ${(-s * 1.3).toFixed(1)} 0 ${(-s * 2).toFixed(1)}z" fill="url(#ds-amber)" stroke="#7a3f06" stroke-width="1"/>${badge(amber.x + s + 16, amber.y, 1, th.amber, '#3a2004')}</g>`
      );
    }
  }

  // ---------- footer: field notes ----------
  const fy0 = top + HS + BED;
  push(`<rect x="0" y="${fy0}" width="${W}" height="${FOOT}" fill="${th.footer}"/>`);
  push(`<g class="${animate ? 'ds-in' : ''}" style="${animate ? `animation-delay:${(fossilDelayBase + 0.8).toFixed(2)}s` : ''}">`);
  push(`<text x="40" y="${fy0 + 38}" font-size="12" letter-spacing="2" fill="${th.footerInk}" opacity=".6">FIELD NOTES</text>`);
  const cardW = (W - 80 - 2 * 24) / 3;
  const cards = [];
  if (data.oldest) {
    cards.push({
      n: 1,
      color: th.amber,
      ink: '#3a2004',
      title: 'Oldest living line',
      lines: [`${trunc(data.oldest.file, 34)}:${data.oldest.line}`, `written ${fmtDate(data.oldest.time)} by ${trunc(data.oldest.author, 22)}`],
      code: data.oldest.text || '(blank line)',
    });
  }
  const ext = data.extinctions[0];
  if (ext && marks.length) {
    cards.push({
      n: 2,
      color: th.danger,
      ink: '#fff',
      title: `Mass extinction, ${ext.year}`,
      lines: [`${fmtInt(ext.deletions)} lines deleted in one commit`, `${ext.sha.slice(0, 7)} by ${trunc(ext.author, 24)}`],
      code: trunc(ext.subject, 46),
    });
  }
  const pct = (data.theseus * 100).toFixed(data.theseus < 0.01 && data.theseus > 0 ? 2 : 1);
  cards.push({
    n: null,
    title: 'Ship of Theseus',
    lines: [`${pct}% of today's code was written in ${data.bedrock.year},`, `median line written ${fmtDate(data.medianTime)}.`],
    code: `${fmtInt(data.totals.fossils)} files went extinct along the way`,
  });
  cards.slice(0, 3).forEach((c, k) => {
    const cx = 40 + k * (cardW + 24);
    const cy = fy0 + 54;
    push(`<rect x="${cx}" y="${cy}" width="${cardW}" height="128" rx="12" fill="#ffffff" opacity=".06"/>`);
    let tx = cx + 18;
    if (c.n) {
      push(badge(cx + 30, cy + 28, c.n, c.color, c.ink));
      tx = cx + 52;
    }
    push(`<text x="${tx}" y="${cy + 33}" font-size="16" font-weight="700" fill="${th.footerInk}">${esc(c.title)}</text>`);
    c.lines.forEach((l, j) => push(`<text x="${cx + 18}" y="${cy + 60 + j * 19}" font-size="13" fill="${th.footerInk}" opacity=".78">${esc(l)}</text>`));
    push(`<text x="${cx + 18}" y="${cy + 108}" font-size="12.5" fill="${th.amber}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${esc(trunc(c.code, 44))}</text>`);
  });
  // legend
  const ly = fy0 + 212;
  let lx = 40;
  FOSSIL_KINDS.filter((k) => legendKinds.has(k.id)).forEach((k) => {
    push(`<use href="#f-${k.id}" x="${lx}" y="${ly - 13}" width="18" height="18"/>`);
    push(`<text x="${lx + 24}" y="${ly + 1}" font-size="12" fill="${th.footerInk}" opacity=".7">${esc(k.label)}</text>`);
    lx += 34 + k.label.length * 6.6;
  });
  if (opts.credit !== false) {
    push(`<text x="${W - 40}" y="${ly + 1}" text-anchor="end" font-size="12" fill="${th.footerInk}" opacity=".55">dug with digsite</text>`);
  }
  push('</g>');
  push('</svg>');
  return out.join('\n');
}

/**
 * Spread fossils over the layers: each layer gets a share proportional to its thickness
 * (at least one when it has any), longest-lived first within a layer.
 */
export function pickFossils(fossils, bands, max) {
  const groups = new Map();
  for (const f of fossils) {
    const y = new Date(f.died * 1000).getUTCFullYear();
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(f);
  }
  const life = (f) => (f.born != null ? f.died - f.born : 0);
  for (const g of groups.values()) g.sort((a, b) => life(b) - life(a) || b.died - a.died || (a.path < b.path ? -1 : 1));
  const total = bands.reduce((s, b) => s + b.t, 0) || 1;
  const out = [];
  const quota = new Map();
  for (const b of bands) if (groups.has(b.year)) quota.set(b.year, Math.max(1, Math.round((max * b.t) / total)));
  let added = true;
  const idx = new Map();
  while (out.length < max && added) {
    added = false;
    for (const b of bands) {
      const g = groups.get(b.year);
      if (!g) continue;
      const k = idx.get(b.year) || 0;
      if (k >= g.length || k >= (quota.get(b.year) || 0)) continue;
      out.push(g[k]);
      idx.set(b.year, k + 1);
      added = true;
      if (out.length >= max) break;
    }
    if (!added) {
      // quotas exhausted: let every layer take more, round robin
      for (const [y, q] of quota) quota.set(y, q + 1);
      added = [...groups.entries()].some(([y, g]) => (idx.get(y) || 0) < g.length && quota.has(y));
    }
  }
  return out;
}

function badge(x, y, n, bg, fg) {
  return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11" fill="${bg}" stroke="#000" stroke-opacity=".25"/><text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="${fg}">${n}</text></g>`;
}

function trunc(s, n) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function fmtDate(t) {
  return new Date(t * 1000).toISOString().slice(0, 10);
}
