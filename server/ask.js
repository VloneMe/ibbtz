// Questions from the tables: every table has the same printed QR code, which opens /ask. Guests type a
// question anonymously (no name, organisation or table is asked for or stored) and it appears on the venue
// screens (/screen) within a few seconds. Organisers can hide any question from the dashboard.

import QRCode from 'qrcode';
import { escapeHtml } from './email.js';
import { EVENT } from './invitation.js';

const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');
export const QUESTION_MAX = 400;
export const ASK_URL = `${SITE_URL}/ask`;

/** Checks a submitted question. Returns { values, errors }. */
export function validateQuestion(body = {}) {
  const values = {
    question: String(body.question ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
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
.anon{display:inline-block;border:1px solid #c8a66a;padding:6px 16px;font:bold 11px Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#f0d9a5;margin-bottom:18px}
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

/** The question form (the same for every table). */
export function askPage({ values = {}, errors = {}, message = '' } = {}) {
  const v = (k) => escapeHtml(values[k] || '');
  return page(`Ask a question | ${EVENT.name}`, `
<div class="eyebrow">${EVENT.theme} · Ask the panel</div>
<h1>Your question</h1>
<div class="anon">Anonymous</div>
<div class="card">
  <p class="lead">Type your question below. It will appear on the screens in the room. Your name is not asked for or shown.</p>
  ${message ? `<p class="err" style="text-align:center;margin-bottom:14px">${escapeHtml(message)}</p>` : ''}
  <form method="post" action="/ask" novalidate>
    <div class="f${errors.question ? ' bad' : ''}">
      <label for="question">Your question</label>
      <textarea id="question" name="question" maxlength="${QUESTION_MAX}" required autofocus>${v('question')}</textarea>
      <div class="count"><span id="n">${(values.question || '').length}</span> / ${QUESTION_MAX}</div>
      ${errors.question ? `<div class="err">${escapeHtml(errors.question)}</div>` : ''}
    </div>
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

export function askThanksPage(question) {
  return page(`Question sent | ${EVENT.name}`, `
<div class="eyebrow">${EVENT.theme} · Ask the panel</div>
<h1>Thank you</h1>
<div class="anon">Anonymous</div>
<div class="card">
  <p class="lead">Your question has been sent to the screens.</p>
  <p class="q">${escapeHtml(question)}</p>
  <a class="btn" href="/ask">Ask another question</a>
</div>`);
}

/** Full-screen page for the venue screens: newest question large, the few before it underneath. */
export function screenPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Questions | ${EVENT.name}</title>
<style>
:root{--u:min(1vh,.62vw)}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#070706;color:#f5efe4;font-family:Georgia,'Times New Roman',serif}
body{background:radial-gradient(ellipse at 50% 0%,#30201a 0,#100d0b 45%,#070706 85%)}
.frame{position:fixed;inset:1.6vh 1.2vw;border:1px solid rgba(200,166,106,.55);pointer-events:none}
.wrap{height:100%;display:flex;flex-direction:column;padding:calc(4.5*var(--u)) 5vw calc(4*var(--u))}
header{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:calc(1.5*var(--u)) 2vw;border-bottom:1px solid rgba(200,166,106,.45);padding-bottom:calc(2.2*var(--u))}
header img{height:calc(9*var(--u));flex:none}
.ttl{flex:1;min-width:0}.ttl .e{font:calc(1.5*var(--u)) Arial,sans-serif;letter-spacing:.35em;text-transform:uppercase;color:#f0d9a5}
.ttl .h{font-size:calc(4.6*var(--u));letter-spacing:.12em;text-transform:uppercase;margin-top:calc(.6*var(--u))}
.scan{font:calc(2*var(--u))/1.4 Arial,sans-serif;color:#c8bda9;text-align:right;max-width:32vw}
.scan b{color:#f0d9a5}
main{flex:1 1 0;min-height:0;overflow:hidden;display:flex;flex-direction:column;justify-content:safe center}
.now{padding:calc(2*var(--u)) 0}
.meta{font:bold calc(2*var(--u)) Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#c8a66a;margin-bottom:calc(2*var(--u))}
.text{line-height:1.25;white-space:pre-wrap;overflow-wrap:anywhere}
.earlier{flex:none;border-top:1px solid rgba(200,166,106,.3);padding-top:calc(2*var(--u));display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2.4vw}
.earlier:empty{display:none}
.earlier div{font-size:calc(2.2*var(--u));line-height:1.4;color:#d9cfbd;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.earlier b{display:block;font:bold calc(1.4*var(--u)) Arial,sans-serif;letter-spacing:.25em;text-transform:uppercase;color:#a88a55;margin-bottom:calc(.8*var(--u))}
.empty{font-size:calc(5*var(--u));color:#c8bda9;text-align:center}
.fade{animation:in .7s ease}@keyframes in{from{opacity:0}to{opacity:1}}
.hint{position:fixed;right:2vw;bottom:1vh;font:11px Arial,sans-serif;color:#5d5346}
@media (orientation:portrait){
  :root{--u:min(1vh,1.1vw)}
  .scan{display:none}
  .earlier{grid-template-columns:1fr}.earlier div:nth-child(n+3){display:none}
}
</style></head><body>
<div class="frame"></div>
<div class="wrap">
  <header><img src="/iba-logo.png" alt="">
    <div class="ttl"><div class="e">${escapeHtml(EVENT.name)} · ${escapeHtml(EVENT.theme)}</div><div class="h">Your questions</div></div>
    <div class="scan">Scan the <b>QR code on your table</b> to ask a question anonymously</div>
  </header>
  <main id="main"><div class="empty">Questions from the tables will appear here.</div></main>
  <section class="earlier" id="earlier"></section>
</div>
<div class="hint" id="hint">Press F for full screen</div>
<script>
var last = '', esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
function render(list) {
  var key = list.map(function (q) { return q.id; }).join(',');
  if (key === last) return; last = key;
  var main = document.getElementById('main'), earlier = document.getElementById('earlier');
  if (!list.length) { main.innerHTML = '<div class="empty">Questions from the tables will appear here.</div>'; earlier.innerHTML = ''; return; }
  var q = list[0];
  main.innerHTML = '<div class="now fade"><div class="meta">Latest question</div><div class="text" id="qtext">' + esc(q.question) + '</div></div>';
  earlier.innerHTML = list.slice(1, 4).map(function (e) { return '<div><b>Earlier</b>' + esc(e.question) + '</div>'; }).join('');
  fit();
}
// Shrink the question until it fits the space between the header and the "Earlier" row, on any screen.
function fit() {
  var t = document.getElementById('qtext'), main = document.getElementById('main');
  if (!t) return;
  var u = Math.min(innerHeight / 100, innerWidth / 100 * (innerHeight > innerWidth ? 1.1 : 0.62));
  var size = Math.max(8, u * 7);
  t.style.fontSize = size + 'px';
  while (main.scrollHeight > main.clientHeight + 1 && size > 8) { size *= 0.92; t.style.fontSize = size + 'px'; }
}
var rt; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(fit, 150); });
function poll() {
  fetch('/api/questions', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { render(j.data || []); }).catch(function () {}).finally(function () { setTimeout(poll, 3000); });
}
poll();
document.addEventListener('keydown', function (e) { if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } });
document.addEventListener('fullscreenchange', function () { document.getElementById('hint').style.display = document.fullscreenElement ? 'none' : ''; });
</script>
</body></html>`;
}

/** Every question on one page (newest first, numbered in the order asked). Refreshes by itself without losing the scroll position. */
export function allQuestionsPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>All questions | ${EVENT.name}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;background:#070706;color:#f5efe4;font-family:Georgia,'Times New Roman',serif}
body{background:radial-gradient(ellipse at 50% 0%,#30201a 0,#100d0b 45%,#070706 85%) fixed;min-height:100vh}
.wrap{max-width:1500px;margin:0 auto;padding:24px clamp(14px,4vw,48px) 40px}
header{display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;border-bottom:1px solid rgba(200,166,106,.45);padding-bottom:16px;margin-bottom:20px;position:sticky;top:0;background:#0d0a09f2;z-index:2;padding-top:12px}
header img{height:56px}
.ttl{flex:1;min-width:200px}.e{font:11px Arial,sans-serif;letter-spacing:.35em;text-transform:uppercase;color:#f0d9a5}
.h{font-size:clamp(22px,3vw,34px);letter-spacing:.1em;text-transform:uppercase;margin-top:4px}
.n{font:bold 13px Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#c8a66a}
.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,480px),1fr));gap:16px 24px;align-items:start}
.list .empty{grid-column:1/-1}
.q{border:1px solid rgba(200,166,106,.35);background:rgba(255,255,255,.03);padding:16px 18px;margin:0}
.q b{display:block;font:bold 12px Arial,sans-serif;letter-spacing:.2em;color:#c8a66a;margin-bottom:8px}
.q p{margin:0;font-size:clamp(18px,1.6vw,24px);line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.q.new{animation:hl 3s ease}@keyframes hl{from{background:rgba(200,166,106,.25)}to{background:rgba(255,255,255,.03)}}
.empty{font-size:24px;color:#c8bda9;text-align:center;padding:60px 0}
a.back{font:12px Arial,sans-serif;color:#c8bda9}
</style></head><body><div class="wrap">
<header><img src="/iba-logo.png" alt="">
  <div class="ttl"><div class="e">${escapeHtml(EVENT.name)} · ${escapeHtml(EVENT.theme)}</div><div class="h">All questions</div></div>
  <div><div class="n" id="count"></div><a class="back" href="/screen?latest">Newest question only</a></div>
</header>
<section class="list" id="list"><div class="empty">Loading…</div></section>
</div>
<script>
var last = '', seen = null, esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
function time(iso) { try { return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' }); } catch (e) { return ''; } }
function render(list) {
  var key = list.map(function (q) { return q.id; }).join(',');
  if (key === last) return; last = key;
  var total = list.length;
  document.getElementById('count').textContent = total + (total === 1 ? ' question' : ' questions');
  var el = document.getElementById('list');
  if (!total) { el.innerHTML = '<div class="empty">No questions yet.</div>'; seen = {}; return; }
  var y = scrollY;
  el.innerHTML = list.map(function (q, i) {
    var isNew = seen && !seen[q.id];
    return '<article class="q' + (isNew ? ' new' : '') + '"><b>#' + (total - i) + ' · ' + time(q.created_at) + '</b><p>' + esc(q.question) + '</p></article>';
  }).join('');
  seen = {}; list.forEach(function (q) { seen[q.id] = 1; });
  scrollTo(0, y);
}
function poll() {
  fetch('/api/questions?all=1', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { render(j.data || []); }).catch(function () {}).finally(function () { setTimeout(poll, 5000); });
}
poll();
</script>
</body></html>`;
}

/** Printable A4 page with the one QR code that every table uses (print once, photocopy for the other tables). */
export async function qrSheetPage() {
  const svg = await QRCode.toString(ASK_URL, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#17120e', light: '#ffffff' } });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Table QR code | ${EVENT.name}</title><meta name="robots" content="noindex,nofollow">
<style>
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}body{margin:0;background:#ddd;font-family:Arial,sans-serif;color:#17120e}
.bar{position:sticky;top:0;background:#17120e;color:#f0d9a5;padding:12px 20px;display:flex;gap:16px;align-items:center;font-size:14px;z-index:2}
.bar button{background:#f0d9a5;color:#17120e;border:0;padding:9px 18px;font-weight:bold;cursor:pointer}
.sheet{width:210mm;height:297mm;margin:12px auto;background:#fff;padding:18mm 20mm;display:flex;flex-direction:column;align-items:center;text-align:center;overflow:hidden}
.top{display:flex;align-items:center;gap:6mm;width:100%;border-bottom:.8mm solid #c8a66a;padding-bottom:6mm}
.top img{height:22mm;background:#080807;padding:1.5mm}
.top div{text-align:left}.e{font-size:11pt;letter-spacing:.3em;text-transform:uppercase;color:#8b6838}
.th{font:24pt Georgia,serif;letter-spacing:.1em;text-transform:uppercase;margin-top:1.5mm}
h1{font:bold 44pt Georgia,serif;margin:14mm 0 3mm}
.ask{font-size:15pt;font-weight:bold;letter-spacing:.3em;text-transform:uppercase;color:#8b6838}
.qr{width:130mm;height:130mm;margin:10mm 0 8mm}.qr svg{width:100%;height:100%;display:block}
p{font-size:16pt;line-height:1.5;margin:0 0 5mm;max-width:150mm}
.url{font-size:14pt;color:#5c5144}
.m{margin-top:auto;font:italic 12pt Georgia,serif;color:#8b6838}
@media print{body{background:#fff}.bar{display:none}.sheet{margin:0}}
</style></head><body>
<div class="bar"><button onclick="print()">Print</button><span>One A4 page · print at 100% (actual size) and photocopy it for the other tables</span></div>
<div class="sheet">
  <div class="top"><img src="/iba-logo.png" alt=""><div><div class="e">${escapeHtml(EVENT.name)}</div><div class="th">${escapeHtml(EVENT.theme)}</div></div></div>
  <h1>Ask the panel</h1>
  <div class="ask">Anonymous questions</div>
  <div class="qr">${svg}</div>
  <p>Scan this code with your phone camera, type your question and send it. It will appear on the screens.</p>
  <div class="url">${escapeHtml(ASK_URL.replace(/^https?:\/\//, ''))}</div>
  <div class="m">${escapeHtml(EVENT.motto)}</div>
</div>
</body></html>`;
}
