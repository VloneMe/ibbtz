// Questions from the tables: each table has a printed QR code that opens /ask/<table>. Guests type a
// question, it appears on the venue screens (/screen) within a few seconds. Organisers can hide any
// question from the dashboard.

import QRCode from 'qrcode';
import { escapeHtml } from './email.js';
import { EVENT } from './invitation.js';
import { normaliseTable } from './tableEmail.js';

const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');
export const QUESTION_MAX = 400;
export const askUrl = (table) => `${SITE_URL}/ask/${encodeURIComponent(normaliseTable(table))}`;

/** Checks a submitted question. Returns { values, errors }. */
export function validateQuestion(body = {}) {
  const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const values = {
    question: String(body.question ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    name: clean(body.name, 80),
    organisation: clean(body.organisation, 120),
  };
  const errors = {};
  if (values.question.length < 5) errors.question = 'Please type your question.';
  else if (values.question.length > QUESTION_MAX) errors.question = `Please keep it under ${QUESTION_MAX} characters (yours has ${values.question.length}).`;
  return { values, errors };
}

const page = (title, body, extraHead = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#090807">
<title>${escapeHtml(title)}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#080807;color:#f5efe4;font-family:Georgia,'Times New Roman',serif}
body{background:radial-gradient(ellipse at 50% 5%,#30201a 0,#100d0b 38%,#070706 78%)}
.shell{min-height:100svh;display:grid;place-items:center;padding:24px 14px;position:relative}
.shell:before{content:"";position:fixed;inset:10px;border:1px solid rgba(200,166,106,.55);pointer-events:none}
.stage{width:min(100%,520px);text-align:center}
.brand{width:84px;height:72px;object-fit:contain;display:block;margin:0 auto 12px}
.eyebrow{font:10px/1.6 Arial,sans-serif;letter-spacing:.4em;text-transform:uppercase;color:#f0d9a5}
h1{font-size:clamp(28px,7vw,40px);font-weight:400;letter-spacing:.1em;line-height:1.1;margin:8px 0 18px;text-transform:uppercase}
.table{display:inline-block;border:1px solid #c8a66a;padding:6px 16px;font:bold 11px Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#f0d9a5;margin-bottom:18px}
.card{background:linear-gradient(145deg,#f5efe3,#e8dcc6);color:#211a14;padding:clamp(20px,6vw,32px);position:relative;text-align:left;box-shadow:0 25px 80px #0009}
.card:before{content:"";position:absolute;inset:8px;border:1px solid #b18a50;pointer-events:none}
.lead{font:14px/1.7 Arial,sans-serif;color:#5c5144;margin:0 0 18px;text-align:center}
label{display:block;font:bold 10px Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#5c4529;margin:0 0 6px}
label i{font-style:normal;font-weight:400;letter-spacing:.05em;text-transform:none;color:#8a7c69}
.f{margin-bottom:16px;position:relative}
input,textarea{width:100%;padding:12px;border:1px solid #b9a07a;background:#fffaf1;color:#17120e;font:16px Arial,sans-serif;border-radius:0}
textarea{min-height:130px;resize:vertical;line-height:1.5}
input:focus,textarea:focus{outline:2px solid #8b6838;outline-offset:1px}
.count{font:11px Arial,sans-serif;color:#8a7c69;text-align:right;margin-top:4px}
.err{font:13px Arial,sans-serif;color:#a1261b;margin-top:5px}.bad textarea{border-color:#a1261b}
button,.btn{display:block;width:100%;cursor:pointer;padding:15px 18px;border:1px solid #17120e;background:#17120e;color:#f0d9a5;font:bold 12px Arial,sans-serif;letter-spacing:.22em;text-transform:uppercase;text-align:center;text-decoration:none}
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.q{font:italic 17px/1.6 Georgia,serif;color:#17120e;border-left:3px solid #c8a66a;padding:4px 0 4px 14px;margin:0 0 20px;white-space:pre-wrap;word-wrap:break-word}
.foot{font:10px Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#857967;margin-top:20px}
</style>${extraHead}</head><body><main class="shell"><section class="stage">
<img class="brand" src="/iba-logo.png" alt="Impact Business Awards">
${body}
<div class="foot">${EVENT.motto}</div>
</section></main></body></html>`;

/** The question form for one table. */
export function askPage(table, { values = {}, errors = {}, message = '' } = {}) {
  const v = (k) => escapeHtml(values[k] || '');
  const t = escapeHtml(normaliseTable(table));
  return page(`Ask a question | ${EVENT.name}`, `
<div class="eyebrow">${EVENT.theme} · Ask the speakers</div>
<h1>Your question</h1>
<div class="table">Table ${t}</div>
<div class="card">
  <p class="lead">Type your question below. It will appear on the screens in the room.</p>
  ${message ? `<p class="err" style="text-align:center;margin-bottom:14px">${escapeHtml(message)}</p>` : ''}
  <form method="post" action="/ask/${encodeURIComponent(normaliseTable(table))}" novalidate>
    <div class="f${errors.question ? ' bad' : ''}">
      <label for="question">Your question</label>
      <textarea id="question" name="question" maxlength="${QUESTION_MAX}" required autofocus>${v('question')}</textarea>
      <div class="count"><span id="n">${(values.question || '').length}</span> / ${QUESTION_MAX}</div>
      ${errors.question ? `<div class="err">${escapeHtml(errors.question)}</div>` : ''}
    </div>
    <div class="f"><label for="name">Your name <i>(optional)</i></label><input id="name" name="name" type="text" maxlength="80" autocomplete="name" value="${v('name')}"></div>
    <div class="f"><label for="organisation">Organisation <i>(optional)</i></label><input id="organisation" name="organisation" type="text" maxlength="120" autocomplete="organization" value="${v('organisation')}"></div>
    <div class="hp" aria-hidden="true"><label for="website">Website</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
    <button type="submit">Send my question</button>
  </form>
</div>
<script>
  var q=document.getElementById('question'),n=document.getElementById('n');
  q.addEventListener('input',function(){n.textContent=q.value.length});
  document.querySelector('form').addEventListener('submit',function(){var b=this.querySelector('button');setTimeout(function(){b.disabled=true;b.textContent='Sending…'},0)});
</script>`);
}

export function askThanksPage(table, question) {
  return page(`Question sent | ${EVENT.name}`, `
<div class="eyebrow">${EVENT.theme} · Ask the speakers</div>
<h1>Thank you</h1>
<div class="table">Table ${escapeHtml(normaliseTable(table))}</div>
<div class="card">
  <p class="lead">Your question has been sent to the screens.</p>
  <p class="q">${escapeHtml(question)}</p>
  <a class="btn" href="/ask/${encodeURIComponent(normaliseTable(table))}">Ask another question</a>
</div>`);
}

/** Full-screen page for the venue screens: newest question large, the few before it underneath. */
export function screenPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Questions | ${EVENT.name}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#070706;color:#f5efe4;font-family:Georgia,'Times New Roman',serif}
body{background:radial-gradient(ellipse at 50% 0%,#30201a 0,#100d0b 45%,#070706 85%)}
.frame{position:fixed;inset:1.6vh 1.2vw;border:1px solid rgba(200,166,106,.55);pointer-events:none}
.wrap{height:100%;display:flex;flex-direction:column;padding:4.5vh 5vw 4vh}
header{display:flex;align-items:center;gap:2vw;border-bottom:1px solid rgba(200,166,106,.45);padding-bottom:2.2vh}
header img{height:9vh}
.ttl{flex:1}.ttl .e{font:1.5vh Arial,sans-serif;letter-spacing:.5em;text-transform:uppercase;color:#f0d9a5}
.ttl .h{font-size:4.6vh;letter-spacing:.14em;text-transform:uppercase;margin-top:.6vh}
.scan{font:2vh/1.4 Arial,sans-serif;color:#c8bda9;text-align:right;max-width:30vw}
.scan b{color:#f0d9a5}
main{flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0}
.now{padding:3vh 0}
.meta{font:bold 2vh Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#c8a66a;margin-bottom:2.4vh}
.text{font-size:6.2vh;line-height:1.25;white-space:pre-wrap;word-wrap:break-word}
.text.long{font-size:4.8vh}.text.xlong{font-size:3.8vh}
.who{font:2.6vh Arial,sans-serif;color:#c8bda9;margin-top:2.6vh}
.earlier{border-top:1px solid rgba(200,166,106,.3);padding-top:2.2vh;display:grid;grid-template-columns:repeat(3,1fr);gap:2.4vw}
.earlier div{font-size:2.2vh;line-height:1.4;color:#d9cfbd;max-height:12vh;overflow:hidden}
.earlier b{display:block;font:bold 1.4vh Arial,sans-serif;letter-spacing:.25em;text-transform:uppercase;color:#a88a55;margin-bottom:.8vh}
.empty{font-size:5vh;color:#c8bda9;text-align:center}
.fade{animation:in .7s ease}@keyframes in{from{opacity:0;transform:translateY(1.5vh)}to{opacity:1;transform:none}}
.hint{position:fixed;right:2vw;bottom:1vh;font:11px Arial,sans-serif;color:#5d5346}
</style></head><body>
<div class="frame"></div>
<div class="wrap">
  <header><img src="/iba-logo.png" alt="">
    <div class="ttl"><div class="e">${escapeHtml(EVENT.name)} · ${escapeHtml(EVENT.theme)}</div><div class="h">Your questions</div></div>
    <div class="scan">Scan the <b>QR code on your table</b> to ask a question</div>
  </header>
  <main id="main"><div class="empty">Questions from the tables will appear here.</div></main>
  <section class="earlier" id="earlier"></section>
</div>
<div class="hint" id="hint">Press F for full screen</div>
<script>
var last = '', esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
function who(q) { return [q.name, q.organisation].filter(Boolean).map(esc).join(', '); }
function render(list) {
  var key = list.map(function (q) { return q.id; }).join(',');
  if (key === last) return; last = key;
  var main = document.getElementById('main'), earlier = document.getElementById('earlier');
  if (!list.length) { main.innerHTML = '<div class="empty">Questions from the tables will appear here.</div>'; earlier.innerHTML = ''; return; }
  var q = list[0], len = q.question.length;
  main.innerHTML = '<div class="now fade"><div class="meta">Table ' + esc(q.table) + '</div><div class="text' + (len > 260 ? ' xlong' : len > 150 ? ' long' : '') + '">' + esc(q.question) + '</div>' + (who(q) ? '<div class="who">' + who(q) + '</div>' : '') + '</div>';
  earlier.innerHTML = list.slice(1, 4).map(function (e) { return '<div><b>Table ' + esc(e.table) + '</b>' + esc(e.question) + '</div>'; }).join('');
}
function poll() {
  fetch('/api/questions', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { render(j.data || []); }).catch(function () {}).finally(function () { setTimeout(poll, 3000); });
}
poll();
document.addEventListener('keydown', function (e) { if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } });
document.addEventListener('fullscreenchange', function () { document.getElementById('hint').style.display = document.fullscreenElement ? 'none' : ''; });
</script>
</body></html>`;
}

/** Printable A4 sheet: two table cards per page, each with the table's QR code. */
export async function qrSheetPage(tables) {
  const cards = await Promise.all(tables.map(async (t) => {
    const url = askUrl(t);
    const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#17120e', light: '#ffffff' } });
    return `<section class="card">
      <div class="top"><img src="/iba-logo.png" alt=""><div><div class="e">${escapeHtml(EVENT.name)}</div><div class="th">${escapeHtml(EVENT.theme)}</div></div></div>
      <div class="body">
        <div class="qr">${svg}</div>
        <div class="txt">
          <div class="tn">Table ${escapeHtml(normaliseTable(t))}</div>
          <div class="ask">Ask the speakers</div>
          <p>Scan this code with your phone camera, type your question and send it. It will appear on the screens.</p>
          <div class="url">${escapeHtml(url.replace(/^https?:\/\//, ''))}</div>
        </div>
      </div>
    </section>`;
  }));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Table QR codes | ${EVENT.name}</title><meta name="robots" content="noindex,nofollow">
<style>
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}body{margin:0;background:#ddd;font-family:Arial,sans-serif;color:#17120e}
.bar{position:sticky;top:0;background:#17120e;color:#f0d9a5;padding:12px 20px;display:flex;gap:16px;align-items:center;font-size:14px;z-index:2}
.bar button{background:#f0d9a5;color:#17120e;border:0;padding:9px 18px;font-weight:bold;cursor:pointer}
.sheet{width:210mm;margin:12px auto;background:#fff}
.card{height:148.5mm;padding:14mm 16mm;border-bottom:1px dashed #bbb;display:flex;flex-direction:column;page-break-inside:avoid;break-inside:avoid}
.card:nth-child(2n){border-bottom:0}
.top{display:flex;align-items:center;gap:5mm;border-bottom:.6mm solid #c8a66a;padding-bottom:4mm}
.top img{height:16mm;background:#080807;padding:1mm}
.e{font-size:9pt;letter-spacing:.3em;text-transform:uppercase;color:#8b6838}
.th{font:18pt Georgia,serif;letter-spacing:.1em;text-transform:uppercase;margin-top:1mm}
.body{flex:1;display:flex;align-items:center;gap:10mm}
.qr{width:82mm;height:82mm;flex:none}.qr svg{width:100%;height:100%;display:block}
.tn{font:bold 40pt Georgia,serif;line-height:1}
.ask{font-size:13pt;font-weight:bold;letter-spacing:.25em;text-transform:uppercase;color:#8b6838;margin:5mm 0 4mm}
.txt p{font-size:12pt;line-height:1.5;margin:0 0 5mm}
.url{font-size:10pt;color:#5c5144;word-break:break-all}
.pb{page-break-after:always;break-after:page}
@media print{body{background:#fff}.bar{display:none}.sheet{margin:0}}
</style></head><body>
<div class="bar"><button onclick="print()">Print</button><span>${tables.length} table card${tables.length === 1 ? '' : 's'} · two per A4 page · cut along the dashed line</span></div>
${cards.reduce((acc, c, i) => { if (i % 2 === 0) acc.push([]); acc[acc.length - 1].push(c); return acc; }, []).map((pair) => `<div class="sheet pb">${pair.join('')}</div>`).join('\n')}
</body></html>`;
}
