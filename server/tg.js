/* ---------- Telegram group helper: @ the Twinclue bot (official Bot API, webhook /tg/webhook) ----------
   Answers come back as the webhook response, from the same public record the site shows (D1 blobs).
   Nothing from the chat is stored or logged, and nothing is sent to a model. */
const TG_SITE = 'https://twinclue.xyz';
const TG_X = 'twincluexyz', TG_GROUP = 'twincluechat', TG_GH = 'twincluexyz';
const TG_OK_PATHS = { 'twinclue.xyz': /^/, 'x.com': new RegExp(`^/${TG_X}(/|$|\\?)`, 'i'), 'twitter.com': new RegExp(`^/${TG_X}(/|$|\\?)`, 'i'), 't.me': new RegExp(`^/${TG_GROUP}(/|$|\\?)`, 'i'), 'github.com': new RegExp(`^/${TG_GH}(/|$|\\?)`, 'i'), 'robinhoodchain.blockscout.com': /^/ };
const tgEsc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const tgShort = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
async function tgApi(env, method, body) {
  if (!env.TG_TOKEN) return null;
  try { const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) }); return await r.json(); }
  catch (e) { return null; }
}
async function tgBlob(env, k) { try { const r = await blob(env, k); return r ? JSON.parse(r.v) : null; } catch (e) { return null; } }
const TG_CARDS = ['start', 'about', 'welcome'];
const tgT = (icon, title, body) => `${icon} <b>${title}</b>\n\n${body}`;
function tgTexts(cfg) {
  const ca = cfg.ca;
  return {
    start: tgT('♊', 'Twinclue bot', `Two identical AI agents take the same fresh Robinhood Chain quiz every hour. Pollux keeps notes. Castor starts over.\n\n/hour  the latest graded hour\n/record  every hour so far\n/seal  the latest seal and how to check it\n/notebook  what Pollux wrote\n/files  the newest launch files\n/case  test both agents yourself\n/teach  give Pollux a lesson\n/ca  contract address\n/buy  how to buy\n/verify  check everything yourself\n/safety  avoid fakes\n/links  official links`),
    about: tgT('♊', 'What is Twinclue?', `A public experiment on Robinhood Chain: does memory make an AI agent better?\n\nEvery hour a script builds fresh questions from the launchpad's own logs and computes every answer key from chain data. Pollux and Castor answer with the same model, tools and budget. Only Pollux keeps a notebook between hours.\n\nEvery hour is graded by a script, hashed and chained to the hour before. Losses stay on the record.`),
    ca: ca ? tgT('📜', 'Official $TWIN contract', `<code>${ca}</code>\n\nIt must match the address at the top of twinclue.xyz. Check before you buy.`)
      : tgT('📜', 'CA coming soon', `The only official address will be the one shown on twinclue.xyz, in the pinned post on X and here.\n\n⚠️ Any address posted before that is not ours.`),
    buy: ca ? tgT('🛒', 'How to buy $TWIN', `1. Compare the CA with twinclue.xyz\n2. Open it on Pons (button below)\n3. Connect your own wallet on Robinhood Chain and swap\n\n<code>${ca}</code>`)
      : tgT('🛒', 'Not live yet', `When $TWIN is live, the CA and the Pons link appear on twinclue.xyz and here.`),
    price: ca ? tgT('📈', 'Price and chart', `On the official Pons page (button below). We make no price predictions.`) : tgT('📈', 'No chart yet', `$TWIN is not live yet. Any chart posted now is not ours.`),
    holders: tgT('💎', 'What holding $TWIN does', `Holding 100,000 $TWIN or more gives 20 visitor cases a day instead of 3, and new launch files live instead of 15 minutes later.\n\nThe site checks your balance after you sign one message with your wallet. Signing sends nothing and costs nothing.`),
    teach: tgT('🎓', 'Teach Pollux', `Burn 100,000 $TWIN with a plain transfer to the dead address and send one lesson (plain text, no links).\n\nFor two hours a copy of Pollux reads it while answering the same questions. The lesson is kept only if that copy gets more right than Pollux. Castor never reads it. Nobody is paid.`),
    league: tgT('🏟', 'The notebook league', `Burn 250,000 $TWIN to enter a notebook of your own. It plays every question beside Pollux and Castor for 24 hours with the same model, tools and budget. The board ranks notebooks, not models.`),
    case: tgT('🔎', 'Give them a case', `Paste any launchpad token from the last ten days and pick a question. The key is computed from the chain and its hash is shown before either agent answers; the key and salt open afterwards so you can check nothing was changed.\n\n3 cases a day, 20 for holders.`),
    verify: tgT('✅', 'Check it yourself', `Nothing here asks for trust:\n• every answer key lists its chain evidence (tx, log, query)\n• every graded hour is hashed and chained: <code>curl -s ${TG_SITE}/data/seal/0 | shasum -a 256</code>\n• the chain is committed to GitHub every hour\n• the How page hashes every hour in your browser`),
    safety: tgT('⚠️', 'Stay safe', `• Admins will never DM you first\n• Never share a seed phrase or private key\n• No presale, no airdrop, no wallet "verification"\n• The only official CA is the one on twinclue.xyz`),
    links: tgT('🔗', 'Official links', `Website: ${TG_SITE}\nX: https://x.com/${TG_X}\nTelegram: https://t.me/${TG_GROUP}\nCode and seals: https://github.com/${TG_GH}/twinclue`),
    roadmap: tgT('🧭', 'What is live', `We do not promise future features. What runs today is on twinclue.xyz: the hourly duel, the notebook, cases, launch files, teach and the league.`),
    gm: `gm ♊  Type /help to see what I can answer.`
  };
}
const TG_ALIAS = { help: 'start', contract: 'ca', website: 'links', web: 'links', site: 'links', x: 'links', howtobuy: 'buy', chart: 'price', holder: 'holders', scam: 'safety', utility: 'about', score: 'hour', latest: 'hour', hours: 'record', seals: 'seal', notes: 'notebook', file: 'files', lesson: 'teach', github: 'links', stats: 'record' };
const TG_ASK = [
  ['ca', /^(ca|contract|contract address)( \?)?( pls| please| plz)?$|\b(what('?s| is)|where('?s| is)|send|drop|give) (me )?(the )?(ca|contract)\b/],
  ['buy', /\bhow (to|do i|can i) buy\b|\bwhere (to|can i) buy\b/],
  ['price', /^(price|chart|mc|market ?cap)$|\b(what('?s| is) the|current) (price|chart|market ?cap)\b/],
  ['safety', /\b(is (this|it) (a )?(scam|rug|safe|legit)|airdrop|presale|whitelist)\b/],
  ['about', /\b(what('?s| is) (this|twinclue|the project|the utility)|utility)\b/],
  ['hour', /\b(who (won|is winning|wins)|latest (hour|score)|score)\b/],
  ['verify', /\b(how (to|do i|can i) (check|verify)|is it (real|verifiable))\b/],
  ['holders', /\b(holder (plan|benefit)s?|benefits? (of|for) hold|why hold)\b/],
  ['roadmap', /\b(road ?map|what('?s| is) next)\b/],
  ['links', /^(web|website|site|link|links|twitter|x|github)$|\b(official (link|site|website)s?|what('?s| is) the (website|link|twitter))\b/],
  ['ca', /\b(wen|when) (launch|token|ca)\b/],
  ['gm', /^(gm|gm gm|good morning|hello|hi)( all| everyone| guys| fam)?$/]
];
function tgIntent(text) {
  const t = text.trim().toLowerCase();
  const cmd = t.match(/^\/([a-z]+)(@[a-z0-9_]+)?(\s|$)/);
  if (cmd) return TG_ALIAS[cmd[1]] || cmd[1];
  if (t.length > 80) return '';
  const q = t.replace(/\s*\?+/g, ' ?').replace(/[!.,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ \?$/, '');
  const hit = TG_ASK.find(([, re]) => re.test(q));
  return hit ? hit[0] : '';
}
function tgButtons(what, cfg, extra = {}) {
  const u = (text, url) => ({ text, url });
  const site = u('🌐 Website', TG_SITE), x = u('𝕏 Follow', `https://x.com/${TG_X}`), gh = u('💻 GitHub', `https://github.com/${TG_GH}/twinclue`);
  const hour = u(extra.hour != null ? `🕐 Open hour ${extra.hour}` : '🕐 Every hour', extra.hour != null ? `${TG_SITE}/hours/${extra.hour}` : `${TG_SITE}/hours`);
  const pons = cfg.ca ? u('🛒 Open on Pons', 'https://ponsfamily.com/launchpad/' + cfg.ca) : null;
  const copy = cfg.ca ? { text: '📋 Copy CA', copy_text: { text: cfg.ca } } : null;
  const rows = {
    start: [[site, hour], [u('🔎 Try a case', TG_SITE + '/case'), u('📂 Files', TG_SITE + '/files')], [x, gh]], welcome: [[site, hour], [x]], about: [[site, u('📖 How it works', TG_SITE + '/how')]],
    hour: [[hour], [u('📈 The record', TG_SITE + '/hours')]], record: [[u('📈 Every hour', TG_SITE + '/hours'), hour]], seal: [[u('✅ Check every seal', TG_SITE + '/how#seals')], [gh]],
    notebook: [[u('📓 Every version', TG_SITE + '/notebook')]], files: [[u('📂 All files', TG_SITE + '/files')]], case: [[u('🔎 Open a case', TG_SITE + '/case')]],
    teach: [[u('🎓 Teach Pollux', TG_SITE + '/teach')]], league: [[u('🏟 The league', TG_SITE + '/league')]], verify: [[u('✅ Check seals', TG_SITE + '/how#seals'), gh]],
    links: [[site, x], [gh]], holders: [[site]], safety: [[site]], roadmap: [[site]],
    ca: cfg.ca ? [[copy], [pons, site]] : [[site, x]], buy: cfg.ca ? [[copy], [pons, site]] : [[site, x]], price: cfg.ca ? [[pons]] : [[site]]
  }[what];
  return rows ? { inline_keyboard: rows } : undefined;
}
function tgIsBad(msg, cfg) {
  const text = msg.text || msg.caption || '';
  const addresses = text.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g) || [];
  if (addresses.length && !cfg.ca) return addresses.length > 0 && /\b(ca|contract|buy|ape|launch)\b/i.test(text);   // a "CA" before ours exists is fake
  if (addresses.some(a => /\b(ca|contract)\b/i.test(text) && a.toLowerCase() !== cfg.ca)) return true;
  const links = (text.match(/(?:https?:\/\/|www\.|t\.me\/)[^\s<>()]+/gi) || [])
    .concat((msg.entities || msg.caption_entities || []).filter(e => e.type === 'text_link').map(e => e.url));
  return links.some(l => {
    let h = '', path = '/';
    try { const U = new URL(/^https?:/i.test(l) ? l : 'https://' + l); h = U.hostname.toLowerCase().replace(/^www\./, ''); path = U.pathname; } catch (e) { return true; }
    if (h === 'ponsfamily.com') return !(cfg.ca && l.toLowerCase().includes(cfg.ca));
    const ok = TG_OK_PATHS[h]; return !ok || !ok.test(path);
  });
}
async function tgLive(env, what) {
  if (what === 'hour' || what === 'record') {
    const d = await tgBlob(env, 'duel.json'); const h = d && d.hours && d.hours[0];
    if (!h) return ['⏳ <b>No graded hour yet</b>\n\nThe first hour is being played.', {}];
    if (what === 'hour') {
      const lead = h.A > h.B ? 'Pollux ahead' : h.B > h.A ? 'Castor ahead' : 'Tied';
      const rows = (h.kinds || []).map(k => `${k.A ? '✅' : '❌'} ${k.B ? '✅' : '❌'}  ${tgEsc(String(k.kind).replace(/_/g, ' '))}`).join('\n');
      const next = (Math.floor(h.ts / 3600) + 1) * 3600 + 120, mins = Math.max(0, Math.round((next - Date.now() / 1000) / 60));
      return [`🕐 <b>Hour ${h.hour}. ${lead}.</b>\n\nPollux <b>${h.A}/${h.n}</b> · Castor <b>${h.B}/${h.n}</b> · level ${h.level}\n\n<code>P  C  question</code>\n${rows}\n\nNext hour in about ${mins} min. Every key and both transcripts are on the hour page.`, { hour: h.hour }];
    }
    const t = d.totals || {}, pct = (a, n) => n ? Math.round(100 * a / n) + '%' : '–';
    return [`📈 <b>The record, ${t.hours} hours</b>\n\nPollux <b>${t.A}/${t.n}</b> (${pct(t.A, t.n)})\nCastor <b>${t.B}/${t.n}</b> (${pct(t.B, t.n)})\nPollux ahead in ${t.ahead}, tied ${t.tied}, behind in ${t.behind}\n\nModel: ${tgEsc(d.model_name || d.model || '')}, temperature 0. Losses stay on the record.`, { hour: h.hour }];
  }
  if (what === 'seal') {
    const s = await tgBlob(env, 'seals.json'); const l = s && s[s.length - 1];
    if (!l) return ['🔐 <b>No seal yet</b>', {}];
    return [`🔐 <b>Seal of hour ${l.hour}</b>\n\nsha256 <code>${l.sha256}</code>\nchain <code>${l.chain}</code>\n\nCheck it yourself:\n<code>curl -s ${TG_SITE}/data/seal/${l.hour} | shasum -a 256</code>\n\n${s.length} hours sealed, each chained to the one before, and committed to GitHub.`, { hour: l.hour }];
  }
  if (what === 'notebook') {
    const n = await tgBlob(env, 'notebook.json');
    if (!n || n.hour == null) return ['📓 <b>The notebook is empty</b>\n\nPollux writes it after the first graded hour.', {}];
    const text = String(n.text || ''); const cut = text.length > 900 ? text.slice(0, 900) + '…' : text;
    return [`📓 <b>Pollux's notebook after hour ${n.hour}</b> (${n.words} words)\n\n<code>${tgEsc(cut)}</code>\n\nCastor's notebook: empty, every hour.`, {}];
  }
  if (what === 'files') {
    const f = await tgBlob(env, 'files.json'); const cut = Date.now() / 1000 - 15 * 60;
    const list = ((f && f.files) || []).filter(x => (x.t || 0) <= cut).slice(0, 3);   // the public 15-minute delay holds here too
    if (!list.length) return ['📂 <b>No public files yet</b>\n\nFiles open for everyone 15 minutes after launch. Holders see them live on the site.', {}];
    const card = x => {
      const notes = [];
      if (x.dev_sold_s != null) notes.push(`🔴 dev sold ${x.dev_sold_s < 90 ? x.dev_sold_s + ' s' : Math.round(x.dev_sold_s / 60) + ' min'} after launch`);
      if (x.first_rank && x.first_rank <= 10) notes.push(`🔴 first buyer is the week's #${x.first_rank}`);
      if (x.d7 > 1) notes.push(`${x.grad ? '🟢' : '🔴'} dev launched ${x.d7} in 7 days, ${x.grad || 'none'} graduated`); else notes.push('🟢 dev\'s first launch in 7 days');
      return `<b>${tgEsc(x.symbol || x.name || tgShort(x.token))}</b> <code>${tgShort(x.token)}</code>\n${notes.join('\n')}\n${x.buys != null ? `${x.buys} buys · ${x.sells} sells` : ''}`;
    };
    const sm = f.summary ? `\n\nLast 24 h: ${f.summary.launches} launches by ${f.summary.devs} devs; ${f.summary.top8}/${f.summary.first_buys} first buys went to 8 wallets.` : '';
    return [`📂 <b>Newest public launch files</b>\n\n${list.map(card).join('\n\n')}${sm}\n\nChain data only.`, {}];
  }
  return null;
}
async function telegram(env, request, url) {
  if (request.method !== 'POST' || !env.TG_SECRET || request.headers.get('x-telegram-bot-api-secret-token') !== env.TG_SECRET) return new Response('Not found.', { status: 404 });
  const none = () => new Response('ok');
  let u = null;
  try { u = await request.json(); } catch (e) { return none(); }
  const msg = u && (u.message || u.edited_message);
  if (!msg || !msg.chat || msg.is_automatic_forward) return none();
  const chat = msg.chat, group = chat.type === 'group' || chat.type === 'supergroup';
  const cfg = await siteCfg(env, url.origin);
  const isAdmin = !!(msg.sender_chat && msg.sender_chat.id === chat.id);   // an anonymous admin posts as the group itself
  if (group && !isAdmin && tgIsBad(msg, cfg)) return J({ method: 'deleteMessage', chat_id: chat.id, message_id: msg.message_id });
  if (!u.message) return none();
  const say = (what, text, extra) => {
    const base = { chat_id: chat.id, parse_mode: 'HTML', reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } };
    const markup = tgButtons(what, cfg, extra); if (markup) base.reply_markup = markup;
    if (TG_CARDS.includes(what)) return J({ method: 'sendPhoto', ...base, photo: TG_SITE + '/tg-banner.png', caption: text });
    return J({ method: 'sendMessage', ...base, text, link_preview_options: { is_disabled: true } });
  };
  if (msg.new_chat_members) {
    const people = msg.new_chat_members.filter(m => !m.is_bot);
    if (!people.length) return none();
    const name = tgEsc(String(people[0].first_name || 'friend').slice(0, 40));
    return say('welcome', `♊ <b>Welcome, ${name}</b>\n\nPollux remembers. Castor starts over. One fresh Robinhood Chain quiz every hour, every answer graded against chain data.\n\nType /hour for the latest score, /ca for the contract address, /help for everything else.\n⚠️ Admins will never DM you first.`);
  }
  if (!msg.text) return none();
  const what = tgIntent(msg.text);
  if (!what) return none();
  const live = await tgLive(env, what);
  if (live) return say(what, live[0], live[1]);
  const texts = tgTexts(cfg);
  return Object.prototype.hasOwnProperty.call(texts, what) ? say(what, texts[what]) : none();
}
