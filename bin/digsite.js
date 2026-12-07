#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze, yearOf } from '../src/analyze.js';
import { renderSVG, THEMES, mix, compact, fmtInt, fmtDate, hashString, normalizeData } from '../src/render.js';
import { renderHTML } from '../src/html.js';
import { git } from '../src/git.js';

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const HELP = `digsite ${VERSION}
Every git repo is a dig site. Turn its history into a geological cross-section.

Usage
  npx digsite [repo]            repo = a local path (default .), a git URL, or owner/name on GitHub

Options
  -o, --out <dir>         where to write digsite.html, digsite.svg, digsite.json (default: .)
  --theme <earth|night>   colour theme (default: earth)
  --name <text>           title to print on the poster (default: repo name)
  --max-files <n>         blame at most n files, sampled evenly (default: 4000)
  --fossils <n>           draw at most n fossils (default: 64)
  --include-vendor        also dig vendored/build folders (node_modules, vendor, dist ...)
  --no-animate            static SVG (no deposition animation)
  --open                  open the HTML in your browser when done
  --rev <commit>          dig at this commit instead of HEAD
  --json                  print the analysis as JSON to stdout and write nothing
  --from-json <file>      re-render a saved digsite.json (no git work)
  -q, --quiet             no progress output
  -v, --version           print the version
  -h, --help              this help

Everything runs locally with your own git. Nothing is uploaded.`;

export function parseArgs(argv) {
  const o = { repo: '.', out: '.', theme: 'earth', maxFiles: 4000, fossils: 64, animate: true, open: false, json: false, quiet: false, includeVendor: false, name: null };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-v' || a === '--version') o.version = true;
    else if (a === '-o' || a === '--out') o.out = val();
    else if (a === '--theme') o.theme = val();
    else if (a === '--name') o.name = val();
    else if (a === '--max-files') o.maxFiles = posInt(val(), a);
    else if (a === '--fossils') o.fossils = posInt(val(), a, true);
    else if (a === '--include-vendor') o.includeVendor = true;
    else if (a === '--no-animate') o.animate = false;
    else if (a === '--open') o.open = true;
    else if (a === '--json') o.json = true;
    else if (a === '--from-json') o.fromJson = val();
    else if (a === '--rev') o.rev = val();
    else if (a === '-q' || a === '--quiet') o.quiet = true;
    else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else rest.push(a);
  }
  if (rest.length > 1) throw new Error('give at most one repo');
  if (rest[0]) o.repo = rest[0];
  if (!THEMES[o.theme]) throw new Error(`unknown theme "${o.theme}" (earth or night)`);
  return o;
}

function posInt(v, flag, allowZero = false) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < (allowZero ? 0 : 1)) throw new Error(`${flag} needs a whole number`);
  return n;
}

export function remoteUrl(spec) {
  if (/^(https?:\/\/|git@|ssh:\/\/|git:\/\/)/.test(spec)) return spec;
  if (/^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(spec) && !fs.existsSync(spec)) return `https://github.com/${spec.replace(/\.git$/, '')}.git`;
  return null;
}

export function nameFromUrl(url) {
  const m = /[:/]([^/:]+)\/([^/]+?)(\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : path.basename(url);
}

async function fetchRemote(url, log) {
  const cache = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'digsite');
  fs.mkdirSync(cache, { recursive: true });
  const dir = path.join(cache, nameFromUrl(url).replace(/[^A-Za-z0-9_.-]+/g, '__') + '-' + (hashString(url) % 1e6) + '.git');
  if (fs.existsSync(path.join(dir, 'HEAD'))) {
    log(`updating cached clone of ${url}`);
    await git(dir, ['fetch', '--quiet', '--force', '--no-tags', 'origin', '+HEAD:refs/heads/digsite-head']).catch(() => {
      log(`could not update the cached clone, digging the copy in ${dir} (delete it to start fresh)`);
    });
    try {
      await git(dir, ['rev-parse', '--verify', 'refs/heads/digsite-head']);
      await git(dir, ['symbolic-ref', 'HEAD', 'refs/heads/digsite-head']);
    } catch {}
  } else {
    log(`cloning ${url} (full history, this can take a minute)`);
    try {
      await git(cache, ['clone', '--quiet', '--bare', '--single-branch', '--no-tags', '--', url, dir]);
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true });
      const why = /not found|does not exist|could not read Username|Authentication failed|terminal prompts disabled/i.test(e.message) ? 'repository not found (or private)' : /Could not resolve|unable to access/i.test(e.message) ? 'network error' : 'git clone failed';
      throw new Error(`could not clone ${url}: ${why}`);
    }
  }
  return dir;
}

const isTTY = process.stderr.isTTY;
function dur(sec) {
  return sec < 60 ? `${sec.toFixed(1)}s` : `${Math.floor(sec / 60)}m ${String(Math.round(sec % 60)).padStart(2, '0')}s`;
}
// Commit subjects and paths can contain escape bytes; never send them to the terminal raw.
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
function clip(s, n) {
  s = clean(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
export function pctText(f) {
  const p = f * 100;
  if (p === 0) return '0%';
  if (p < 0.1) return '<0.1%';
  return (p < 10 ? p.toFixed(1) : p.toFixed(0)) + '%';
}
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function bg(hex, s) {
  if (!isTTY || process.env.NO_COLOR) return s;
  const [r, g, b] = rgb(hex);
  return `\x1b[48;2;${r};${g};${b}m${s}\x1b[0m`;
}
function fg(hex, s) {
  if (!isTTY || process.env.NO_COLOR) return s;
  const [r, g, b] = rgb(hex);
  return `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m`;
}
const dim = (s) => (isTTY && !process.env.NO_COLOR ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s) => (isTTY && !process.env.NO_COLOR ? `\x1b[1m${s}\x1b[0m` : s);

export function terminalSection(data, width = 48) {
  const th = THEMES.earth;
  const rows = [];
  const layers = data.layers.slice().reverse();
  const max = Math.max(1, ...layers.map((l) => l.lines));
  const total = Math.max(1, data.totals.lines);
  rows.push(fg('#6f8f4e', '  ' + '▁'.repeat(width + 6)));
  layers.forEach((l, i) => {
    const depth = layers.length > 1 ? i / (layers.length - 1) : 0;
    const stops = th.rock;
    const x = depth * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(x));
    const c = mix(stops[k], stops[k + 1], x - k);
    const w = l.lines ? Math.max(1, Math.round((l.lines / max) * width)) : 0;
    const bar = w ? bg(c, ' '.repeat(w)) : dim('┄'.repeat(6));
    const p = (l.lines / total) * 100;
    const pct = l.lines ? (p < 1 ? ' <1%' : `${p.toFixed(0).padStart(3)}%`) : '    ';
    rows.push(`  ${bold(String(l.year))}  ${bar}${' '.repeat(Math.max(0, width - w))}${pct}  ${dim(l.lines ? compact(l.lines) + (l.lines === 1 ? ' line' : ' lines') : 'no survivors')}`);
  });
  rows.push(`  ${bg('#2a2221', ' bedrock ')} ${dim(`initial commit ${data.bedrock.sha.slice(0, 7)} · ${fmtDate(data.bedrock.time)} · ${clean(data.bedrock.author)}`)}`);
  return rows.join('\n');
}

export async function main(argv = process.argv.slice(2)) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (e) {
    console.error(`digsite: ${e.message}\nRun "digsite --help" for usage.`);
    return 2;
  }
  if (o.help) {
    console.log(HELP);
    return 0;
  }
  if (o.version) {
    console.log(VERSION);
    return 0;
  }
  const log = (m) => {
    if (!o.quiet) process.stderr.write(`${dim('·')} ${m}\n`);
  };

  if (o.fromJson) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(o.fromJson, 'utf8'));
      if (!data || data.version !== 1 || !Array.isArray(data.layers)) throw new Error('not a digsite.json file');
      data = normalizeData(data);
    } catch (e) {
      console.error(`digsite: cannot read ${o.fromJson}: ${e.message}`);
      return 1;
    }
    if (o.name) data.repo = o.name;
    try {
      return writeOutputs(data, o, Date.now(), log);
    } catch (e) {
      console.error(`digsite: ${e.message.split('\n')[0]}`);
      return 1;
    }
  }

  let dir = o.repo;
  let name = o.name;
  const url = remoteUrl(o.repo);
  try {
    if (url) {
      dir = await fetchRemote(url, log);
      name = name || nameFromUrl(url);
    } else {
      if (!fs.existsSync(dir)) throw new Error(`no such folder: ${dir}`);
      dir = (
        await git(dir, ['rev-parse', '--show-toplevel'])
          .catch(() => git(dir, ['rev-parse', '--absolute-git-dir']))
          .catch(() => {
            throw new Error(`${o.repo} is not inside a git repository`);
          })
      ).trim();
      if (!name) {
        const remote = (await git(dir, ['config', '--get', 'remote.origin.url']).catch(() => '')).trim();
        name = remote ? nameFromUrl(remote) : path.basename(path.resolve(dir));
      }
    }
    await git(dir, ['rev-parse', '--verify', 'HEAD']).catch(() => {
      throw new Error('this repository has no commits yet, nothing to dig');
    });
    if (o.rev) {
      await git(dir, ['rev-parse', '--verify', '--end-of-options', `${o.rev}^{commit}`]).catch(() => {
        throw new Error(`unknown revision: ${o.rev}`);
      });
    }
    const shallow = (await git(dir, ['rev-parse', '--is-shallow-repository']).catch(() => 'false')).trim();
    if (shallow === 'true') {
      throw new Error('this clone is shallow, so its history is cut off and the layers would be wrong. Run "git fetch --unshallow" first (in GitHub Actions: actions/checkout with fetch-depth: 0)');
    }
  } catch (e) {
    console.error(`digsite: ${e.message.split('\n')[0]}`);
    return 1;
  }

  let lastDraw = 0;
  const t0 = Date.now();
  const data = await analyze(dir, {
    maxFiles: o.maxFiles,
    includeVendor: o.includeVendor,
    rev: o.rev || 'HEAD',
    name,
    onProgress: (phase, done, total) => {
      if (o.quiet || !isTTY) return;
      const now = Date.now();
      if (now - lastDraw < 80 && done !== total) return;
      lastDraw = now;
      const label = phase === 'blame' ? 'digging layers' : 'reading the fossil record';
      const w = 24;
      const f = total ? Math.round((done / total) * w) : w;
      process.stderr.write(`\r${dim('·')} ${label} ${'▓'.repeat(f)}${'░'.repeat(w - f)} ${done}/${total}   `);
      if (done === total) process.stderr.write('\n');
    },
  }).catch((e) => {
    console.error(`\ndigsite: ${e.message.split('\n')[0]}`);
    return null;
  });
  if (!data) return 1;

  if (o.json) {
    process.stdout.write(JSON.stringify(data, null, 2) + '\n');
    return 0;
  }
  return writeOutputs(data, o, t0, log);
}

function writeOutputs(data, o, t0, log) {
  const svg = renderSVG(data, { theme: o.theme, animate: o.animate, maxFossils: o.fossils });
  const htmlSvg = o.animate ? svg : renderSVG(data, { theme: o.theme, animate: true, maxFossils: o.fossils });
  const html = renderHTML(data, htmlSvg);
  fs.mkdirSync(o.out, { recursive: true });
  const files = {
    html: path.join(o.out, 'digsite.html'),
    svg: path.join(o.out, 'digsite.svg'),
    json: path.join(o.out, 'digsite.json'),
  };
  fs.writeFileSync(files.svg, svg);
  fs.writeFileSync(files.html, html);
  fs.writeFileSync(files.json, JSON.stringify(data, null, 2));

  if (!o.quiet) {
    const out = [];
    out.push('');
    out.push(`  ${bold('⛏  digsite')} ${dim('·')} ${bold(clean(data.repo))}`);
    out.push('');
    out.push(terminalSection(data));
    out.push('');
    if (data.oldest) {
      out.push(`  ${fg('#ffb238', '①')} oldest living line   ${clean(data.oldest.file)}:${data.oldest.line} ${dim(`(${fmtDate(data.oldest.time)}, ${clean(data.oldest.author)})`)}`);
      if (data.oldest.text) out.push(`                         ${fg('#ffb238', clip(data.oldest.text, 60))}`);
    }
    if (data.extinctions[0]) {
      const e = data.extinctions[0];
      out.push(`  ${fg('#e0604c', '②')} mass extinction      ${fmtInt(e.deletions)} lines in ${e.sha.slice(0, 7)} ${dim(`(${fmtDate(e.time)}) “${clip(e.subject, 40)}”`)}`);
    }
    out.push(`  ${fg('#f1e6cc', '☼')} fossils              ${fmtInt(data.totals.fossils)} extinct files`);
    out.push(`  ${fg('#9db08a', '⚓')} ship of theseus      ${pctText(data.theseus)} of today's code is from ${data.bedrock.year}`);
    out.push('');
    out.push(`  ${fg('#6f8f4e', '✓')} wrote ${files.html}, ${files.svg}, ${files.json} ${dim(`in ${dur((Date.now() - t0) / 1000)}`)}`);
    if (data.files.sampled) out.push(dim(`    sampled ${fmtInt(data.files.blamed)} of ${fmtInt(data.files.rock)} files; use --max-files to dig deeper`));
    out.push('');
    process.stderr.write(out.join('\n') + '\n');
  }
  if (o.open) openFile(files.html);
  return 0;
}

function openFile(f) {
  const abs = path.resolve(f);
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  const args = [abs];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {}
}

let isMain = false;
try {
  isMain = !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
} catch {}
if (isMain) {
  main().then((code) => process.exit(code));
}

export { yearOf };
