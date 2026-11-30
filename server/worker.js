/* Twinclue server (Cloudflare Pages advanced mode).
   - /engine/*  : only for the runner (header x-engine-key): the model proxy, data uploads, the request queue.
   - /data/*    : the public record the runner uploads (hours, notebook, seals, files, lessons, league).
   - /api/*     : visitors: holder sign-in, visitor cases, teach and league requests.
   The runner computes every key from chain data; the server never grades anything. */
const RPCS = ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood-rpc.publicnode.com'];
const DEAD = '0x000000000000000000000000000000000000dead';
const ADDR = /^0x[0-9a-fA-F]{40}$/, TXH = /^0x[0-9a-fA-F]{64}$/;
const HOLDER_MIN = 100000, TEACH_BURN = 100000, LEAGUE_BURN = 250000;
const CASES = { visitor: 3, free: 3, holder: 20 }, CASE_CONCURRENT = 2;
const FILES_DELAY = 15 * 60, SESSION_SEC = 7 * 86400;
/* Workers AI price per million tokens in neurons [in, out]; the free allowance is 10,000 neurons a day */
const NEURONS = { '@cf/ibm-granite/granite-4.0-h-micro': [1545, 10182], '@cf/qwen/qwen3-30b-a3b-fp8': [4625, 30475], '@cf/meta/llama-3.1-8b-instruct-fast': [4119, 34868], '@cf/openai/gpt-oss-20b': [18182, 27273] };
const DAY_BUDGET = 9000;

const nowS = () => Math.floor(Date.now() / 1000);
const utcDay = () => new Date().toISOString().slice(0, 10);
class HErr extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const HDR = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'access-control-allow-origin': '*' };
const J = (o, status = 200, cache = 'no-store') => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, ...HDR } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? new TextEncoder().encode(s) : s));
const ipOf = r => r.headers.get('cf-connecting-ip') || 'local';
const buckets = new Map();
function limit(key, n, ms) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + ms }; buckets.set(key, b); }
  if (++b.n > n) throw new HErr(429, 'rate_limited', 'Too many requests. Wait a moment and try again.');
  if (buckets.size > 5000) buckets.clear();
}
function secret(env) { if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new HErr(503, 'not_configured', 'The server is not configured yet.'); return env.SESSION_SECRET; }

/* ---------- chain ---------- */
async function rpc(method, params) {
  for (const u of RPCS) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const j = await r.json(); if (j && j.result !== undefined) return j.result;
    } catch (e) {}
  }
  throw new HErr(502, 'rpc', 'Robinhood Chain did not answer. Try again in a minute.');
}
const big = h => (h && h !== '0x' ? BigInt(h) : 0n);
async function siteCfg(env, origin) {
  let s = '';
  try { const r = await env.ASSETS.fetch(new URL('/config.js', origin)); if (r.ok) s = await r.text(); } catch (e) {}
  const ca = (s.match(/contractAddress\s*:\s*'([^']*)'/) || [])[1] || '';
  return { ca: ADDR.test(ca) ? ca.toLowerCase() : '' };
}
const memo = new Map();
async function balanceOf(env, origin, addr) {
  const cfg = await siteCfg(env, origin);
  if (!cfg.ca) return { ca: '', balance: 0, tier: 'free' };
  const k = cfg.ca + addr, hit = memo.get(k);
  if (hit && Date.now() - hit.t < 60000) return hit.v;
  const raw = big(await rpc('eth_call', [{ to: cfg.ca, data: '0x70a08231' + addr.toLowerCase().slice(2).padStart(64, '0') }, 'latest']));
  const balance = Number(raw / 10n ** 14n) / 10000;
  const v = { ca: cfg.ca, balance, tier: balance >= HOLDER_MIN ? 'holder' : 'free' };
  memo.set(k, { t: Date.now(), v }); if (memo.size > 2000) memo.clear();
  return v;
}

/* ---------- holder sign-in: one personal_sign message, then an HMAC session ---------- */
function recoverSigner(msg, sig) {
  const N = globalThis.QHNoble, bytes = new TextEncoder().encode(msg);
  const hash = N.keccak_256(N.concatBytes(new TextEncoder().encode('\x19Ethereum Signed Message:\n' + bytes.length), bytes));
  const s = String(sig).replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{130}$/.test(s)) throw new HErr(400, 'bad_signature', 'The signature must be 65 bytes of hex.');
  let v = parseInt(s.slice(128), 16); if (v >= 27) v -= 27;
  if (v !== 0 && v !== 1) throw new HErr(400, 'bad_signature', 'The signature is not valid.');
  try { return '0x' + N.bytesToHex(N.keccak_256(N.secp256k1.Signature.fromCompact(s.slice(0, 128)).addRecoveryBit(v).recoverPublicKey(hash).toRawBytes(false).slice(1)).slice(-20)); }
  catch (e) { throw new HErr(400, 'bad_signature', 'The signature could not be read.'); }
}
async function mac(env, s) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s)));
}
async function sessionOf(env, request) {
  const h = request.headers.get('authorization') || '';
  const m = h.match(/^Bearer (0x[0-9a-f]{40})\.(\d{10})\.([0-9a-f]{64})$/);
  if (!m || Number(m[2]) < nowS() || (await mac(env, 'tc1|' + m[1] + '|' + m[2])) !== m[3]) return null;
  return { address: m[1] };
}
async function whoIs(env, request, origin) {
  const s = await sessionOf(env, request), visitor = 'v:' + (await sha(ipOf(request) + '|' + utcDay() + '|' + secret(env))).slice(0, 20);
  if (!s) return { id: visitor, tier: 'visitor', address: null };
  const b = await balanceOf(env, origin, s.address);
  return { id: b.tier === 'holder' ? 'w:' + s.address : visitor, tier: b.tier, address: s.address, balance: b.balance };
}

/* ---------- storage ---------- */
async function bump(env, k, n = 1) { const r = await env.DB.prepare('INSERT INTO usage (k, n, day) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = n + excluded.n RETURNING n').bind(k, n, utcDay()).first(); return r.n; }
async function readN(env, k) { const r = await env.DB.prepare('SELECT n FROM usage WHERE k = ?').bind(k).first(); return r ? r.n : 0; }
async function blob(env, k) { return env.DB.prepare('SELECT v, t FROM blobs WHERE k = ?').bind(k).first(); }

/* ---------- engine (runner only) ---------- */
function engineOnly(env, request) {
  const k = request.headers.get('x-engine-key') || '';
  if (!env.ENGINE_KEY || env.ENGINE_KEY.length < 32 || k !== env.ENGINE_KEY) throw new HErr(401, 'unauthorized', 'engine only');
}
/* OpenAI-style chat completions on Workers AI, with a daily neuron budget */
async function llm(env, body) {
  const model = body.model || '@cf/ibm-granite/granite-4.0-h-micro';
  const rate = NEURONS[model]; if (!rate) throw new HErr(400, 'model', 'model not allowed');
  const used = await readN(env, 'neurons|' + utcDay());
  if (used > DAY_BUDGET) throw new HErr(429, 'budget', 'daily model budget used up');
  const msgs = (body.messages || []).map(m => ({ ...m, content: typeof m.content === 'string' ? m.content : (m.content == null ? '' : JSON.stringify(m.content)) }));
  const inp = { messages: msgs, temperature: body.temperature ?? 0, max_tokens: Math.min(body.max_tokens || 900, 1500) };
  if (body.tools) inp.tools = body.tools;
  let r;
  try { r = await env.AI.run(model, inp); } catch (e) { throw new HErr(502, 'ai', String(e && e.message || e).slice(0, 300)); }
  let msg, usage = r.usage || {};
  if (r.choices && r.choices[0]) msg = r.choices[0].message;
  else {
    const tcs = (r.tool_calls || []).map((t, i) => ({ id: t.id || 'call_' + Date.now().toString(36) + i, type: 'function', function: { name: t.name || (t.function || {}).name, arguments: typeof (t.arguments ?? (t.function || {}).arguments) === 'string' ? (t.arguments ?? t.function.arguments) : JSON.stringify(t.arguments ?? (t.function || {}).arguments ?? {}) } }));
    msg = { role: 'assistant', content: typeof r.response === 'string' ? r.response : (r.response ? JSON.stringify(r.response) : ''), ...(tcs.length ? { tool_calls: tcs } : {}) };
  }
  const argStr = a => { let x = a; for (let i = 0; i < 2 && typeof x === 'string'; i++) { try { const p = JSON.parse(x); if (typeof p === 'string') x = p; else return JSON.stringify(p); } catch (e) { return x; } } return typeof x === 'string' ? x : JSON.stringify(x || {}); };
  if (msg && msg.tool_calls) msg.tool_calls = msg.tool_calls.map((t, i) => ({ id: t.id || 'call_' + i, type: 'function', function: { name: (t.function || t).name, arguments: argStr((t.function || t).arguments) } }));
  if (msg) msg = { role: 'assistant', content: msg.content || null, ...(msg.tool_calls && msg.tool_calls.length ? { tool_calls: msg.tool_calls } : {}) };
  const pin = usage.prompt_tokens || 0, pout = usage.completion_tokens || 0;
  const neurons = (pin * rate[0] + pout * rate[1]) / 1e6;
  await bump(env, 'neurons|' + utcDay(), neurons);
  if (body.debug) return { raw: r };
  return { choices: [{ message: msg, finish_reason: (r.choices && r.choices[0] && r.choices[0].finish_reason) || 'stop' }], usage: { prompt_tokens: pin, completion_tokens: pout, neurons } };
}
async function engine(env, request, path) {
  engineOnly(env, request);
  if (path === '/engine/rpc') {   /* the runner's chain reads, passed through as they are */
    const b = await request.text();
    const errs = [];
    for (const u of RPCS) {
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; twinclue-runner)' }, body: b, signal: AbortSignal.timeout(55000) });
        if (r.ok) return new Response(r.body, { headers: { 'content-type': 'application/json' } });
        errs.push(u.slice(8, 30) + ' ' + r.status + ' ' + (await r.text()).slice(0, 160));
      } catch (e) { errs.push(u.slice(8, 30) + ' ' + String(e).slice(0, 120)); }
    }
    throw new HErr(502, 'rpc', 'chain did not answer: ' + errs.join(' | '));
  }
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  if (path === '/engine/llm') return J(await llm(env, body));
  if (path === '/engine/put') {
    const items = (body.items || []).filter(x => x && typeof x.k === 'string' && typeof x.v === 'string');
    const t = nowS();
    for (let i = 0; i < items.length; i += 40) await env.DB.batch(items.slice(i, i + 40).map(x => env.DB.prepare('INSERT INTO blobs (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind(x.k, x.v, x.t || t)));
    return J({ ok: true, n: items.length });
  }
  if (path === '/engine/del') { for (const k of body.keys || []) await env.DB.prepare('DELETE FROM blobs WHERE k = ?').bind(k).run(); return J({ ok: true }); }
  if (path === '/engine/queue') {
    const { results } = await env.DB.prepare("SELECT id, kind, body, status, t, wallet FROM queue WHERE status IN ('new','running') ORDER BY t LIMIT 20").all();
    return J({ items: results });
  }
  if (path === '/engine/done') {
    await env.DB.prepare('UPDATE queue SET status = ?, result = ?, done = ? WHERE id = ?').bind(String(body.status || 'done'), JSON.stringify(body.result || {}), nowS(), String(body.id)).run();
    return J({ ok: true });
  }
  if (path === '/engine/usage') return J({ neurons: await readN(env, 'neurons|' + utcDay()), budget: DAY_BUDGET, day: utcDay() });
  throw new HErr(404, 'not_found', 'no such engine route');
}

/* ---------- public data ---------- */
const CT = { json: 'application/json; charset=utf-8', jsonl: 'application/x-ndjson; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8' };
async function data(env, request, origin, path) {
  let k = decodeURIComponent(path.slice('/data/'.length));
  if (!k || k.includes('..')) throw new HErr(404, 'not_found', 'Not found.');
  if (/^seal\/\d+$/.test(k)) k += '.txt';
  if (/^hours\/\d+$/.test(k)) k += '.json';
  if (k === 'files.json' || /^files\/0x[0-9a-f]{40}\.json$/.test(k)) {
    const row = await blob(env, k); if (!row) throw new HErr(404, 'not_found', 'Not found.');
    const who = await whoIs(env, request, origin).catch(() => ({ tier: 'visitor' }));
    let v = JSON.parse(row.v);
    if (who.tier !== 'holder') {
      const cut = nowS() - FILES_DELAY;
      if (Array.isArray(v.files)) { const n0 = v.files.length; v.files = v.files.filter(f => (f.t || 0) <= cut); v.held = n0 - v.files.length; }
      else if (v.t && v.t > cut) return J({ held: true, opens: v.t + FILES_DELAY, note: 'Holders see this file live. Everyone else sees it 15 minutes after launch.' }, 200);
    }
    v.tier = who.tier;
    return J(v, 200, 'no-store');
  }
  const row = await blob(env, k); if (!row) throw new HErr(404, 'not_found', 'Not found.');
  const ext = (k.match(/\.([a-z]+)$/) || [])[1] || 'txt';
  return new Response(row.v, { headers: { 'content-type': CT[ext] || CT.txt, 'cache-control': 'public, max-age=30', ...HDR } });
}

/* ---------- visitors ---------- */
async function api(env, request, origin, path) {
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  if (path === '/api/nonce' && request.method === 'POST') {
    limit('nonce|' + ipOf(request), 12, 60000);
    const a = String(body.address || '').toLowerCase(); if (!ADDR.test(a)) throw new HErr(400, 'bad_address', 'Send a wallet address.');
    const msg = `Twinclue holder sign-in\nWallet: ${a}\nNonce: ${hex(crypto.getRandomValues(new Uint8Array(12)))}\nIssued: ${new Date().toISOString()}\nThis signature only proves you own the wallet. It costs nothing and sends no transaction.`;
    await env.DB.prepare('INSERT INTO nonces (a, msg, t) VALUES (?, ?, ?) ON CONFLICT(a) DO UPDATE SET msg = excluded.msg, t = excluded.t').bind(a, msg, nowS()).run();
    return J({ message: msg });
  }
  if (path === '/api/verify' && request.method === 'POST') {
    limit('verify|' + ipOf(request), 12, 60000);
    const a = String(body.address || '').toLowerCase(); if (!ADDR.test(a)) throw new HErr(400, 'bad_address', 'Send a wallet address.');
    const row = await env.DB.prepare('SELECT msg, t FROM nonces WHERE a = ?').bind(a).first();
    if (!row || nowS() - row.t > 600) throw new HErr(400, 'expired', 'Ask for a new message and sign again.');
    if (recoverSigner(row.msg, body.signature) !== a) throw new HErr(401, 'wrong_signer', 'The signature does not match this wallet.');
    await env.DB.prepare('DELETE FROM nonces WHERE a = ?').bind(a).run();
    const exp = nowS() + SESSION_SEC, b = await balanceOf(env, origin, a);
    return J({ token: `${a}.${exp}.${await mac(env, 'tc1|' + a + '|' + exp)}`, address: a, tier: b.tier, balance: b.balance, holderMin: HOLDER_MIN });
  }
  if (path === '/api/me') {
    const who = await whoIs(env, request, origin), used = await readN(env, `case|${who.id}|${utcDay()}`);
    return J({ tier: who.tier, address: who.address, balance: who.balance || 0, cases: { used, limit: CASES[who.tier] }, holderMin: HOLDER_MIN });
  }
  if (path === '/api/case' && request.method === 'POST') {
    limit('case|' + ipOf(request), 6, 60000);
    const token = String(body.token || '').toLowerCase(), kind = String(body.kind || '');
    if (!ADDR.test(token)) throw new HErr(400, 'bad_token', 'Pick a launch from the list.');
    if (!/^[a-z_0-9]{2,24}$/.test(kind)) throw new HErr(400, 'bad_kind', 'Pick a question.');
    const who = await whoIs(env, request, origin), key = `case|${who.id}|${utcDay()}`;
    if ((await readN(env, key)) >= CASES[who.tier]) throw new HErr(429, 'limit', who.tier === 'holder' ? 'You used today\'s 20 cases. More tomorrow (00:00 UTC).' : 'You used today\'s 3 free cases. Holders of 100,000 $TWIN get 20 a day.');
    const run = await env.DB.prepare("SELECT COUNT(*) AS n FROM queue WHERE kind = 'case' AND status IN ('new','running')").first();
    if (run.n >= CASE_CONCURRENT) throw new HErr(429, 'busy', 'Two cases are running right now. Try again in a few minutes.');
    if ((await readN(env, 'neurons|' + utcDay())) > DAY_BUDGET * 0.8) throw new HErr(429, 'budget', 'Today\'s shared model budget for cases is used up. It resets at 00:00 UTC.');
    await bump(env, key);
    const id = 'c' + Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(3)));
    await env.DB.prepare("INSERT INTO queue (id, kind, body, status, t, wallet) VALUES (?, 'case', ?, 'new', ?, ?)").bind(id, JSON.stringify({ token, kind }), nowS(), who.address || '').run();
    return J({ id });
  }
  const cm = path.match(/^\/api\/(case|teach|league)\/([a-z0-9]{6,40})$/);
  if (cm) {
    const row = await env.DB.prepare('SELECT id, kind, body, status, t, done, result FROM queue WHERE id = ?').bind(cm[2]).first();
    if (!row) throw new HErr(404, 'not_found', 'No such request.');
    return J({ ...row, body: JSON.parse(row.body || '{}'), result: row.result ? JSON.parse(row.result) : null });
  }
  if ((path === '/api/teach' || path === '/api/league') && request.method === 'POST') {
    limit('burn|' + ipOf(request), 6, 60000);
    const cfg = await siteCfg(env, origin);
    if (!cfg.ca) throw new HErr(409, 'no_token', 'Burns open when $TWIN is live.');
    const tx = String(body.tx || '').toLowerCase(), text = String(body.text || '').trim();
    if (!TXH.test(tx)) throw new HErr(400, 'bad_tx', 'Paste the burn transaction hash (0x + 64 hex).');
    if (path === '/api/teach' && (text.length < 20 || text.length > 600)) throw new HErr(400, 'bad_lesson', 'A lesson is 20 to 600 characters.');
    if (path === '/api/league' && (text.length < 20 || text.length > 1800)) throw new HErr(400, 'bad_notebook', 'A notebook is 20 to 1,800 characters.');
    const dup = await env.DB.prepare('SELECT id FROM queue WHERE txh = ?').bind(tx).first();
    if (dup) throw new HErr(409, 'used', 'This burn was already used.');
    const kind = path.slice(5), id = kind[0] + Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(3)));
    await env.DB.prepare("INSERT INTO queue (id, kind, body, status, t, wallet, txh) VALUES (?, ?, ?, 'new', ?, '', ?)").bind(id, kind, JSON.stringify({ tx, text, need: kind === 'teach' ? TEACH_BURN : LEAGUE_BURN, ca: cfg.ca, dead: DEAD }), nowS(), tx).run();
    return J({ id });
  }
  throw new HErr(404, 'not_found', 'No such route.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (request.method === 'OPTIONS') return new Response(null, { headers: { ...HDR, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST' } });
      if (path === '/tg/webhook') return await telegram(env, request, url);
      if (path.startsWith('/engine/')) return await engine(env, request, path);
      if (path.startsWith('/data/')) return await data(env, request, url.origin, path);
      if (path.startsWith('/api/')) return await api(env, request, url.origin, path);
      const pretty = path.match(/^\/(hours|case|files)\/[A-Za-z0-9]+\/?$/);
      if (pretty) return env.ASSETS.fetch(new Request(new URL({ hours: '/hour', case: '/case', files: '/files' }[pretty[1]], url.origin), request));
      return env.ASSETS.fetch(request);
    } catch (e) {
      if (e instanceof HErr) return J({ error: e.code, message: e.message }, e.status);
      return J({ error: 'server', message: 'Something went wrong. Try again.' }, 500);
    }
  }
};
