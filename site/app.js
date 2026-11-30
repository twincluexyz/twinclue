/* Twinclue site: renders the public record from /data (uploaded by the runner every hour). No framework. */
(() => {
'use strict';
/* the site lives on twinclue.xyz; the Pages address forwards visitors there */
if (location.hostname === 'twinclue.pages.dev') { location.replace('https://twinclue.xyz' + location.pathname + location.search + location.hash); return; }
const TC = window.TC || {};
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const FACTORY = '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const N = n => Number(n || 0).toLocaleString('en-US');
const pct = (a, n) => n ? Math.round(100 * a / n) + '%' : '0%';
const UTC = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const clock = ts => UTC.format(ts * 1000) + ' UTC';
const when = ts => DAY.format(ts * 1000) + ', ' + clock(ts);
const short = a => a && a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a;
const ADDR = /0x[0-9a-fA-F]{40}/g, TX = /^0x[0-9a-fA-F]{64}$/;
const addr = (a, cls = '') => `<a class="addr mono ${cls}" href="${EXPLORER}/address/${a}" target="_blank" rel="noreferrer" title="${a}">${short(a)}</a>`;
const linked = t => esc(t).replace(ADDR, m => addr(m));
const ARROW = (s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12M11.5 5.5L16 10l-4.5 4.5"/></svg>`;
const CHECK = (l) => `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${l} right"><circle cx="10" cy="10" r="7.6"/><path d="M6.6 10.3l2.3 2.3 4.6-5"/></svg>`;
const CROSS = (l) => `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${l} wrong"><circle cx="10" cy="10" r="7.6"/><path d="M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2"/></svg>`;
const COPY = `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5.2A1.7 1.7 0 0 0 11.3 3.5H5.2A1.7 1.7 0 0 0 3.5 5.2v6.1A1.7 1.7 0 0 0 5.2 13H7"/></svg>`;
const mark = (ok, who) => `<span class="${ok ? 'ok' : 'no'}">${ok ? CHECK(who) : CROSS(who)}</span>`;
const KINDS = { creator: 'Creator', curve: 'Bonding curve', launch_block: 'Launch block', tax: 'Creator tax', count: 'Launch count', graduated: 'Graduated',
  first_buyer: 'First buyer', buys_100: 'Early buys', sells_1000: 'Early sells', creator_sold: 'Creator sold', creator_launches: "Creator's launches", grad_blocks: 'Blocks to graduate',
  snipers: 'Snipers', most_buyers: 'Most buyers', top_holder: 'Top holder', both_buyers: 'Shared buyers', repeat_buyers: 'Repeat buyers' };
const kl = k => KINDS[k] || k;
const LEVEL = ['', 'Lookup', 'Trace', 'Investigate'];
const CALLS = [0, 8, 12, 16];
const CA = /^0x[0-9a-fA-F]{40}$/.test(TC.contractAddress || '') ? TC.contractAddress : '';
const page = document.body.dataset.page;
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
let session = null; try { session = JSON.parse(localStorage.getItem('tc_session') || 'null'); } catch (e) {}
const authH = () => session && session.token ? { authorization: 'Bearer ' + session.token } : {};
async function get(path, opts = {}) {
  const { headers, ...rest } = opts;
  const r = await fetch(path, { cache: 'no-store', ...rest, headers: { ...authH(), ...(headers || {}) } });
  const ct = r.headers.get('content-type') || '';
  const body = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) { const e = new Error((body && body.message) || 'Request failed'); e.status = r.status; e.body = body; throw e; }
  return body;
}
const post = (path, body) => get(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/* ---------- shell ---------- */
function shell() {
  const links = { 'data-x': TC.x, 'data-tg': TC.telegram, 'data-gh': TC.github };
  for (const [k, v] of Object.entries(links)) $$(`[${k}]`).forEach(a => { if (v) { a.href = v; a.hidden = false; } });
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  $$('[data-nav]').forEach(a => { const h = a.dataset.nav; if (here === h || here.startsWith(h + '/')) a.setAttribute('aria-current', 'page'); });
  $$('details.lang .lang-menu').forEach(m => m.addEventListener('click', () => m.closest('details').removeAttribute('open')));
  const foot = $('[data-foot-ca]');
  if (foot && CA) foot.innerHTML = `$TWIN contract: <a class="addr mono" href="${EXPLORER}/token/${CA}" target="_blank" rel="noreferrer">${CA}</a>`;
  if (CA) { $$('[data-ca-top],[data-ca-end]').forEach((el, i) => { el.outerHTML = caRow(i ? 'ca-end' : 'ca-top'); }); }
  else { const e = $('[data-ca-end]'); if (e) e.outerHTML = `<div class="ca-row ca-end"><span class="ca-live"><i aria-hidden="true"></i>$TWIN</span><span class="ca-chip ca-soon"><span class="mono">Contract address coming soon</span></span></div>`; }
  document.addEventListener('click', e => {
    const b = e.target.closest('.ca-chip'); if (!b) return;
    navigator.clipboard?.writeText(CA).then(() => { b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1600); });
  });
  backdrop();
  reveal();
}
const caRow = where => `<div class="ca-row ${where}"><span class="ca-live"><i aria-hidden="true"></i>$TWIN</span><button type="button" class="ca-chip" aria-label="Copy $TWIN ${CA}"><span class="mono ca-full">${CA}</span><span class="mono ca-short" aria-hidden="true">${CA.slice(0, 8)}…${CA.slice(-6)}</span><span class="ca-act">${COPY}</span></button><a class="ca-link mono" href="${EXPLORER}/token/${CA}" target="_blank" rel="noreferrer">explorer ↗</a>${TC.pons ? `<a class="ca-link mono" href="${TC.pons}" target="_blank" rel="noreferrer">buy on Pons ↗</a>` : ''}</div>`;

/* a slow ring of faint dots behind every page (Casebook's backdrop, redrawn here) */
function backdrop() {
  const c = $('canvas.backdrop'); if (!c) return; const ctx = c.getContext('2d'); if (!ctx) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = innerWidth < 700, TILT = -0.32, FLAT = 0.28;
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const ring = Array.from({ length: small ? 900 : 2200 }, () => ({ a: Math.random() * Math.PI * 2, r: gauss(), s: Math.random(), k: Math.random() < 0.5 ? 0 : 2 }));
  const dust = Array.from({ length: small ? 40 : 90 }, () => ({ x: Math.random(), y: Math.random(), z: 0.25 + Math.random() * 0.75 }));
  const COLORS = ['rgba(59,220,146,0.17)', 'rgba(59,220,146,0.34)', 'rgba(199,206,213,0.12)', 'rgba(199,206,213,0.24)'];
  let w = 0, h = 0, sy = scrollY, drawn = -1e9;
  const size = () => { w = innerWidth; h = innerHeight; c.width = w; c.height = h; };
  size(); addEventListener('resize', size);
  const draw = now => {
    if (!still && !document.hidden) requestAnimationFrame(draw);
    if (!still && now - drawn < 32) return; drawn = now;
    sy += (scrollY - sy) * 0.12;
    const turn = now * 0.000012 + sy * 0.00042;
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.7, cy = h * 0.56, rx = Math.max(w, h) * 0.62, ct = Math.cos(TILT), st = Math.sin(TILT);
    for (const d of ring) {
      const ang = d.a + turn, near = Math.sin(ang) > 0;
      const rr = rx + d.r * (10 + rx * 0.012), px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * FLAT;
      const x = cx + px * ct - py * st, y = cy + px * st + py * ct;
      if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
      ctx.fillStyle = COLORS[d.k + (near ? 1 : 0)]; const s = near ? 1.6 : 1.1; ctx.fillRect(x, y, s, s);
    }
    ctx.fillStyle = 'rgba(221,247,230,0.18)';
    for (const d of dust) { const y = ((d.y * h - sy * 0.08 * d.z) % h + h) % h; ctx.fillRect(d.x * w, y, d.z * 1.4, d.z * 1.4); }
  };
  requestAnimationFrame(draw);
}
function reveal() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.dataset.seen = ''; io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('.shead, .panel, .rv').forEach(el => { if (el.getBoundingClientRect().top > innerHeight * 0.9) { el.dataset.armed = ''; io.observe(el); } });
}

/* ---------- shared pieces ---------- */
function levelInfo(duel) {
  const lv = duel.level || { level: 1, since_hour: 0 }, cur = lv.level;
  const mine = (duel.hours || []).filter(h => h.level === cur);
  const last = mine.slice(0, 12), n = last.reduce((a, h) => a + h.n, 0), a = last.reduce((x, h) => x + h.A, 0);
  const p = n ? a / n : 0;
  return { cur, badge: `Level ${cur} · ${LEVEL[cur]}`, next: cur < 3 ? 'Next level at 90% over 12 hours' : 'Top level', now: `Pollux ${Math.round(p * 100)}% · ${last.length} of 12 hours`, pct: cur < 3 ? Math.min(100, Math.round(Math.min(p / 0.9, last.length / 12) * 100)) : null };
}
function countdown(at) {
  const d = Math.round(at - Date.now() / 1000); if (d <= 0) return 'playing now';
  const m = Math.floor(d / 60), sec = d % 60; return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
setInterval(() => document.querySelectorAll('[data-next]').forEach(el => { el.textContent = countdown(+el.dataset.next); }), 1000);
function ticket(h, duel) {
  const lv = levelInfo(duel), age = Date.now() / 1000 - h.ts;
  const nextAt = (Math.floor(h.ts / 3600) + 1) * 3600 + 120;
  const live = age < 75 * 60 ? `${clock(h.ts)} · next in <span data-next="${nextAt}">${countdown(nextAt)}</span>` : `${clock(h.ts)} · paused ${Math.round(age / 3600)}h`;
  return `<div class="ticket"><div class="t-head"><span class="mlabel">Hour ${h.hour} scorecard</span><span class="mlabel">${live}</span></div>
  <div class="t-level"><span class="lv-chip">${lv.badge}</span><span class="t-lv-next">${lv.next}</span>${lv.pct !== null ? `<span class="t-lv-bar" aria-hidden="true"><i style="width:${lv.pct}%"></i></span>` : ''}<span class="t-lv-now">${lv.now}</span></div>
  <div class="t-score"><div><span class="pollux">Pollux</span><b class="pollux">${h.A}<small>/${h.n}</small></b></div><div><span class="castor">Castor</span><b class="castor">${h.B}<small>/${h.n}</small></b></div></div>
  <ol class="t-rows"><li class="t-cols" aria-hidden="true"><span>Question</span><span>P</span><span>C</span></li>${h.kinds.map((r, i) => `<li data-ex="${i}"><span class="t-q">${kl(r.kind)}</span>${mark(r.A, 'Pollux')}${mark(r.B, 'Castor')}</li>`).join('')}</ol>
  <div class="t-foot"><span class="mlabel" data-replay>The scene replays this hour</span><a class="more" href="/hours/${h.hour}">Transcripts ${ARROW(15)}</a></div></div>`;
}
function strip(hours) {
  return hours.map(h => `<a class="hchip" href="/hours/${h.hour}" aria-label="Hour ${h.hour}: Pollux ${h.A}, Castor ${h.B}"><span class="mlabel">Hour ${h.hour}<span class="lv-tag">L${h.level}</span></span><span class="hchip-bars" aria-hidden="true"><i class="h" style="height:${100 * h.A / h.n}%"></i><i class="m" style="height:${100 * h.B / h.n}%"></i></span><span class="hchip-s"><span class="pollux">${h.A}</span><span class="dim">–</span><span class="castor">${h.B}</span></span></a>`).join('');
}
function chart(hours, sel) {
  const W = 1000, H = 230, L = 70, R = 14, T = 16, B = 34, n = Math.max(1, hours.length - 1);
  const x = i => L + (W - L - R) * i / n, y = (v, of) => T + (H - T - B) * (1 - v / Math.max(1, of));
  const line = k => hours.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(h[k], h.n).toFixed(1)}`).join(' ');
  const step = [1, 2, 6, 12].find(s => hours.length / s <= 24) || 24;
  return `<svg class="rp-chart" viewBox="0 0 ${W} ${H}" style="font-size:13px" role="img" aria-label="Share of questions right per hour: Pollux in emerald, Castor in silver">
  ${[0, 0.5, 1].map(v => `<g><line x1="${L}" x2="${W - R}" y1="${y(v, 1)}" y2="${y(v, 1)}" class="grid"/>${v > 0 ? `<text x="${L - 10}" y="${y(v, 1) + 4}" class="axis y" text-anchor="end">${v * 100}%</text>` : ''}</g>`).join('')}
  ${hours.length > 1 ? `<line x1="${x(sel)}" x2="${x(sel)}" y1="${T}" y2="${H - B}" class="selline"/><path d="${line('B')}" class="ln-m"/><path d="${line('A')}" class="ln-h"/>` : ''}
  ${hours.map((h, i) => `<g class="pt" data-pick="${i}"><rect x="${x(i) - 18}" y="${T}" width="36" height="${H - T - B}" fill="transparent"/><circle cx="${x(i)}" cy="${y(h.B, h.n)}" r="${i === sel ? 6 : 4}" class="dot-m"/><circle cx="${x(i)}" cy="${y(h.A, h.n)}" r="${i === sel ? 6 : 4}" class="dot-h"/>${h.hour % step === 0 ? `<text x="${x(i)}" y="${H - 8}" class="axis${i === sel ? ' on' : ''}" text-anchor="middle">${h.hour}</text>` : ''}</g>`).join('')}
  </svg>`;
}
const val = (s) => s && /^0x[0-9a-fA-F]{40}$/.test(s) ? addr(s) : `<span class="${s ? 'mono' : 'dim'}">${s ? esc(String(s).length > 40 ? String(s).slice(0, 40) + '…' : s) : 'no answer'}</span>`;
async function recordPanel(el, duel) {
  const hours = [...duel.hours].reverse(), tot = duel.totals, details = {};
  let sel = hours.length - 1;
  const render = async () => {
    const h = hours[sel];
    if (!details[h.hour]) { try { details[h.hour] = await get(`/data/hours/${h.hour}.json`); } catch (e) { details[h.hour] = { questions: [] }; } }
    const d = details[h.hour], a0 = Math.max(0, Math.min(sel - 24, hours.length - 48)), win = hours.slice(a0, a0 + 48);
    el.innerHTML = `<div class="panel record-panel">
    <div class="panel-bar rp-bar"><span class="mlabel">All ${tot.hours} hours</span><span><b class="pollux">Pollux ${tot.A}/${tot.n}</b> <span class="dim">${pct(tot.A, tot.n)}</span></span><span><b class="castor">Castor ${tot.B}/${tot.n}</b> <span class="dim">${pct(tot.B, tot.n)}</span></span><span>Pollux ahead in ${tot.ahead}, tied ${tot.tied}, behind in ${tot.behind}</span>${(duel.missed || []).length ? `<a class="dim" href="/hours">${duel.missed.length} missed</a>` : ''}</div>
    <div class="panel-bar rp-bar sub"><span class="mlabel">Paired questions</span><span class="dim">only Pollux right: ${duel.sign.a_only} · only Castor right: ${duel.sign.b_only} · two-sided sign test p = ${duel.sign.p < 0.0001 ? '< 0.0001' : duel.sign.p.toFixed(4)}</span></div>
    <div class="rp-kinds" aria-label="By kind of question">${duel.kinds.map(k => `<div><span class="mlabel">${kl(k.kind)}</span><span class="rp-kbar" aria-hidden="true"><i class="h" style="width:${100 * k.A / Math.max(1, k.n)}%"></i><i class="m" style="width:${100 * k.B / Math.max(1, k.n)}%"></i></span><span class="rp-ks"><span class="pollux nowrap">P ${k.A}</span> · <span class="castor nowrap">C ${k.B}</span> <span class="dim nowrap">of ${k.n}</span></span></div>`).join('')}</div>
    <div class="rp-grid"><ul class="rp-list" aria-label="Every hour">${[...hours].reverse().map(x => { const i = hours.indexOf(x); return `<li><button type="button" aria-pressed="${i === sel}" data-sel="${i}"><span class="rp-h">${x.hour}</span><span class="rp-t">${clock(x.ts)} · L${x.level}</span><span class="rp-bars" aria-hidden="true"><i class="h" style="height:${100 * x.A / x.n}%"></i><i class="m" style="height:${100 * x.B / x.n}%"></i></span><span class="rp-s"><span class="pollux">${x.A}</span>–<span class="castor">${x.B}</span></span></button></li>`; }).join('')}</ul>
    <div class="rp-detail">${chart(win, sel - a0).replace(/data-pick="(\d+)"/g, (m, i) => `data-pick="${+i + a0}"`)}
      <div class="rp-head"><b>#${h.hour}</b><span class="dim">${clock(h.ts)}</span><span><span class="pollux">Pollux ${h.A}/${h.n}</span> · <span class="castor">Castor ${h.B}/${h.n}</span></span><a class="more" href="/hours/${h.hour}">Every tool call ${ARROW(15)}</a></div>
      <div class="scroll-x"><table class="rp-table"><thead><tr><th class="mlabel">Question</th><th class="mlabel">Answer key</th><th class="mlabel pollux">Pollux</th><th class="mlabel castor">Castor</th></tr></thead><tbody>
      ${(d.questions || []).map(q => `<tr><td><span class="mlabel">${kl(q.kind)}</span><span class="rp-q">${linked(q.q)}</span></td><td class="key" data-l="Answer key">${val(q.key)}</td><td data-l="Pollux"><span class="vd">${mark(q.A.ok, 'Pollux')}${val(q.A.answer)}</span></td><td data-l="Castor"><span class="vd">${q.B ? mark(q.B.ok, 'Castor') + val(q.B.answer) : ''}</span></td></tr>`).join('')}
      </tbody></table></div></div></div></div>`;
    $$('[data-sel]', el).forEach(b => b.onclick = () => { sel = +b.dataset.sel; render(); });
    $$('[data-pick]', el).forEach(g => g.onclick = () => { sel = +g.dataset.pick; render(); });
  };
  await render();
}
function diffLines(a, b) {
  /* line diff in order (longest common subsequence): dropped lines sit where they were, added lines where they are */
  const A = (a || '').split('\n').map(x => x.trimEnd()).filter(x => x.trim()), B = (b || '').split('\n').map(x => x.trimEnd()).filter(x => x.trim());
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i].trim() === B[j].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i].trim() === B[j].trim()) { out.push({ k: 'same', l: B[j] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: 'del', l: A[i++] });
    else out.push({ k: 'add', l: B[j++] });
  }
  while (i < n) out.push({ k: 'del', l: A[i++] });
  while (j < m) out.push({ k: 'add', l: B[j++] });
  return out;
}
const REAL_TOPICS = new Set(['0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607', '0x0a44ef75df69c534f43cd6c1aa3ef8983065fe5fe79ef9e79f6494e6f258c259', '0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455', '0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df', '0xf8d37a90738ae063b8b8058b66f5880cf3cf7ab0c5d4fa78219696591dfbfb67', '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef']);
function checkedNotes(text) {
  if (!text) return '<pre class="notes mono">(empty: Pollux has not written anything yet)</pre>';
  let bad = 0;
  const lines = text.split('\n').map(l => {
    const hs = (l.match(/0x[0-9a-fA-F]{64}/g) || []).filter(h => !REAL_TOPICS.has(h.toLowerCase()));
    if (!hs.length) return esc(l);
    bad++; return `<mark class="nb-flag" title="No factory or curve event has this topic">${esc(l)}</mark>`;
  });
  return (bad ? `<p class="nb-check"><span aria-hidden="true">⊗</span> Checked against the chain: ${bad === 1 ? 'the marked line names' : 'marked lines name'} an event topic that the launchpad never emits. ${bad === 1 ? 'It stays' : 'They stay'} in, as Pollux wrote ${bad === 1 ? 'it' : 'them'}.</p>` : `<p class="nb-check ok"><span aria-hidden="true">✓</span> Checked against the chain: every event topic in these notes is one the launchpad really emits.</p>`) + `<pre class="notes mono">${lines.join('\n')}</pre>`;
}
function notebookTabs(el, nb) {
  let tab = 'h';
  const diff = diffLines(nb.previous, nb.text), added = diff.filter(d => d.k === 'add').length, dropped = diff.filter(d => d.k === 'del').length;
  const render = () => {
    el.innerHTML = `<div class="panel nb-panel"><div class="panel-bar nb-tabs" role="tablist">
      <button role="tab" type="button" aria-selected="${tab === 'h'}" data-tab="h">Pollux's notebook</button><button role="tab" type="button" aria-selected="${tab === 'm'}" data-tab="m">Castor's notebook</button><button role="tab" type="button" aria-selected="${tab === 'd'}" data-tab="d">What changed after hour ${nb.hour}</button>
      <span class="mlabel nb-file">${tab === 'm' ? 'nothing to read' : `NOTES_H${String(nb.hour).padStart(2, '0')}.MD · ${N(nb.chars)} characters`}</span></div>
      ${tab === 'h' ? `<div class="nb-page h">${checkedNotes(nb.text)}</div>` : ''}
      ${tab === 'm' ? `<div class="nb-page m"><p class="nb-empty">Empty.</p><p>Castor starts every hour with the same prompt and nothing else. Whatever he learned last hour is gone.</p><div class="rules" aria-hidden="true"></div></div>` : ''}
      ${tab === 'd' ? `<div class="nb-page d"><p class="dim nb-sum">${added} lines added, ${dropped} dropped</p><ul class="diff mono">${diff.map(r => `<li class="${r.k}">${esc(r.l)}</li>`).join('')}</ul></div>` : ''}
    </div>`;
    $$('[data-tab]', el).forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  };
  render();
}
const noRecord = msg => `<div class="panel"><div class="panel-bar"><span class="mlabel">${msg || 'The first hour is being played. The record opens when it is graded.'}</span></div></div>`;

/* ---------- pages ---------- */
async function home() {
  let duel = null, nb = null;
  try { duel = await get('/data/duel.json'); } catch (e) {}
  const steps = $('[data-steps]');
  const last = duel && duel.hours && duel.hours[0];
  if (last) {
    window.__twinLast = last;
    window.dispatchEvent(new CustomEvent('twin:hour', { detail: last }));
    $('[data-ticket]').innerHTML = ticket(last, duel);
    const ms = $('[data-mscore]'); ms.hidden = false;
    ms.innerHTML = `<span class="mlabel">Hour ${last.hour}</span><span class="pollux">Pollux ${last.A}/${last.n}</span><span class="castor">Castor ${last.B}/${last.n}</span>`;
    $('[data-strip]').innerHTML = strip(duel.hours);
    $$('[data-open-hour]').forEach(a => { a.href = `/hours/${last.hour}`; if (a.classList.contains('btn')) a.innerHTML = `Open hour ${last.hour} ${ARROW()}`; });
    $('[data-pill-q]').textContent = ` · ${last.n} questions an hour`;
    await recordPanel($('[data-record]'), duel);
    const say = (k, t) => { const s = $(`[data-say-${k}]`); s.textContent = t; s.hidden = false; setTimeout(() => s.hidden = true, 3200); };
    $('.plate.h').onclick = () => say('h', `Hour ${last.hour}: ${last.A} of ${last.n} right. I read my notes first.`);
    $('.plate.m').onclick = () => say('m', `Hour ${last.hour}: ${last.B} of ${last.n} right. I remember nothing of hour ${last.hour - 1}.`);
  } else {
    $('[data-ticket]').innerHTML = `<div class="ticket"><div class="t-head"><span class="mlabel">Hour 0 scorecard</span><span class="mlabel">being played</span></div><div class="t-score"><div><span class="pollux">Pollux</span><b class="pollux">–</b></div><div><span class="castor">Castor</span><b class="castor">–</b></div></div><p class="dim" style="padding:14px 18px">The first hour is being played now. Its questions, keys and both answers appear here when it is graded.</p></div>`;
  }
  try { nb = await get('/data/notebook.json'); } catch (e) {}
  if (nb && nb.hour !== null) notebookTabs($('[data-notebook]'), nb); else $('[data-notebook]').innerHTML = noRecord('The notebook is empty until the first hour is graded.');
  const q = last ? last.n : 6, c = CALLS[(duel && duel.level && duel.level.level) || 1];
  const S = [
    ['01 · Questions', `${q} fresh questions`, last ? `Built from the launchpad factory's logs up to block ${N((await detailOf(last.hour)).head || 0)}.` : 'Built from the launchpad factory\'s logs of the last hour.'],
    ['02 · Keys', 'Keys before answers', 'Every key is computed from chain data by a script, with its evidence, before either agent starts.'],
    ['03 · Answers', 'Same tools, same budget', `Up to ${c} tool calls per question for each agent. Pollux also reads his notebook.`],
    ['04 · Grading', 'Exact match', last ? `Hour ${last.hour}: Pollux ${last.A} of ${last.n}, Castor ${last.B} of ${last.n}.` : 'A script compares each answer with its key.'],
    ['05 · Notes', 'Pollux rewrites his notes', nb && nb.hour !== null ? `After hour ${nb.hour}: ${N(nb.chars)} characters, mistakes included.` : 'At most 250 words, mistakes included. Castor keeps nothing.'],
  ];
  const PIX = ['chain', 'key', 'agents', 'check', 'note'];
  steps.innerHTML = S.map((s, i) => `<li class="rv">${pixel(PIX[i])}<span class="mlabel">${s[0]}</span><h3>${s[1]}</h3><p>${s[2]}</p></li>`).join('');
  const origin = location.origin;
  const term = [
    [`curl -s ${origin}/data/duel.json | jq '.totals'`, duel ? JSON.stringify(duel.totals, null, 2) : '{ }'],
    [`curl -s ${origin}/data/seal/${last ? last.hour : 0} | shasum -a 256`, duel && duel.seals ? '(compare with the sha256 of that hour in /data/seals.json)' : '(the first seal is written when hour 0 is graded)'],
  ];
  $('[data-term]').innerHTML = term.map(([c, o]) => `<span class="t-p">$</span> <span class="t-c">${esc(c)}</span>\n<span class="t-o">${esc(o)}</span>\n`).join('\n');
  $('[data-copy-term]').onclick = e => navigator.clipboard?.writeText(term.map(t => t[0]).join('\n')).then(() => { e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy', 1600); });
  if (duel && duel.model_name) $('[data-model]').textContent = duel.model_name + ' · temperature 0';
  teachHome(last);
  if (last) { const ca = $('[data-closer-a]'); if (ca) ca.textContent = `Open hour ${last.hour}.`; }
}
const detailCache = {};
async function detailOf(h) { if (!detailCache[h]) { try { detailCache[h] = await get(`/data/hours/${h}.json`); } catch (e) { detailCache[h] = {}; } } return detailCache[h]; }
function pixel(name) {
  const P = { chain: ['0110110', '1001001', '1001001', '0110110', '0000000', '0110110', '1001001'], key: ['0011100', '0100010', '0100010', '0011100', '0001000', '0001110', '0001100'],
    agents: ['0100010', '1110111', '0100010', '0000000', '1110111', '1110111', '1110111'], check: ['0000000', '0000001', '0000010', '1000100', '0101000', '0010000', '0000000'], note: ['1111110', '1000010', '1011010', '1000010', '1011010', '1000010', '1111110'] }[name];
  const s = 6;
  return `<svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true" class="pixel">${P.map((r, y) => [...r].map((b, x) => `<circle cx="${x * s + 3}" cy="${y * s + 3}" r="${b === '1' ? 2.2 : 0.7}" class="${b === '1' ? 'on' : 'off'}"/>`).join('')).join('')}</svg>`;
}
async function teachHome(last) {
  let les = null; try { les = await get('/data/lessons.json'); } catch (e) {}
  const soon = $('[data-teach-soon]'); if (soon) soon.hidden = !!CA;
  if (CA) $$('[data-ca-status]').forEach((el, i) => { el.textContent = `${String(i + 3).padStart(2, '0')} · Live`; });
  if (last) { $('[data-teach-a]').textContent = `Pollux got ${last.A} of ${last.n} in hour ${last.hour}.`; $('[data-teach-b]').textContent = last.A < last.n ? 'Teach him what he missed.' : 'Teach him something harder.'; }
  const list = (les && les.lessons) || [];
  const burned = list.reduce((acc, l) => acc + BigInt(l.burned || '0'), 0n);
  $('[data-burned]').textContent = N(Number(burned / 10n ** 18n));
  $('[data-lessons]').textContent = N(list.length);
  $('[data-kept]').textContent = `${list.filter(l => l.status === 'kept').length} kept so far`;
  const board = $('[data-teach-board]');
  const label = st => st === 'queued' ? 'Waiting' : st === 'testing' ? 'Being tested' : st[0].toUpperCase() + st.slice(1);
  const shown = list.filter(l => l.status !== 'filtered').slice(-2).reverse();
  if (board && shown.length) board.insertAdjacentHTML('afterbegin', shown.map(l => `<div class="rv"><div class="version"><div><h3>#${l.id}</h3><p class="meta"><span class="lesson-st ${l.status}">${label(l.status)}</span><br>by ${short(l.teacher)}</p></div><div><p class="lesson-text">${esc(l.text)}</p><p class="meta">${l.hours.length ? `With it ${l.with_ok} of ${l.n}, Pollux alone ${l.without_ok} of ${l.n} · tested in hours ${l.hours.map(h => `<a href="/hours/${h}">${h}</a>`).join(', ')}` : 'Not tested yet'}</p><p class="meta"><a href="${EXPLORER}/tx/${l.tx}" target="_blank" rel="noreferrer">Burn transaction</a></p></div></div></div>`).join(''));
}

async function hoursPage() {
  const el = $('[data-hours]');
  let duel; try { duel = await get('/data/duel.json'); } catch (e) { el.innerHTML = noRecord(); return; }
  if (!duel.hours.length) { el.innerHTML = noRecord(); return; }
  const tot = duel.totals;
  el.innerHTML = `<div class="panel"><div class="panel-bar rp-bar"><span class="mlabel">All ${tot.hours} hours</span><span><b class="pollux">Pollux ${tot.A}/${tot.n}</b> <span class="dim">${pct(tot.A, tot.n)}</span></span><span><b class="castor">Castor ${tot.B}/${tot.n}</b> <span class="dim">${pct(tot.B, tot.n)}</span></span><span>ahead ${tot.ahead} · tied ${tot.tied} · behind ${tot.behind}</span></div>
  <div class="scroll-x"><table class="rp-table hours-table"><thead><tr><th class="mlabel">Hour</th><th class="mlabel">Graded</th><th class="mlabel">Level</th><th class="mlabel pollux">Pollux</th><th class="mlabel castor">Castor</th><th class="mlabel">Questions</th><th class="mlabel">Seal</th></tr></thead><tbody>
  ${duel.hours.map(h => `<tr><td><a class="more" href="/hours/${h.hour}">#${h.hour}</a></td><td class="mono">${when(h.ts)}</td><td>L${h.level}</td><td class="pollux">${h.A}/${h.n}</td><td class="castor">${h.B}/${h.n}</td><td class="kinds-dots">${h.kinds.map(k => `<span title="${kl(k.kind)}">${mark(k.A, 'Pollux')}${mark(k.B, 'Castor')}</span>`).join('')}</td><td><a class="proof" href="/hours/${h.hour}#seal">check</a></td></tr>`).join('')}
  ${(duel.missed || []).map(m => `<tr class="missed"><td>#${m.hour}</td><td class="mono">${when(m.ts)}</td><td colspan="5" class="dim">missed: ${esc(m.why)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
}

function evidenceHtml(ev) {
  if (!Array.isArray(ev)) return '';
  return `<ul class="evidence">${ev.map(e => {
    if (e.tx) return `<li><span class="dim">${esc(e.what)}</span> <a class="mono proof" href="${EXPLORER}/tx/${e.tx}?tab=logs" target="_blank" rel="noreferrer">tx ${short(e.tx)} · log ${e.logIndex} · block ${N(e.block)}</a></li>`;
    if (e.getLogs) return `<li><span class="dim">${esc(e.what)}:</span> <span class="mono">getLogs(address ${Array.isArray(e.getLogs.address) ? e.getLogs.address.map(short).join(', ') : short(e.getLogs.address)}, topics [${(e.getLogs.topics || []).map(t => t ? short(t) : 'null').join(', ')}], blocks ${N(e.getLogs.fromBlock)}–${N(e.getLogs.toBlock)}) → ${N(e.count)}</span></li>`;
    if (e.eth_call) return `<li><span class="dim">${esc(e.what)}:</span> <span class="mono">eth_call(to ${short(e.eth_call.to)}, data ${e.eth_call.data}) at block ${N(e.block)}</span></li>`;
    return `<li><span class="dim">${esc(e.what || '')}</span> <span class="mono">${esc(JSON.stringify(e.addresses || e).slice(0, 300))}</span></li>`;
  }).join('')}</ul>`;
}
function traceHtml(arm, who) {
  if (!arm) return '';
  return `<details class="trace"><summary><span class="mlabel ${who.toLowerCase()}">${who}</span> ${arm.calls} tool call${arm.calls === 1 ? '' : 's'}</summary><ol class="mono">${(arm.trace || []).map(s => `<li><b>${esc(s.tool)}</b>(${esc(JSON.stringify(s.args)).slice(0, 400)})<br><span class="dim">→ ${esc(s.out)}</span></li>`).join('')}<li><b>answer</b>(${esc(arm.answer ?? '')})</li></ol></details>`;
}
async function hourPage() {
  const el = $('[data-hour]');
  const h = +(location.pathname.match(/\/hours\/(\d+)/) || location.search.match(/h=(\d+)/) || [0, -1])[1];
  let d; try { d = await get(`/data/hours/${h}.json`); } catch (e) { el.innerHTML = `<div class="shead"><div class="shead-main"><h2><span class="ln">Hour ${h >= 0 ? h : ''} is not on the record.</span></h2></div></div>` + noRecord('It may still be playing. Every hour appears when it is graded.'); return; }
  document.title = `Hour ${d.hour} · Twinclue`;
  const s = d.score, lead = s.A > s.B ? 'Pollux ahead.' : s.B > s.A ? 'Castor ahead.' : 'Tied.';
  const LV = { 1: 'Lookup', 2: 'Trace', 3: 'Investigate' };
  const callHtml = c => {
    const a = c.args || {}, isRpc = c.tool === 'rpc' && a.method;
    const call = isRpc ? `<b>rpc</b> ${esc(a.method)}(${esc(JSON.stringify(a.params ?? []))})` : `<b>${esc(c.tool)}</b>(${esc(JSON.stringify(a)).slice(0, 600)})`;
    return `<li><p class="call mono">${call}</p><p class="out mono">${esc(String(c.out ?? '')).slice(0, 600)}</p></li>`;
  };
  const arm = (r, who, cls) => !r ? '' : `<section class="arm ${cls}"><header><b class="${cls === 'p' ? 'pollux' : 'castor'}">${who}</b><span class="dim">${r.calls} tool call${r.calls === 1 ? '' : 's'}</span></header>
    <div class="arm-v">${mark(r.ok, who)}<div><p>${r.answer === null || r.answer === undefined || r.answer === '' ? 'No answer' : `Answered <span class="mono">${esc(String(r.answer)).slice(0, 80)}</span>`}</p><p class="dim">${r.ok ? 'Matches the key' : 'Does not match the key'}</p></div></div>
    <ol class="arm-calls">${(r.trace || []).map(callHtml).join('')}</ol></section>`;
  el.innerHTML = `<div class="hr-top"><span class="mlabel">Hour ${d.hour} of the duel</span><span class="mlabel">Graded ${when(d.ts)}</span></div>
    <div class="hr-main"><h1 class="hr-h"><span class="mask"><span class="ln">Hour ${d.hour}.</span></span><span class="mask"><span class="ln b">${lead}</span></span></h1>
      <div class="hr-score"><div><span class="mlabel pollux">Pollux</span><b class="pollux">${s.A}/${s.n}</b></div><div><span class="mlabel castor">Castor</span><b class="castor">${s.B}/${s.n}</b></div></div></div>
    <p class="hr-meta"><span>Questions drawn up to block <span class="mono">${N(d.head)}</span></span><span class="mono">${esc(d.model_name || d.model || '')}</span><span>Temperature 0</span><span>Level ${d.level} · ${LV[d.level] || ''}</span><span class="hr-nav">${d.hour > 0 ? `<a href="/hours/${d.hour - 1}">← Hour ${d.hour - 1}</a>` : ''}<a href="/hours/${d.hour + 1}">Hour ${d.hour + 1} →</a></span></p>
    <div class="hr-seal"><span class="mlabel">Seal</span><span class="mono hr-sha">${d.seal ? d.seal.sha256.slice(0, 18) + '…' + d.seal.sha256.slice(-8) : 'Not sealed yet.'}</span>${d.seal ? '<button type="button" class="btn btn-line btn-sm" data-check-top>Check the seal</button>' : ''}<a class="more" href="/how#seals">What a seal covers</a></div>
    <details class="hr-notes"><summary>The notes Pollux read this hour${d.hour > 0 ? `, written after hour ${d.hour - 1}` : ''}</summary>${checkedNotes(d.notebook_read || '')}</details>
    <p class="dim hr-cut">Tool outputs are stored cut to 240 characters. The agents saw them in full, up to 3,000.</p>
    <div class="hour-qs">${d.questions.map((q, i) => `<article class="hq2 rv" id="q${i + 1}">
      <div class="hq2-top"><div><span class="mlabel">${String(i + 1).padStart(2, '0')} · ${kl(q.kind)} · L${q.level}${q.retention ? ' · retention' : ''}</span><p class="hq2-q">${linked(q.q)}</p></div>
        <div><span class="mlabel">Answer key</span><p class="hq2-key mono">${val(q.key)}</p><span class="mlabel">Evidence</span>${evidenceHtml(q.evidence)}</div></div>
      <div class="hq2-arms">${arm(q.A, 'Pollux', 'p')}${arm(q.B, 'Castor', 'c')}</div></article>`).join('')}</div>
    ${d.skipped && d.skipped.length ? `<p class="note">Skipped this hour: ${d.skipped.map(esc).join('; ')}</p>` : ''}
    <div class="hour-nb"><div class="panel"><div class="panel-bar"><span class="mlabel">What Pollux read this hour</span></div><pre class="notes mono">${esc(d.notebook_read || '(nothing yet: hour ' + d.hour + ' started with an empty notebook)')}</pre></div>
    <div class="panel"><div class="panel-bar"><span class="mlabel">His notebook after this hour</span></div><pre class="notes mono">${esc(d.notebook_after || '')}</pre></div></div>
    <div class="panel seal-box" id="seal"><div class="panel-bar"><span class="mlabel">Seal of hour ${d.hour}</span><button type="button" class="btn btn-solid btn-sm" data-check-seal>Check this seal</button></div>
      <dl class="harness"><div><dt class="mlabel">sha256</dt><dd class="mono">${d.seal ? d.seal.sha256 : 'not sealed yet'}</dd></div><div><dt class="mlabel">previous chain</dt><dd class="mono">${d.seal ? d.seal.prev : ''}</dd></div><div><dt class="mlabel">chain</dt><dd class="mono">${d.seal ? d.seal.chain : ''}</dd></div></dl>
      <pre class="mono code" data-seal-res>curl -s ${location.origin}/data/seal/${d.hour} | shasum -a 256</pre></div>`;
  const top = $('[data-check-top]');
  if (top) top.onclick = () => { $('#seal').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('[data-check-seal]').click(); };
  const btn = $('[data-check-seal]');
  if (btn) btn.onclick = async () => {
    const out = $('[data-seal-res]'); out.textContent = 'Hashing…';
    try {
      const text = await get(`/data/seal/${d.hour}`), h1 = await sha256(text), ch = await sha256(d.seal.prev + h1);
      out.textContent = `sha256 of /data/seal/${d.hour}: ${h1}\n${h1 === d.seal.sha256 ? 'matches the seal ✓' : 'DOES NOT match the seal ✗'}\nchain: ${ch}\n${ch === d.seal.chain ? 'matches the chain ✓' : 'DOES NOT match the chain ✗'}`;
    } catch (e) { out.textContent = 'Could not check: ' + e.message; }
  };
}
async function notebookPage() {
  const el = $('[data-notebook-full]');
  let nb, duel; try { [nb, duel] = await Promise.all([get('/data/notebook.json'), get('/data/duel.json')]); } catch (e) { el.innerHTML = noRecord('The notebook is empty until the first hour is graded.'); return; }
  const score = {}; (duel.hours || []).forEach(h => { score[h.hour] = h; });
  const hours = nb.history.map(x => x.hour).sort((x, y) => y - x);
  const text = {};
  const notesOf = async h => {
    if (h < 0) return '';
    if (text[h] === undefined) { try { const r = await fetch(`/data/seal/${h}`); const t = await r.text(); const i = t.indexOf('\n#notebook\n'); text[h] = i >= 0 ? t.slice(i + 11).replace(/\n$/, '') : ''; } catch (e) { text[h] = null; } }
    return text[h];
  };
  el.innerHTML = `<div data-nbt></div><div class="versions" data-versions></div><p class="nb-more-row"><button type="button" class="btn btn-line" data-older hidden>Older versions</button></p><p class="rv"><a class="more" href="/data/notebook.json">The same data as JSON ${ARROW(15)}</a></p>`;
  notebookTabs($('[data-nbt]'), nb);
  const box = $('[data-versions]'), older = $('[data-older]');
  let at = 0;
  const more = async () => {
    const batch = hours.slice(at, at + 10); at += batch.length;
    await Promise.all(batch.flatMap(h => [notesOf(h), notesOf(h - 1)]));
    box.insertAdjacentHTML('beforeend', batch.map(h => {
      const cur = text[h], prev = text[h - 1] ?? '', me = score[h], next = score[h + 1];
      if (cur === null) return `<div class="version same"><h2>After hour ${h}</h2><p class="meta">This version could not be loaded. <a href="/data/seal/${h}">Open its seal text</a>.</p></div>`;
      const d = diffLines(prev, cur), add = d.filter(r => r.k === 'add').length, del = d.filter(r => r.k === 'del').length;
      const wrote = me ? `Written after hour ${h}, which Pollux scored ${me.A}/${me.n}.` : `Written after hour ${h}.`;
      const read = next ? `Read in hour ${h + 1}: <a href="/hours/${h + 1}">Pollux ${next.A}/${next.n}, Castor ${next.B}/${next.n}</a>.` : `Not read yet. Hour ${h + 1} will read it.`;
      if (h > 0 && !add && !del) return `<div class="version same"><h2>After hour ${h}</h2><p class="meta">No change from the notebook written after hour ${h - 1}. ${read}</p></div>`;
      const changed = d.filter(r => r.k !== 'same');
      return `<div class="version"><div><h2>After<br>hour ${h}</h2><p class="meta">${wrote}<br>${read}</p><p class="meta">${h === 0 ? 'The first notebook.' : `${add} line${add === 1 ? '' : 's'} added, ${del} dropped`}</p></div>
        <div><ul class="diff mono">${(h === 0 ? d : changed).map(r => `<li class="${r.k}">${esc(r.l) || ' '}</li>`).join('')}</ul>
        ${h === 0 ? '' : `<details class="whole"><summary>The whole notebook, ${cur.split('\n').length} lines</summary><pre class="notes mono">${esc(cur)}</pre></details>`}</div></div>`;
    }).join(''));
    older.hidden = at >= hours.length;
  };
  older.onclick = () => { older.disabled = true; more().finally(() => { older.disabled = false; }); };
  await more();
}

/* holder sign-in (personal_sign, no transaction) */
async function signIn() {
  const eth = window.ethereum; if (!eth) throw new Error('No wallet found in this browser.');
  const [a] = await eth.request({ method: 'eth_requestAccounts' });
  const { message } = await post('/api/nonce', { address: a });
  const signature = await eth.request({ method: 'personal_sign', params: [message, a] });
  const r = await post('/api/verify', { address: a, signature });
  session = r; localStorage.setItem('tc_session', JSON.stringify(r)); return r;
}
async function meBox(el, onChange) {
  let me; try { me = await get('/api/me'); } catch (e) { me = { tier: 'visitor', cases: { used: 0, limit: 3 } }; }
  el.innerHTML = `<div class="me"><span class="mlabel">${me.address ? short(me.address) + ' · ' + (me.tier === 'holder' ? 'holder' : 'not a holder yet') : 'visitor'}</span><span class="dim">${me.cases.used} of ${me.cases.limit} cases today</span>${me.address ? '<button type="button" class="btn btn-line btn-sm" data-out>Sign out</button>' : `<button type="button" class="btn btn-line btn-sm" data-in>Holder? Sign in</button>`}</div>`;
  const i = $('[data-in]', el), o = $('[data-out]', el);
  if (i) i.onclick = async () => { try { await signIn(); meBox(el, onChange); onChange && onChange(); } catch (e) { alert(e.message); } };
  if (o) o.onclick = () => { session = null; localStorage.removeItem('tc_session'); meBox(el, onChange); };
  return me;
}

async function casePage() {
  const el = $('[data-case]');
  const id = (location.pathname.match(/\/case\/([a-z0-9]{6,40})/) || [])[1];
  if (id) return caseView(el, id);
  let L = { launches: [] }; try { L = await get('/data/launches.json'); } catch (e) {}
  const kinds = ['snipers', 'creator_sold', 'first_buyer', 'creator', 'top_holder', 'graduated', 'tax', 'buys_100', 'sells_1000', 'repeat_buyers', 'curve', 'launch_block'];
  const recent = (L.launches || []).slice(0, 6);
  el.innerHTML = `<div class="case"><form class="panel case-form" data-form novalidate>
    <label class="case-field"><span class="mlabel">Token address</span><input class="mono" data-tok placeholder="0x… (last 10 days)" spellcheck="false" autocomplete="off" maxlength="42" list="case-launches"><datalist id="case-launches">${(L.launches || []).slice(0, 60).map(x => `<option value="${x.token}">block ${N(x.block)}${x.graduated ? ' · graduated' : ''}</option>`).join('')}</datalist></label>
    ${recent.length ? `<p class="case-quick dim">Or take one of the newest: ${recent.map(x => `<button type="button" class="mono" data-pick="${x.token}">${short(x.token)}</button>`).join('')}</p>` : ''}
    <fieldset class="case-kinds"><legend class="mlabel">Question</legend><div class="pick">${kinds.map((k, i) => `<label class="${i ? '' : 'on'}"><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}>${kl(k)}</label>`).join('')}</div></fieldset>
    <div class="case-go"><button class="btn btn-solid" type="submit">Start the case</button><p class="dim" data-msg></p></div>
    <div class="case-holder" data-ch></div>
    <p class="case-same dim">Same model, prompt, tools and budget as the hourly duel. Pollux reads his notebook as it is now; Castor reads nothing.</p></form><div aria-live="polite"></div></div>
    <section class="case-board" aria-labelledby="board"><div class="shead-bar"><span class="mlabel" id="board">Visitor cases</span><span class="mlabel">Latest</span></div><div class="case-board-in"><div><p class="case-tally" data-tally>No visitor cases yet.</p><p class="dim">Questions picked by visitors, not by us. Cases are kept apart from the hourly record and never change Pollux's notebook.</p></div><ol class="case-recent" data-recent></ol></div></section>`;
  const form = $('[data-form]'), tok = $('[data-tok]'), msg = $('[data-msg]');
  $$('[data-pick]', el).forEach(bt => bt.onclick = () => { tok.value = bt.dataset.pick; tok.focus(); });
  $$('.pick label', el).forEach(lb => lb.querySelector('input').onchange = () => $$('.pick label', el).forEach(x => x.classList.toggle('on', x.querySelector('input').checked)));
  const ch = $('[data-ch]');
  const holderBox = async () => {
    let me = null; try { me = await get('/api/me'); } catch (e) {}
    if (me) msg.textContent = `${me.cases.limit - me.cases.used} of ${me.cases.limit} ${me.tier === 'holder' ? 'holder' : 'free'} cases left today`;
    if (me && me.address) { ch.innerHTML = `<p class="dim">${short(me.address)} · ${me.tier === 'holder' ? 'holder: 20 cases a day.' : 'not a holder yet: 3 cases a day.'}</p><button type="button" class="btn btn-line btn-sm" data-out>Sign out</button>`; $('[data-out]').onclick = () => { session = null; localStorage.removeItem('tc_session'); holderBox(); }; }
    else { ch.innerHTML = `<p class="dim">Hold 100,000 $TWIN or more? Sign with your wallet for 20 cases a day.</p><button type="button" class="btn btn-line btn-sm" data-in>Sign with wallet</button><p class="dim case-holder-note">Signing sends nothing and costs nothing.</p>`; $('[data-in]').onclick = async () => { try { await signIn(); holderBox(); } catch (e) { alert(e.message); } }; }
  };
  holderBox();
  form.onsubmit = async e => {
    e.preventDefault();
    const token = tok.value.trim().toLowerCase(), kind = (form.querySelector('input[name=kind]:checked') || {}).value;
    if (!/^0x[0-9a-f]{40}$/.test(token)) { msg.textContent = 'Paste a token address from the launchpad, or take one of the newest.'; return; }
    msg.textContent = 'Opening…';
    try { const r = await post('/api/case', { token, kind }); location.href = `/case/${r.id}`; } catch (er) { msg.textContent = er.message; }
  };
  try {
    const c = await get('/data/cases.json');
    if (c.length) {
      const a = c.filter(x => x.A).length, b = c.filter(x => x.B).length;
      $('[data-tally]').textContent = `Pollux right on ${a} of ${c.length}, Castor on ${b}.`;
      $('[data-recent]').innerHTML = c.slice(0, 12).map(x => `<li><a href="/case/${x.id}"><span class="label">${kl(x.kind)}</span><span class="mono">${short(x.token)}</span><span class="holmes">${mark(x.A, 'Pollux')}<span aria-hidden="true">Pollux</span></span><span class="moriarty">${mark(x.B, 'Castor')}<span aria-hidden="true">Castor</span></span><span class="dim">${x.t ? when(x.t) : ''}</span></a></li>`).join('');
    }
  } catch (e) {}
}
async function caseView(el, id) {
  const tick = async () => {
    let r; try { r = await get(`/api/case/${id}`); } catch (e) { el.innerHTML = noRecord('No such case.'); return; }
    const res = r.result || {};
    if (r.status === 'new') { el.innerHTML = noRecord('Waiting for the runner. Cases run between the hourly rounds; this page updates by itself.'); return setTimeout(tick, 4000); }
    if (r.status === 'running') { el.innerHTML = `<div class="panel"><div class="panel-bar"><span class="mlabel">Case ${id} · both agents are working</span></div><div class="case-body"><p class="hq-q">${linked(res.q || '')}</p><p><span class="mlabel">Key commitment</span><br><span class="mono">sha256(key|salt) = ${res.commit}</span></p><p class="dim">The key and its salt open when both agents have answered.</p></div></div>`; return setTimeout(tick, 4000); }
    if (r.status === 'refused' || r.status === 'failed') { el.innerHTML = noRecord(`This case could not run: ${esc(res.why || r.status)}.`); return; }
    const check = await sha256(`${String(res.key).toLowerCase()}|${res.salt}`);
    el.innerHTML = `<article class="panel hq"><div class="panel-bar"><span class="mlabel">Case ${id} · ${kl(res.kind)} · L${res.level}</span><span class="hq-marks">${mark(res.A.ok, 'Pollux')}<span class="pollux">P</span> ${mark(res.B.ok, 'Castor')}<span class="castor">C</span></span></div>
    <div class="hq-body"><p class="hq-q">${linked(res.q)}</p><div class="hq-grid"><div><span class="mlabel">Answer key</span><p class="hq-key">${val(res.key)}</p>${evidenceHtml(res.evidence)}<p class="mono small">commit ${res.commit}<br>salt ${res.salt}<br>${check === res.commit ? 'sha256(key|salt) matches the commitment ✓' : 'commitment mismatch ✗'}</p></div>
    <div><span class="mlabel pollux">Pollux</span><p class="vd">${mark(res.A.ok, 'Pollux')} ${val(res.A.answer)}</p>${traceHtml(res.A, 'Pollux')}</div><div><span class="mlabel castor">Castor</span><p class="vd">${mark(res.B.ok, 'Castor')} ${val(res.B.answer)}</p>${traceHtml(res.B, 'Castor')}</div></div></div></article><p><a class="btn btn-line" href="/case">Open another case</a></p>`;
  };
  tick();
}

/* the burn, from the page: one plain ERC-20 transfer of $TWIN to the dead address, then the hash is sent with the text */
const DEAD = '0x000000000000000000000000000000000000dEaD';
const textRule = (t, lines) => !t.trim() ? 'Write something first.' : /[^\x20-\x7e\n]/.test(t) || (!lines && /\n/.test(t)) ? 'Plain text only (letters, digits and punctuation).' : /https?:|:\/\/|www\.|t\.me\/|discord\.gg|\.(com|io|xyz|org|net|app)\b/i.test(t) ? 'No links.' : /@/.test(t) ? 'No handles.' : null;
async function walletBurn(need) {
  const eth = window.ethereum; if (!eth) throw new Error('No wallet found in this browser. Use a wallet browser, or burn by hand and paste the hash below.');
  const [from] = await eth.request({ method: 'eth_requestAccounts' });
  try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x1237' }] }); }
  catch (e) {
    if (e && (e.code === 4902 || /unrecognized|not added/i.test(e.message || ''))) await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x1237', chainName: 'Robinhood Chain', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://robinhood-rpc.publicnode.com', 'https://rpc.mainnet.chain.robinhood.com'], blockExplorerUrls: [EXPLORER] }] });
    else throw e;
  }
  const amt = (BigInt(need) * 10n ** 18n).toString(16).padStart(64, '0');
  const data = '0xa9059cbb' + DEAD.slice(2).toLowerCase().padStart(64, '0') + amt;
  return eth.request({ method: 'eth_sendTransaction', params: [{ from, to: CA, data }] });
}
function burnForm(el, kind) {
  const isTeach = kind === 'teach', need = isTeach ? 100000 : 250000, max = isTeach ? 600 : 1800;
  const rules = isTeach
    ? ['One lesson, at most 600 characters of plain text on one line, sent with the burn.', 'Links, @handles and anything but plain printable text are not tested.', 'One lesson is tested at a time, oldest first, over two hours. The result is published either way.', 'Kept lessons are read after Pollux\'s own notes, the newest ten. Castor never reads them.']
    : ['One notebook, up to 1,800 characters of plain text, line breaks allowed.', 'Links, @handles and anything but plain printable text are not played.', 'Three notebooks play at a time, oldest first, for 24 hours each. A notebook never changes while it plays.', 'Every score is set beside Pollux and Castor on exactly the questions that notebook answered.'];
  el.innerHTML = `<ul class="burn-rules">${rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
  <div class="panel case-form burn-form"><div class="case-body">
    <label><span class="mlabel">${isTeach ? 'Your lesson' : 'Your notebook'}</span><textarea data-text rows="${isTeach ? 4 : 10}" maxlength="${max}" placeholder="${isTeach ? 'For example: to find a token\'s creator, read topic 3 of the factory\'s launch log for that token.' : 'NOTES:\n- What you would tell an agent before it answers questions about Robinhood Chain launches.'}"></textarea></label>
    <div class="burn-go"><button type="button" class="btn btn-solid" data-burn ${CA ? '' : 'disabled'}>${CA ? `Burn ${N(need)} $TWIN and ${isTeach ? 'teach' : 'enter'}` : `Opens when $TWIN is live`}</button><span class="dim" data-count>0 of ${N(max)} characters</span></div>
    <p class="dim" data-msg>${CA ? `The burn is one transfer of ${N(need)} $TWIN from your wallet to <span class="mono">${DEAD}</span>. No contract of ours, nobody is paid.` : 'The rules are on <a href="/how#teach">How it works</a>.'}</p>
    ${CA ? `<details class="burn-manual"><summary>Already burned? Paste the transaction hash</summary><label><span class="mlabel">Burn transaction hash</span><input data-tx class="mono" placeholder="0x…" spellcheck="false"></label><button type="button" class="btn btn-line btn-sm" data-send>Send with this hash</button></details>` : ''}
  </div></div>`;
  const ta = $('[data-text]', el), msg = $('[data-msg]', el), count = $('[data-count]', el);
  ta.oninput = () => { if (isTeach) ta.value = ta.value.replace(/\n/g, ' '); count.textContent = `${N(ta.value.length)} of ${N(max)} characters`; };
  if (!CA) return;
  const submit = async tx => {
    const text = ta.value.trim();
    msg.textContent = 'Sending the hash and your text…';
    const r = await post(`/api/${kind}`, { tx, text });
    msg.textContent = 'Received. Checking the burn on chain…';
    const poll = async () => { const st = await get(`/api/${kind}/${r.id}`); if (st.status === 'new') return setTimeout(poll, 4000); msg.textContent = st.status === 'accepted' ? `Accepted as #${st.result.id}. ${isTeach ? 'It is tested as soon as the lessons before it are done.' : 'It plays as soon as a seat is free.'}` : `Refused: ${st.result && st.result.why}`; };
    poll();
  };
  const check = () => { const t = ta.value.trim(), bad = textRule(t, !isTeach) || (t.length < 20 ? 'At least 20 characters.' : null); if (bad) { msg.textContent = bad; return false; } return true; };
  $('[data-burn]', el).onclick = async () => {
    if (!check()) return;
    try { msg.textContent = 'Confirm the transfer in your wallet…'; const tx = await walletBurn(need); msg.textContent = `Burn sent: ${short(tx)}. `; await submit(tx); }
    catch (e) { msg.textContent = (e && e.message) || 'The wallet did not send the transfer.'; }
  };
  const send = $('[data-send]', el);
  if (send) send.onclick = async () => { const tx = $('[data-tx]', el).value.trim(); if (!TX.test(tx)) { msg.textContent = 'Paste the burn transaction hash (0x + 64 hex).'; return; } if (!check()) return; try { await submit(tx); } catch (e) { msg.textContent = e.message; } };
}
const STATUS = { queued: 'queued', testing: 'testing now', kept: 'kept', rejected: 'not kept', retired: 'retired', filtered: 'refused by the rules', playing: 'playing', done: 'done' };
async function teachPage() {
  const el = $('[data-teach]');
  el.innerHTML = '<div data-form></div><section class="teach-sec"><h2 class="teach-h">Taught now</h2><p class="dim">What Pollux reads after his own notes, newest last.</p><div data-taught><p class="dim">None yet.</p></div></section><section class="teach-sec" id="all"><h2 class="teach-h">Every lesson</h2><p class="dim" data-sum></p><div data-list><p class="dim">No lessons yet.</p></div><p><a class="more" href="/data/lessons.json">The same data as JSON</a></p></section>';
  burnForm($('[data-form]', el), 'teach');
  try {
    const les = await get('/data/lessons.json');
    const burned = les.lessons.reduce((acc, l) => acc + BigInt(l.burned || '0'), 0n);
    $('[data-sum]').textContent = `${N(Number(burned / 10n ** 18n))} $TWIN burned · ${les.lessons.filter(l => l.status === 'kept').length} kept`;
    const row = l => `<div class="version"><div><h3>#${l.id}</h3><p class="meta"><span class="lesson-st ${l.status}">${STATUS[l.status] || l.status}</span><br>by ${addr(l.teacher)}</p></div><div><p class="lesson-text">${esc(l.text)}</p><p class="meta">${l.n ? `With it ${l.with_ok} of ${l.n}, Pollux alone ${l.without_ok} of ${l.n} · tested in hours ${l.hours.map(h => `<a href="/hours/${h}">${h}</a>`).join(', ')}` : l.why ? `Not tested: ${esc(l.why)}` : 'Not tested yet'}</p><p class="meta"><a href="${EXPLORER}/tx/${l.tx}" target="_blank" rel="noreferrer">Burn transaction</a></p></div></div>`;
    if (les.lessons.length) $('[data-list]').innerHTML = [...les.lessons].reverse().map(row).join('');
    const taught = les.lessons.filter(l => (les.taught || []).includes(l.id));
    if (taught.length) $('[data-taught]').innerHTML = taught.map(row).join('');
  } catch (e) {}
}
async function leaguePage() {
  const el = $('[data-league]');
  el.innerHTML = '<div data-form></div><div class="panel"><div class="panel-bar"><span class="mlabel">The board</span></div><div class="scroll-x"><table class="rp-table"><thead><tr><th class="mlabel">Entry</th><th class="mlabel">Status</th><th class="mlabel">Right</th><th class="mlabel pollux">Pollux</th><th class="mlabel castor">Castor</th><th class="mlabel">Hours</th></tr></thead><tbody data-board><tr><td colspan="6" class="dim">No entries yet.</td></tr></tbody></table></div></div>';
  burnForm($('[data-form]', el), 'league');
  try {
    const lg = await get('/data/league.json');
    if (lg.entries.length) $('[data-board]').innerHTML = lg.entries.map(e => `<tr><td>#${e.id} ${addr(e.player)}</td><td>${STATUS[e.status] || e.status}</td><td>${e.right}/${e.n}</td><td class="pollux">${e.pollux}/${e.n}</td><td class="castor">${e.castor}/${e.n}</td><td>${e.hours.length}/${lg.hours}</td></tr>`).join('');
  } catch (e) {}
}
async function filesPage() {
  const el = $('[data-files-feed]');
  const one = (location.pathname.match(/\/files\/(0x[0-9a-fA-F]{40})/) || [])[1];
  let f; try { f = await get('/data/files.json'); } catch (e) { el.innerHTML = noRecord('Files open soon.'); return; }
  const sm = f.summary;
  const top = sm ? `<section class="files-top" aria-label="Last 24 hours"><dl class="files-day"><div><dt class="mlabel">Last 24 hours</dt><dd><b>${N(sm.launches)}</b> launches</dd></div><div><dt class="mlabel">&nbsp;</dt><dd><b>${N(sm.devs)}</b> devs</dd></div><div><dt class="mlabel">&nbsp;</dt><dd><b>${N(sm.repeat_devs)}</b> devs launched more than once</dd></div><div><dt class="mlabel">&nbsp;</dt><dd><b>${N(sm.top8)}/${N(sm.first_buys)}</b> first buys went to 8 wallets</dd></div></dl>
    <div class="files-access"><p>Files open for everyone 15 minutes after launch. Holders see them live.</p><div class="case-holder files-holder" data-fh></div></div></section>` : '';
  let list = f.files || [];
  if (one) { list = list.filter(x => x.token.toLowerCase() === one.toLowerCase()); if (!list.length) { try { list = [await get(`/data/files/${one}`)]; } catch (e) {} } }
  el.innerHTML = `${one ? `<p class="files-back"><a class="more" href="/files">← Every file</a></p>` : top}${f.held && !one ? `<p class="note">${f.held} newer file${f.held === 1 ? ' is' : 's are'} live for holders right now.</p>` : ''}<div class="ffeed"><div class="ffeed-grid${one ? ' one' : ''}">${list.length ? list.map(fileCard).join('') : '<p class="dim">This file is not open yet, or it is older than the feed.</p>'}</div></div>`;
  const fh = $('[data-fh]');
  if (fh) {
    let me = null; try { me = await get('/api/me'); } catch (e) {}
    if (me && me.address) fh.innerHTML = `<p class="dim">${short(me.address)} · ${me.tier === 'holder' ? 'holder: you see every file live.' : 'not a holder yet: files open 15 minutes after launch.'}</p>`;
    else { fh.innerHTML = `<p class="dim">Hold 100,000 $TWIN or more? Sign with your wallet to see files live.</p><button type="button" class="btn btn-line btn-sm" data-fsign>Sign with wallet</button><p class="dim case-holder-note">Signing sends nothing and costs nothing.</p>`; $('[data-fsign]').onclick = async () => { try { await signIn(); filesPage(); } catch (e) { alert(e.message); } }; }
  }
}
const ago = t => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
const secs = v => v < 90 ? `${v} s` : v < 5400 ? `${Math.round(v / 60)} min` : `${Math.round(v / 3600)} h`;
function fileCard(x) {
  const notes = [];
  if (x.dev_sold_s != null) notes.push(['bad', `The dev has sold already, ${secs(x.dev_sold_s)} after launch.`]);
  if (x.first_rank && x.first_rank <= 10 && x.first_n7 >= 5) notes.push(['bad', `First in: the week's #${x.first_rank} first buyer, ${N(x.first_n7)} first buys in 7 days.`]);
  if (x.d7 > 1) notes.push([x.grad ? 'good' : 'bad', `This dev launched ${N(x.d7)} tokens in 7 days; ${x.grad ? N(x.grad) + ' graduated' : 'none graduated'}.`]);
  else notes.push(['good', 'The first launch seen from this wallet in 7 days.']);
  if (x.first_s != null && x.first_s <= 2) notes.push(['bad', `Bought within ${secs(x.first_s)} of the launch block.`]);
  const title = x.symbol || x.name ? `<span class="fsym">${esc(x.symbol || x.name)}</span>${x.name && x.name !== x.symbol ? `<span class="fname">${esc(x.name)}</span>` : ''}` : `<span class="fsym mono">${short(x.token)}</span>`;
  return `<article class="fcard"><header class="fcard-top"><a class="fcard-title" href="/files/${x.token}">${title}</a><span class="mlabel fwhen">${ago(x.t)}</span></header>
    <ul class="fnotes" aria-label="Pollux's notes">${notes.map(([k, t]) => `<li class="fnote ${k}">${esc(t)}</li>`).join('')}</ul>
    <dl class="ffacts"><div><dt class="mlabel">Dev</dt><dd>${addr(x.creator)} <span class="dim">${N(x.d1)} in 24 h · ${N(x.d7)} in 7 days</span></dd></div>
    <div><dt class="mlabel">First buyer</dt><dd>${x.first ? `${addr(x.first)} <span class="dim">${x.first_s != null ? secs(x.first_s) + ' after launch' : ''}</span>${x.first_rank ? ` <span class="fbadge${x.first_rank <= 20 ? ' warn' : ''}">#${x.first_rank} first buyer of the week</span>` : ''}` : '<span class="dim">no buyer yet</span>'}</dd></div>
    <div><dt class="mlabel">Dev sold</dt><dd>${x.dev_sold_s != null ? `<a class="warn" href="${EXPLORER}/tx/${x.dev_sold_tx}" target="_blank" rel="noreferrer">${secs(x.dev_sold_s)} after launch</a>` : '<span class="dim">not yet</span>'}</dd></div>
    <div><dt class="mlabel">Trades</dt><dd><span class="dim">${x.buys != null ? `${N(x.buys)} buy${x.buys === 1 ? '' : 's'} · ${N(x.sells)} sell${x.sells === 1 ? '' : 's'}` : 'counting'}</span></dd></div></dl>
    <a class="fopen mlabel" href="${EXPLORER}/token/${x.token}" target="_blank" rel="noreferrer">Open on the explorer →</a></article>`;
}
async function howPage() {
  const btn = $('[data-seal-run]'); if (!btn) return;
  btn.onclick = async () => {
    const out = $('[data-seal-out]'); out.textContent = 'Fetching the chain…';
    try {
      const seals = await get('/data/seals.json'); let prev = '0'.repeat(64), bad = 0, lines = [];
      for (const s of seals) {
        const text = await get(`/data/seal/${s.hour}`), h = await sha256(text), ch = await sha256(prev + h);
        const ok = h === s.sha256 && ch === s.chain && s.prev === prev; if (!ok) bad++;
        lines.push(`hour ${s.hour}: ${h.slice(0, 16)}… ${ok ? '✓' : '✗'}`); prev = s.chain; out.textContent = lines.slice(-14).join('\n');
      }
      out.textContent = lines.slice(-14).join('\n') + `\n\n${seals.length} hours hashed in this browser. ${bad ? bad + ' did not match.' : 'Every seal and every link matches.'}\nchain head: ${prev}`;
    } catch (e) { out.textContent = 'Could not check: ' + e.message; }
  };
}

/* latest-hour links everywhere */
async function latestLinks() {
  try { const u = await get('/data/updated.json'); if (u.hour !== null && u.hour !== undefined) { $$('[data-latest]').forEach(a => a.href = `/hours/${u.hour}`); const fl = $('[data-foot-last]'); if (fl) fl.textContent = `Last graded hour: ${u.hour}, ${when(u.ts)}.`; } } catch (e) {}
}

shell();
latestLinks();
({ home, hours: hoursPage, hour: hourPage, notebook: notebookPage, case: casePage, teach: teachPage, league: leaguePage, files: filesPage, how: howPage }[page] || (() => {}))();
})();
