import { esc, fmtInt, fmtDate, compact, normalizeData } from './render.js';

// JSON that is safe inside an inline <script>
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** Self-contained interactive page around the SVG. */
export function renderHTML(data, svg) {
  data = normalizeData(data);
  const top = data.layers.slice().sort((a, b) => b.lines - a.lines)[0];
  const longest = data.fossils[0];
  const facts = [
    ['Layers', `${data.totals.years}`, `${data.bedrock.year} to ${data.layers.length ? data.layers[data.layers.length - 1].year : data.bedrock.year}`],
    ['Living lines', compact(data.totals.lines), `${fmtInt(data.files.blamed)} files dug${data.files.sampled ? ' (sampled)' : ''}`],
    ['Thickest layer', top ? String(top.year) : '–', top ? `${compact(top.lines)} lines still alive` : ''],
    ['Ship of Theseus', `${(data.theseus * 100).toFixed(1)}%`, `of today's code is from ${data.bedrock.year}`],
    ['Fossils', fmtInt(data.totals.fossils), 'files that went extinct'],
    [
      'Longest-lived fossil',
      longest && longest.born != null ? `${((longest.died - longest.born) / (365.25 * 86400)).toFixed(1)} yrs` : '–',
      longest ? longest.path : '',
    ],
  ];
  const embed = `[![${data.repo} dig site](./digsite.svg)](https://github.com/Insipid5/digsite)`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(data.repo)} · digsite</title>
<meta name="description" content="${esc(`A geological cross-section of ${data.repo}'s git history: ${data.totals.years} layers, ${fmtInt(data.totals.fossils)} fossils.`)}">
<style>
:root{--bg:#f6efe2;--ink:#2b211c;--muted:#6d5d51;--card:#fffaf1;--line:#e4d6bf;--accent:#c2402f}
@media (prefers-color-scheme:dark){:root{--bg:#171311;--ink:#f1e7d6;--muted:#b3a291;--card:#221b18;--line:#3a2f29}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:1240px;margin:0 auto;padding:28px 20px 60px}
header{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:18px}
h1{font:700 22px/1.2 ui-serif,Georgia,serif;margin:0}
h1 small{display:block;font:400 13px ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin-top:4px}
.btns{display:flex;gap:8px;flex-wrap:wrap}
button,.btn{appearance:none;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 14px;font:600 13px inherit;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{border-color:var(--accent)}
button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.site{border-radius:18px;overflow:hidden;box-shadow:0 20px 60px -20px rgba(40,20,10,.45);background:#000}
.site svg{display:block;width:100%;height:auto}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:22px}
.fact{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.fact b{display:block;font:700 26px/1.1 ui-serif,Georgia,serif;margin:4px 0}
.fact span{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.fact i{font-style:normal;font-size:13px;color:var(--muted);word-break:break-all}
#tip{position:fixed;pointer-events:none;max-width:380px;background:#1f1917;color:#f3e9d8;padding:9px 12px;border-radius:10px;font-size:13px;line-height:1.4;box-shadow:0 8px 30px rgba(0,0,0,.35);opacity:0;transition:opacity .12s;z-index:9}
footer{margin-top:28px;color:var(--muted);font-size:13px}
footer a{color:inherit}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1f1917;color:#fff;padding:10px 16px;border-radius:10px;opacity:0;transition:opacity .2s}
</style>
</head>
<body>
<main>
<header>
  <h1>${esc(data.repo)}<small>Dug at commit ${esc(data.head.sha.slice(0, 7))} (${esc(fmtDate(Date.parse(data.generatedAt) / 1000))}). Hover a layer or a fossil.</small></h1>
  <div class="btns">
    <button id="dl-svg" type="button">Download SVG</button>
    <button id="dl-png" type="button">Download PNG</button>
    <button id="copy" type="button">Copy README embed</button>
  </div>
</header>
<div class="site" id="site">${svg}</div>
<section class="facts" aria-label="Facts">
${facts.map(([k, v, d]) => `<div class="fact"><span>${esc(k)}</span><b>${esc(v)}</b><i>${esc(d)}</i></div>`).join('\n')}
</section>
<footer>Made with <a href="https://github.com/Insipid5/digsite">digsite</a>. Everything was computed locally from git; nothing left this machine.</footer>
</main>
<div id="tip" role="status" aria-live="polite"></div>
<div class="toast" id="toast"></div>
<script>
(function(){
  var tip=document.getElementById('tip'),site=document.getElementById('site');
  site.addEventListener('mousemove',function(e){
    var el=e.target.closest('[data-tip]');
    if(!el){tip.style.opacity=0;return}
    tip.textContent=el.getAttribute('data-tip');
    var x=Math.min(e.clientX+16,innerWidth-tip.offsetWidth-10),y=e.clientY+18;
    if(y+tip.offsetHeight>innerHeight-8)y=e.clientY-tip.offsetHeight-12;
    tip.style.left=x+'px';tip.style.top=y+'px';tip.style.opacity=1;
  });
  site.addEventListener('mouseleave',function(){tip.style.opacity=0});
  // native <title> tooltips would double up with ours
  site.querySelectorAll('[data-tip]>title').forEach(function(t){t.remove()});
  function svgText(){var s=site.querySelector('svg').cloneNode(true);return '<?xml version="1.0" encoding="UTF-8"?>\\n'+new XMLSerializer().serializeToString(s)}
  function save(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)}
  function toast(m){var t=document.getElementById('toast');t.textContent=m;t.style.opacity=1;setTimeout(function(){t.style.opacity=0},1600)}
  var slug=${js(String(data.repo).replace(/[^a-zA-Z0-9._-]+/g, '-'))};
  document.getElementById('dl-svg').onclick=function(){save(new Blob([svgText()],{type:'image/svg+xml'}),slug+'-digsite.svg')};
  document.getElementById('dl-png').onclick=function(){
    var svg=site.querySelector('svg'),vb=svg.viewBox.baseVal,img=new Image();
    var s=svgText().replace(/<style>[\\s\\S]*?<\\/style>/,'');
    img.onload=function(){var c=document.createElement('canvas');c.width=vb.width*2;c.height=vb.height*2;var g=c.getContext('2d');g.drawImage(img,0,0,c.width,c.height);c.toBlob(function(b){save(b,slug+'-digsite.png')},'image/png')};
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);
  };
  document.getElementById('copy').onclick=function(){
    var t=${js(embed)};
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){toast('Copied. Commit digsite.svg next to your README.')},function(){prompt('Copy this:',t)});
  };
})();
</script>
</body>
</html>
`;
}
