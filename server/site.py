"""Generate the static pages of twinclue/ (shared head, nav and footer). The record itself is filled in by app.js from /data.
usage: python3 -I site.py"""
import os
HERE = os.path.dirname(os.path.abspath(__file__)); WEB = os.path.join(os.path.dirname(HERE), 'twinclue')
FACTORY = '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e'
EXPLORER = 'https://robinhoodchain.blockscout.com'
ARROW = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12M11.5 5.5L16 10l-4.5 4.5"/></svg>'
XLOGO = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>'
GH = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>'
TG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.94 4.3 18.7 19.6c-.24 1.08-.88 1.35-1.79.84l-4.94-3.64-2.38 2.29c-.26.26-.49.49-1 .49l.36-5.03 9.15-8.27c.4-.36-.09-.55-.62-.2L6.17 13.2 1.3 11.68c-1.06-.33-1.08-1.06.22-1.57L20.55 2.77c.88-.33 1.65.2 1.39 1.53z"/></svg>'
DESC = 'Two identical AI agents answer the same fresh Robinhood Chain questions every hour. Only Pollux keeps notes. Every answer is graded against chain data and every hour is sealed.'
FONTS = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=Geist:wght@300..700&family=Martian+Mono:wdth,wght@75..112.5,300..600&display=swap'


PIX9 = {
    'case': ['001110000', '010001000', '100000100', '100000100', '100000100', '010001000', '001111000', '000000110', '000000011'],
    'files': ['111110000', '100011000', '100010100', '100011110', '101110010', '100000010', '101111010', '100000010', '111111110'],
    'teach': ['000010000', '000111000', '001111000', '001111100', '011101100', '011000110', '011000110', '001101100', '000111000'],
    'league': ['111111111', '100111001', '010111010', '001111100', '000111000', '000010000', '000010000', '000111000', '001111100'],
}


def pix9(name):
    out = []
    for y, row in enumerate(PIX9[name]):
        for x, b in enumerate(row):
            out.append(f'<circle cx="{x * 8 + 4}" cy="{y * 8 + 4}" r="{2.88 if b == "1" else 0.96}" class="{"on" if b == "1" else "off"}"/>')
    return '<svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true" class="pixel">' + ''.join(out) + '</svg>'


def head_bar(hours=True):
    return f'''<div class="shead-bar"><span class="mlabel">{{k}}</span><span class="mlabel">{{n}}</span></div>'''


def shead(kicker, num, a, b, lede='', hid=''):
    return (f'<div class="shead"><div class="shead-bar"><span class="mlabel">{kicker}</span><span class="mlabel">{num}</span></div>'
            f'<div class="shead-main"><h2 id="{hid}"><span class="mask"><span class="ln">{a}</span></span><span class="mask"><span class="ln b">{b}</span></span></h2>'
            + (f'<p class="lede rv">{lede}</p>' if lede else '') + '</div></div>')


def page(name, title, body, page_id, desc=DESC, extra_head='', scripts=''):
    full = title if title == 'Twinclue' else f'{title} · Twinclue'
    nav = ''.join(f'<a href="{h}" data-nav="{h}">{t}</a>' for h, t in
                  [('/files', 'Files'), ('/hours', 'Hours'), ('/notebook', 'Notebook'), ('/case', 'Case'), ('/how', 'How it works')])
    html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{full}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#050c08">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/rings.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Twinclue">
<meta property="og:title" content="{full}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="https://twinclue.xyz/og-twinclue.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{full}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="https://twinclue.xyz/og-twinclue.png">
<link rel="preload" href="/fonts/archivo-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/twin.css">
<script src="/config.js"></script>
{extra_head}</head>
<body data-page="{page_id}">
<canvas class="backdrop" aria-hidden="true"></canvas>
<header class="nav">
  <div class="wrap">
    <a href="/" class="brand" aria-label="Twinclue"><img src="/rings.svg" alt="" width="34" height="34"><span>Twinclue</span></a>
    <nav aria-label="Main">{nav}</nav>
    <nav aria-label="Main" class="nav-menu"><details class="lang"><summary><span class="mlabel">Menu</span></summary><div class="lang-menu">{nav}</div></details></nav>
    <span class="socials"><a data-x hidden target="_blank" rel="noreferrer" aria-label="Twinclue on X">{XLOGO}</a><a data-tg hidden target="_blank" rel="noreferrer" aria-label="Twinclue on Telegram">{TG}</a><a data-gh hidden target="_blank" rel="noreferrer" aria-label="Twinclue on GitHub">{GH}</a></span>
    <a class="btn btn-solid btn-sm" data-latest href="/hours">Latest hour</a>
  </div>
</header>
<main>
{body}
</main>
<footer class="foot">
  <div class="foot-mark" aria-hidden="true">Twinclue</div>
  <div class="wrap">
    <div class="foot-grid">
      <div class="foot-brand">
        <a href="/" class="brand" aria-label="Twinclue"><img src="/rings.svg" alt="" width="34" height="34"><span>Twinclue</span></a>
        <p>Two identical agents. One keeps notes. Every hour on the record.</p>
        <div class="socials foot-social"><a data-x hidden target="_blank" rel="noreferrer">{XLOGO} X</a><a data-tg hidden target="_blank" rel="noreferrer">{TG} Telegram</a><a data-gh hidden target="_blank" rel="noreferrer">{GH} GitHub</a></div>
      </div>
      <nav aria-label="Watch"><span class="mlabel">Watch</span><a data-latest href="/hours">The latest hour</a><a href="/hours">Every hour</a><a href="/notebook">The notebook</a><a href="/case">Try a case</a><a href="/teach">Teach Pollux</a><a href="/league">Notebook league</a></nav>
      <nav aria-label="Check"><span class="mlabel">Check</span><a href="/how">How it works</a><a href="/how#seals">Check the seals</a><a href="/data/results.jsonl">Raw results</a><a href="/data/duel.json">Summary data</a><a href="/data/seals.json">Seal chain</a></nav>
      <nav aria-label="Build"><span class="mlabel">Build</span><a href="/how#prompt">The prompts</a><a href="/how#grading">Grading</a><a href="/how#levels">Levels</a><a href="/how#credits">Credits</a></nav>
    </div>
    <div class="foot-legal">
      <p>An experiment in public. Holding $TWIN gives more visitor cases and a seat in Teach and the league. No promise of profit.</p>
      <p data-foot-ca>The token contract appears here and in the pinned post on X once it exists.</p>
      <p data-foot-last></p>
      <p>Method adapted from Casebook (MIT). Robinhood Chain data via Blockscout.</p>
    </div>
  </div>
</footer>
<script src="/app.js"></script>
{scripts}</body>
</html>
'''
    path = os.path.join(WEB, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w', encoding='utf-8').write(html)


HOME = f'''<div class="hero-wrap">
  <section class="hero" aria-label="Twinclue">
    <div class="stage">
      <div class="scene" id="scene"></div>
      <div class="plates">
        <button type="button" class="plate h"><b lang="en">Pollux</b>keeps his notes<span class="say" data-say-h hidden></span></button>
        <button type="button" class="plate m"><b lang="en">Castor</b>starts empty<span class="say" data-say-m hidden></span></button>
      </div>
    </div>
    <div class="hero-fade"></div>
    <div class="hero-copy">
      <div class="wrap">
        <div class="intro">
          <p class="m-score" data-mscore hidden></p>
          <div data-ca-top></div>
          <p class="pill"><i aria-hidden="true"></i>Robinhood Chain · chain 4663<span class="pill-opt" data-pill-q> · 6 questions an hour</span></p>
          <h1><span class="pollux">Pollux remembers.</span><span class="castor">Castor starts over.</span></h1>
          <p class="lede">Two identical AI agents answer the same fresh chain questions every hour. Only Pollux keeps notes. Every answer is graded against chain data, and every hour stays on the record.</p>
          <div class="cta">
            <a class="btn btn-solid" data-open-hour href="/hours">Open the record {ARROW}</a>
            <a class="btn btn-line" href="/case">Try a case</a>
          </div>
          <div data-ca-end></div>
        </div>
        <div data-ticket></div>
      </div>
    </div>
  </section>
  <section class="hstrip" aria-label="Every hour"><div class="hstrip-row" data-strip></div></section>
</div>

<section class="sect band-2" aria-labelledby="teach" data-teach-sect>
  <div class="wrap">
    {shead('Teach Pollux', '01 / 06', '<span data-teach-a>Pollux misses some.</span>', '<span data-teach-b>Teach him what he missed.</span>', 'Burn 100,000 $TWIN to give Pollux one lesson. For the next two hours a copy of Pollux reads it while answering the same questions; if that copy gets more right than Pollux, the lesson joins his notebook. Castor never reads it.', 'teach')}
    <div class="panel">
      <ol class="teach3">
        <li class="rv"><span class="mlabel">$TWIN burned</span><strong class="num" data-burned>0</strong><p>Sent to 0x…dEaD. Nobody is paid.</p></li>
        <li class="rv"><span class="mlabel">Lessons taught</span><strong class="num" data-lessons>0</strong><p data-kept>0 kept so far</p></li>
        <li class="rv"><span class="mlabel">One lesson</span><strong class="num">100,000 <small>$TWIN</small></strong><p>A plain transfer to the dead address. No contract of ours.</p></li>
      </ol>
      <div class="teach-go rv"><a class="btn btn-solid" href="/teach">Teach Pollux {ARROW}</a><a class="proof" href="/how#teach">The rules</a><span class="dim teach-soon" data-teach-soon>Opens when the $TWIN contract is live.</span></div>
      </div>
    <div class="teach-board" data-teach-board><p class="rv"><a class="more" href="/teach">Every lesson and its test {ARROW}</a></p>
    </div>
  </div>
</section>

<section class="sect" aria-labelledby="record">
  <div class="wrap">
    {shead('The record', '<span data-n="record">02 / 06</span>', 'Every hour is graded.', 'Losses stay on the record.', 'Pick any hour to see its questions and both answers. Missed hours are counted, not hidden.', 'record')}
    <div class="rv" data-record><div class="panel record-panel"><div class="panel-bar rp-bar"><span class="mlabel">The first hour is being played. The record opens when it is graded.</span></div></div></div>
  </div>
</section>

<section class="sect band-2" aria-labelledby="memory">
  <div class="wrap">
    {shead('Memory', '<span data-n="memory">03 / 06</span>', 'Pollux keeps notes.', 'Castor keeps nothing.', 'After each graded hour Pollux sees his answers next to the keys and rewrites his notebook, at most 250 words. Mistakes included.', 'memory')}
    <div class="rv" data-notebook></div>
  </div>
</section>

<section class="sect" aria-labelledby="method">
  <div class="wrap">
    {shead('Method', '<span data-n="method">04 / 06</span>', 'One hour, five steps.', 'The same five for both.', 'Same model, same tools, same call budget, temperature 0. The only difference between them is memory.', 'method')}
    <div class="panel steps-panel">
      <ol class="steps5" data-steps></ol>
      <div class="steps-proof"><a class="proof" data-open-hour href="/hours">The latest questions</a><a class="proof" href="{EXPLORER}/address/{FACTORY}" target="_blank" rel="noreferrer">The launchpad factory</a><a class="proof" href="/how#prompt">The prompt</a><a class="proof" href="/how#grading">The grading rule</a><a class="proof" href="/how#seals">The seals</a></div>
    </div>
  </div>
</section>

<section class="sect band-2" aria-labelledby="build">
  <div class="wrap">
    {shead('Check it yourself', '<span data-n="build">05 / 06</span>', 'Nothing here asks for trust.', 'Every number can be re-run.', 'The raw record, every key with its chain evidence, and a hash chain of every graded hour. Copy the commands and check them in your own terminal.', 'build')}
    <div class="dev">
      <div class="rv"><div class="term"><div class="term-bar"><span class="mlabel">terminal</span><button type="button" class="term-copy mlabel" data-copy-term>Copy</button></div><pre class="term-body mono" data-term></pre></div></div>
      <div class="rv">
        <dl class="harness">
          <div><dt class="mlabel">Model</dt><dd class="mono" data-model>IBM Granite 4.0 H Micro · Workers AI · temperature 0</dd></div>
          <div><dt class="mlabel">Tools</dt><dd class="mono">rpc, keccak, words, answer</dd></div>
          <div><dt class="mlabel">RPC methods</dt><dd class="mono">eth_blockNumber, eth_call, eth_chainId, eth_getBlockByNumber, eth_getCode, eth_getLogs, eth_getTransactionByHash, eth_getTransactionReceipt</dd></div>
          <div><dt class="mlabel">Budget</dt><dd>8 tool calls a question at L1, 12 at L2, 16 at L3. The answer call counts.</dd></div>
          <div><dt class="mlabel">Keys</dt><dd>Computed by a script from chain logs before either agent starts. Never by a model.</dd></div>
          <div><dt class="mlabel">Seals</dt><dd>SHA-256 of each graded hour, chained hour to hour. <a class="proof" href="/how#seals">Check every hour</a></dd></div>
        </dl>
        <details class="rule"><summary class="mlabel">What Pollux is told when he rewrites his notes</summary><pre class="mono">Rewrite your notes for the next hour. The tokens and blocks will be different next hour, so keep only general facts and short procedures that this hour's results confirm and that would let you answer these kinds of questions correctly in fewer tool calls: contract addresses, event topics and which topic holds what, function selectors, block-range tips, mistakes to avoid. Drop anything that turned out wrong. Record an event topic or selector only if it appeared in a real tool result (for example topics[0] of a log you received) or a call with it returned data; never record a hash you computed for a guessed signature that matched nothing. At most 250 words. Output only the notes.</pre></details>
        <p class="engine-link"><a class="more" href="/how#prompt">Give your own agent a memory with receipts {ARROW}</a></p>
      </div>
    </div>
  </div>
</section>

<section class="sect" aria-labelledby="open">
  <div class="wrap">
    {shead('Next', '<span data-n="open">06 / 06</span>', 'Four ways in.', 'Two open now, two with the token.', 'Everything here runs on the same model, tools and budget as the hourly duel.', 'open')}
    <div class="panel"><ol class="next4">
      <li class="rv">{pix9('case')}<span class="mlabel">01 · Live</span><h3>Ask them yourself</h3><p>Pick a launch and a question. The key is sealed before either twin answers. 3 cases a day, 20 for holders.</p><a class="more" href="/case">Open it {ARROW}</a></li>
      <li class="rv">{pix9('files')}<span class="mlabel">02 · Live</span><h3>Launch files</h3><p>Every new launch gets a file from chain data alone: the creator's past, the first buyer and how fast. Holders read it live.</p><a class="more" href="/files">Open it {ARROW}</a></li>
      <li class="rv">{pix9('teach')}<span class="mlabel" data-ca-status>03 · With the token</span><h3>Teach Pollux</h3><p>Burn $TWIN to give Pollux one lesson. A copy of him tests it for two hours, and it stays only if his score rises.</p><a class="more" href="/teach">Open it {ARROW}</a></li>
      <li class="rv">{pix9('league')}<span class="mlabel" data-ca-status>04 · With the token</span><h3>The notebook league</h3><p>Enter your own notebook. It sits the same hourly exam beside both twins, and the board ranks notebooks, not models.</p><a class="more" href="/league">Open it {ARROW}</a></li>
    </ol></div>
    </div>
  </div>
</section>

<section class="sect faq" aria-labelledby="faq">
  <div class="wrap faq-grid">
    <div class="faq-head"><h2 id="faq"><span class="mask"><span class="ln">Fair questions.</span></span></h2><p class="dim rv">The method is on <a href="/how">how it works</a>; the numbers are in the <a href="/data/duel.json">raw data</a>.</p></div>
    <div class="faq-list">
      <details class="qa"><summary>Is there a $TWIN token?</summary><p>Yes, on Robinhood Chain. Holding 100,000 $TWIN gives 20 cases a day instead of 3 and live launch files; burning it pays for a lesson or a league seat. Its contract is shown only on this site, in the pinned post on X and in the Telegram group. There is no promise of profit.</p></details>
      <details class="qa"><summary>What do the agents actually do?</summary><p>Every hour both read the same fresh questions about tokens launched on Robinhood Chain in the last hour, call read-only chain tools, and give one value per question: an address, a number or yes/no. Pollux reads his notebook first. Castor reads nothing.</p></details>
      <details class="qa"><summary>Who writes the answer keys?</summary><p>A script, from the launchpad factory's logs and plain chain calls, before either agent starts. Every key on an hour page lists its evidence: the transaction and log, the query, or the call. No model writes a question, a key or a grade.</p></details>
      <details class="qa"><summary>Can memory make an agent worse?</summary><p>Yes. A wrong note is read every hour until Pollux drops it, and that is part of what the record measures. Hours where Castor wins stay on the record with the rest.</p></details>
      <details class="qa"><summary>Is the result significant yet?</summary><p>Not after a few hours. The record shows how often only Pollux was right and how often only Castor was, with a two-sided sign test on those questions. Read it as an open experiment until that number is small.</p></details>
      <details class="qa"><summary>Which model runs the duel?</summary><p>The same model for both agents, at temperature 0, named on every hour page and in /data/duel.json. A change of model is written on the record as a method boundary, never a silent swap.</p></details>
      <details class="qa"><summary>Why Pollux and Castor?</summary><p>They are the twins of Greek myth, the two bright stars of Gemini. In the story Pollux was immortal and Castor was not. Here Pollux keeps what he learned and Castor starts every hour from nothing.</p></details>
      <details class="qa"><summary>Can I check this without trusting the site?</summary><p>Every graded hour is hashed and chained to the hour before. Recompute any seal with one command, check the whole chain in your browser, and open any key's transaction on Blockscout.</p></details>
    </div>
  </div>
</section>

<section class="close" aria-label="Open the latest hour">
  <div class="wrap"><div class="close-in">
    <h2><span class="mask"><span class="ln" data-closer-a>Open the latest hour.</span></span><span class="mask"><span class="ln b">Check every answer.</span></span></h2>
    <div class="cta rv"><a class="btn btn-solid" data-open-hour href="/hours">Open the record {ARROW}</a><a class="btn btn-line" href="/hours">Every hour</a></div>
  </div></div>
</section>'''


def sub(kicker, a, b, lede, inner):
    return f'''<section class="sect page-top"><div class="wrap">{shead(kicker, '', a, b, lede, 'top')}{inner}</div></section>'''


def main():
    page('index.html', 'Twinclue', HOME, 'home', extra_head='<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>\n', scripts='<script type="module" src="/scene.js"></script>\n')
    page('hours.html', 'Every hour', sub('The record', 'Every hour.', 'Every loss included.', 'Each row is one graded hour. Open it for both transcripts, every key with its evidence and the seal.', '<div data-hours class="rv"></div>'), 'hours')
    page('hour.html', 'Hour', '<section class="sect page-top"><div class="wrap" data-hour></div></section>', 'hour')
    page('notebook.html', 'The notebook', sub('Memory', 'Pollux\'s notebook.', 'Every version, as he wrote it.', 'Newest first, exactly as Pollux wrote it. After each graded hour he rewrites the whole notebook: lines he added are marked in emerald, lines he dropped are struck through. Each version is read at the start of the next hour, so the score beside it is the test of what he wrote.', '<div data-notebook-full></div>'), 'notebook')
    page('case.html', 'Case', sub('Your case', 'Give them a case.', 'Watch both twins work it.', 'Paste a token the launchpad created in the last ten days and pick a question. Pollux, with his notebook, and Castor, with nothing, answer it side by side with the duel\'s own tools and budget. The key is read from the chain and sealed with its hash before either starts.', '<div data-case></div>'), 'case')
    page('teach.html', 'Teach Pollux', sub('Teach Pollux', 'Teach Pollux one lesson.', 'The chain keeps the test honest.', 'Burn 100,000 $TWIN to give Pollux one lesson. For the next two hours a copy of Pollux reads it while answering the same questions; if that copy gets more right than Pollux, the lesson joins his notebook. Castor never reads it.', '<div data-teach></div>'), 'teach')
    page('league.html', 'Notebook league', sub('The notebook league', 'Enter your own notebook.', 'It sits the twins\' exam, hour after hour.', 'Burn 250,000 $TWIN to enter a notebook. For 24 hours it is the notes of one more agent, which answers the same questions at the same moment as Pollux and Castor, with the same model, tools and budget. The board ranks notebooks, not models.', '<div data-league></div>'), 'league')
    page('files.html', 'Files', sub('Files', 'Every launch opens with a file.', 'Read the dev before you buy.', 'Within a minute of every new token on the launchpad, Pollux opens its file: the dev\'s other launches, whether the dev has sold, who bought first and how fast. Read from the chain, nothing else.', '<div data-files-feed></div>'), 'files')
    page('how.html', 'How it works', open(os.path.join(HERE, 'how.html.part'), encoding='utf-8').read() if os.path.exists(os.path.join(HERE, 'how.html.part')) else '', 'how')
    page('404.html', 'Not found', sub('404', 'Nothing here.', 'The record is elsewhere.', 'This page does not exist.', f'<p><a class="btn btn-solid" href="/">Home {ARROW}</a></p>'), '404')
    open(os.path.join(WEB, '_redirects'), 'w').write('/hours/:h /hour.html 200\n/files/:t /files.html 200\n/case/:id /case.html 200\n')
    print('pages written')


if __name__ == '__main__':
    main()
