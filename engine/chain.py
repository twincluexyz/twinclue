"""Twinclue chain logic: the hour's questions and their answer keys, computed from Robinhood Chain logs (never by a model).
The question builders below are adapted from Casebook's m1/duel.py (MIT License, Copyright (c) 2026 Casebook contributors;
see LICENSE-casebook.txt). Changes: chain reads go through the Twinclue server's read-only RPC pass-through."""
import itertools, json, os, re, time, urllib.request, urllib.error
from collections import Counter
from Crypto.Hash import keccak as _keccak

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("TWIN_OUT") or os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
SITE = os.environ.get("TWIN_SITE", "https://twinclue.pages.dev")
FACTORY = "0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e"
LEVELS = {1: dict(n=6, calls=8), 2: dict(n=8, calls=12), 3: dict(n=8, calls=16)}
N_RETENTION = 2
UNLOCK_HOURS, UNLOCK_ACC = 12, 0.9
LOG_SHOW = 30
BLOCKS_PER_H = 36_000
ALLOWED = {"eth_blockNumber", "eth_getBlockByNumber", "eth_getLogs", "eth_call", "eth_getTransactionByHash",
           "eth_getTransactionReceipt", "eth_getCode", "eth_chainId"}
_KEY = None


def engine_key():
    global _KEY
    if _KEY is None:
        import subprocess
        _KEY = os.environ.get("TWIN_ENGINE_KEY") or subprocess.run(["security", "find-generic-password", "-a", "twinclue", "-s", "twinclue-engine-key", "-w"], capture_output=True, text=True).stdout.strip()
    return _KEY


def post(path, body, timeout=90, tries=3):
    data = json.dumps(body).encode()
    for k in range(tries):
        req = urllib.request.Request(SITE + path, data, {"content-type": "application/json", "x-engine-key": engine_key(), "user-agent": "twinclue-runner"})
        try: return json.load(urllib.request.urlopen(req, timeout=timeout))
        except urllib.error.HTTPError as e:
            try: return json.loads(e.read() or b"{}") | {"http": e.code}
            except Exception: return {"error": "http", "http": e.code}
        except Exception:
            if k == tries - 1: raise
            time.sleep(5 * (k + 1))


def log(msg):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + msg
    print(line, flush=True)
    with open(os.path.join(OUT, "run.log"), "a") as f: f.write(line + "\n")


RPC_HOST = "rpc.mainnet.chain.robinhood.com"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def resolve_rpc():
    """Resolve the official RPC host over DNS-over-HTTPS (this ISP answers plain DNS for it with a block page).
    Tries Cloudflare then Google, keeps the last good answer for when both are slow."""
    import socket
    ips, cache = [], os.path.join(OUT, "rpc_ips.json")
    for url in (f"https://1.1.1.1/dns-query?name={RPC_HOST}&type=A", f"https://8.8.8.8/resolve?name={RPC_HOST}&type=A"):
        try:
            q = urllib.request.Request(url, headers={"accept": "application/dns-json"})
            ips = [a["data"] for a in json.load(urllib.request.urlopen(q, timeout=12)).get("Answer", []) if a.get("type") == 1]
            if ips: break
        except Exception:
            continue
    if ips:
        try: json.dump(ips, open(cache, "w"))
        except Exception: pass
    else:
        try: ips = json.load(open(cache))
        except Exception: ips = ["172.66.147.70", "104.20.46.209"]
    orig = getattr(socket, "_tc_orig", socket.getaddrinfo)
    socket._tc_orig = orig
    socket.getaddrinfo = lambda host, *a, **k: orig(ips[0] if host == RPC_HOST else host, *a, **k)
    return ips


def rpc(method, params, tries=5):
    err = ""
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    for k in range(tries):
        try:
            req = urllib.request.Request(f"https://{RPC_HOST}", body, {"content-type": "application/json", "user-agent": UA})
            r = json.load(urllib.request.urlopen(req, timeout=60))
            if "result" in r or "error" in r: return r
            err = json.dumps(r)[:200]
        except Exception as e:
            err = str(e)[:200]
        time.sleep(2 * (k + 1))
    return {"error": {"message": "network: " + err}}


def call(method, params):
    r = rpc(method, params)
    if "error" in r: raise RuntimeError(f"{method}: {json.dumps(r['error'])[:200]}")
    return r["result"]


def logs(topics, a, b, address=FACTORY):
    """every log of address (one or a list) with these topics in [a, b]; halves the range when the RPC refuses it"""
    out, lo, step = [], a, b - a + 1
    while lo <= b:
        hi = min(b, lo + step - 1)
        r = rpc("eth_getLogs", [{"address": address, "topics": topics, "fromBlock": hex(lo), "toBlock": hex(hi)}])
        if "error" in r:
            if step <= 500: raise RuntimeError(f"getLogs failed: {r['error']}")
            step //= 2
            continue
        out += r["result"]
        lo = hi + 1
    return out

def kec(text):
    h = _keccak.new(digest_bits=256)
    h.update(text.encode())
    return "0x" + h.hexdigest()


# Topics copied from m0 and the earlier chain tools (their signatures are unknown); `check` confirms each against real logs.
T_LAUNCH = "0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607"  # factory: token created. topics token, curve, creator; data quote token (0 = ETH), 0, graduation target
T_GRAD = "0x0a44ef75df69c534f43cd6c1aa3ef8983065fe5fe79ef9e79f6494e6f258c259"    # factory: token graduated. topics token
T_BUY = "0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455"     # curve: buy. topics caller, recipient of the tokens
T_SELL = "0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df"    # curve: sell. topics caller (the tokens come from it), recipient of the proceeds
T_CURVE_GRAD = "0xf8d37a90738ae063b8b8058b66f5880cf3cf7ab0c5d4fa78219696591dfbfb67"  # curve: its own graduation event, often but not always in the factory's graduation tx
T_TRANSFER = kec("Transfer(address,address,uint256)")
SEL_TAX = kec("creatorTaxBps()")[:10]                    # on the curve
SEL_BALANCE = kec("balanceOf(address)")[:10]
SEL_SUPPLY = kec("totalSupply()")[:10]
ZERO = "0x" + "0" * 40
BURN = {ZERO, "0x000000000000000000000000000000000000dead"}   # a transfer here is a burn, never a sale


class Skip(Exception):
    """the chain data cannot give this kind a clean key this hour"""


def a1(e): return "0x" + e["topics"][1][-40:]
def a2(e): return "0x" + e["topics"][2][-40:]
def bn(e): return int(e["blockNumber"], 16)
def pad(a): return "0x" + a[2:].lower().rjust(64, "0")


def ref(e, what):
    return dict(what=what, tx=e["transactionHash"], logIndex=int(e["logIndex"], 16), block=bn(e), address=e["address"].lower(), topic0=e["topics"][0])


def qry(what, address, topics, a, b, n, **more):
    return dict(what=what, getLogs=dict(address=address, topics=topics, fromBlock=a, toBlock=b), count=n, **more)


def pick(rng, cands, good):
    """a random candidate, from the good ones 3 times in 4, so keys vary (mostly not 0, mostly not the creator)"""
    g = [x for x in cands if good(x)]
    return rng.choice(g if g and rng.random() < 0.75 else cands)


MIN_LAUNCHES = 6   # enough launches for six different questions
MAX_SPAN_H = 6     # how far a quiet hour looks back; the graduation range below covers the same six hours


def context(rng):
    """the launches an hour's questions come from: the last hour's, or in a quiet hour the last 2, 3, ... hours (at most
    MAX_SPAN_H), so the hour still gets its quiz. Every question names its own blocks, so a wider window changes no
    wording; `span` is the window in blocks."""
    head = int(call("eth_blockNumber", []), 16)
    span, L = 1, logs([T_LAUNCH], head - BLOCKS_PER_H, head)
    while len(L) < MIN_LAUNCHES and span < MAX_SPAN_H:
        span += 1
        L = logs([T_LAUNCH], head - span * BLOCKS_PER_H, head - (span - 1) * BLOCKS_PER_H - 1) + L
    if len(L) < MIN_LAUNCHES: raise RuntimeError(f"only {len(L)} launches in the last {span} hours")
    if span > 1: log(f"quiet hour: {len(L)} launches in the last {span} hours")
    G = logs([T_GRAD], head - 6 * BLOCKS_PER_H, head)
    ls = [dict(token=a1(e), curve=a2(e), creator="0x" + e["topics"][3][-40:], block=bn(e), log=e) for e in L]
    return dict(head=head, rng=rng, ls=ls, grads={a1(e): e for e in G}, span=span * BLOCKS_PER_H)


def by_address(es):
    out = {}
    for e in sorted(es, key=lambda e: (bn(e), int(e["logIndex"], 16))): out.setdefault(e["address"].lower(), []).append(e)
    return out


def trades(c):
    """Buy and Sell logs of every curve launched in the window, up to the head, by curve, oldest first (fetched once)"""
    if "trades" not in c:
        c["trades"] = by_address(logs([[T_BUY, T_SELL]], min(l["block"] for l in c["ls"]), c["head"], [l["curve"] for l in c["ls"]]))
    return c["trades"]


def xfers(c):
    """Transfer logs of every token launched in the window, up to the head, by token, oldest first (fetched once)"""
    if "xfers" not in c:
        c["xfers"] = by_address(logs([T_TRANSFER], min(l["block"] for l in c["ls"]), c["head"], [l["token"] for l in c["ls"]]))
    return c["xfers"]


def buys(c, l, a=0, b=None):
    b = c["head"] if b is None else b
    return [e for e in trades(c).get(l["curve"], []) if e["topics"][0] == T_BUY and a <= bn(e) <= b]


def live(c):
    """last-hour launches that have not graduated, with 1 to LOG_SHOW buys: every L3 query on them fits one getLogs page"""
    return [l for l in c["ls"] if l["token"] not in c["grads"] and 1 <= len(buys(c, l)) <= LOG_SHOW]


L1_KINDS = ["creator", "curve", "launch_block", "tax", "count", "graduated"]


def l1(c, kinds=L1_KINDS):
    """m0's six lookups with m0's selection logic; new are the wording (no launchpad name) and the evidence"""
    head, ls, grads, rng = c["head"], c["ls"], c["grads"], c["rng"]
    p = rng.sample(ls, 4)
    a = head - rng.randint(9_000, 30_000)
    b = a + rng.randint(3_000, 7_000)
    count = sum(1 for e in ls if a <= e["block"] <= b)
    if grads and rng.random() < 0.5:
        g_tok, g_ans = rng.choice(sorted(grads)), "yes"
    else:
        g_tok, g_ans = rng.choice([e["token"] for e in ls if e["token"] not in grads]), "no"
    g_ev = ref(grads[g_tok], "graduation event") if g_ans == "yes" else \
        qry("graduation events of this token (it launched inside this range)", FACTORY, [T_GRAD, pad(g_tok)], head - 6 * BLOCKS_PER_H, head, 0)
    tax = dict(kind="tax", q=f"What creator tax, in basis points, does the token {p[3]['token']} from the launchpad factory {FACTORY} charge on its bonding curve?",
               evidence=[ref(p[3]["log"], "launch event (curve)"), dict(what="creatorTaxBps() on the curve", eth_call=dict(to=p[3]["curve"], data=SEL_TAX), block=head)])
    if "tax" in kinds:
        tax["a"] = str(int(call("eth_call", [{"to": p[3]["curve"], "data": SEL_TAX}, hex(head)]), 16))
    tasks = [
        dict(kind="creator", q=f"Who created the token {p[0]['token']} from the launchpad factory {FACTORY}? Answer with the creator's address.", a=p[0]["creator"], evidence=[ref(p[0]["log"], "launch event (topic 3)")]),
        dict(kind="curve", q=f"What is the address of the bonding-curve contract of the token {p[1]['token']} from the launchpad factory {FACTORY}?", a=p[1]["curve"], evidence=[ref(p[1]["log"], "launch event (topic 2)")]),
        dict(kind="launch_block", q=f"In which block number did the launchpad factory {FACTORY} create the token {p[2]['token']}?", a=str(p[2]["block"]), evidence=[ref(p[2]["log"], "launch event")]),
        tax,
        dict(kind="count", q=f"How many tokens did the launchpad factory {FACTORY} create from block {a} to block {b}, inclusive?", a=str(count), evidence=[qry("launch events in the range", FACTORY, [T_LAUNCH], a, b, count)]),
        dict(kind="graduated", q=f"As of block {head}, had the token {g_tok} from the launchpad factory {FACTORY} graduated from its bonding curve? Answer yes or no.", a=g_ans, evidence=[g_ev]),
    ]
    return [t for t in tasks if t["kind"] in kinds]


# L2 Trace: two or three hops each

def first_buyer(c):
    cands = []
    for l in c["ls"]:
        e = next((e for e in buys(c, l) if a2(e) != l["creator"]), None)
        # a recipient that passes the tokens on in the same tx is a router: "who got the tokens" would be ambiguous
        if e and not any(x["transactionHash"] == e["transactionHash"] and a1(x) == a2(e) for x in xfers(c).get(l["token"], [])):
            cands.append((l, e))
    if not cands: raise Skip("no launch in the window has a clean first buy by someone other than its creator")
    l, e = c["rng"].choice(cands)
    return dict(kind="first_buyer", q=f"Not counting the token's creator, which address received tokens in the first buy on the bonding curve of the token {l['token']} from the launchpad factory {FACTORY}?",
                a=a2(e), evidence=[ref(l["log"], "launch event (creator, curve)"), ref(e, "first buy on the curve whose recipient (topic 2) is not the creator")], x=dict(l=l))


def buys_100(c):
    n = lambda l: len(buys(c, l, l["block"], l["block"] + 100))
    cands = [l for l in c["ls"] if l["block"] + 100 <= c["head"]]
    if not cands: raise Skip("no launch is 100 blocks old yet")
    l = pick(c["rng"], cands, lambda l: n(l) >= 2)
    k = n(l)
    return dict(kind="buys_100", q=f"How many buys did the bonding curve of the token {l['token']} from the launchpad factory {FACTORY} record from the token's launch block through 100 blocks later, inclusive?",
                a=str(k), evidence=[ref(l["log"], "launch event (curve, launch block)"), qry("buy events on the curve", l["curve"], [T_BUY], l["block"], l["block"] + 100, k)], x=dict(l=l))


def creator_sold(c):
    B, yes, no = c["head"], [], []
    for l in c["ls"]:
        out = [x for x in xfers(c).get(l["token"], []) if a1(x) == l["creator"]]
        direct = [x for x in out if a2(x) == l["curve"]]
        rest = [x for x in out if a2(x) != l["curve"] and a2(x) not in BURN]
        if direct: yes.append((l, direct))
        elif not rest: no.append((l, []))   # burns are not sales; tokens moved elsewhere (maybe a sale through a router) stay ambiguous
    if not yes and not no: raise Skip("every creator moved tokens only to addresses other than the curve")
    l, d = c["rng"].choice(yes if yes and (not no or c["rng"].random() < 0.5) else no)
    ev = [ref(l["log"], "launch event (creator, curve)"), qry("token Transfers from the creator to the curve", l["token"], [T_TRANSFER, pad(l["creator"]), pad(l["curve"])], l["block"], B, len(d))]
    if d: ev.append(ref(d[0], "first such Transfer"))
    return dict(kind="creator_sold", q=f"Up to block {B}, did the creator of the token {l['token']} from the launchpad factory {FACTORY} sell any of it from the creator's own address, sending tokens straight to the token's bonding curve? Answer yes or no.",
                a="yes" if d else "no", evidence=ev, x=dict(l=l, B=B))


def creator_launches(c):
    A, B = c["head"] - c["span"], c["head"]   # the same window as c["ls"], or the count would not match the question
    n = Counter(l["creator"] for l in c["ls"])
    l = pick(c["rng"], c["ls"], lambda l: n[l["creator"]] >= 2)
    k = n[l["creator"]]
    return dict(kind="creator_launches", q=f"How many tokens did the launchpad factory {FACTORY} create from block {A} to block {B}, inclusive, for the creator of the token {l['token']}?",
                a=str(k), evidence=[ref(l["log"], "launch event (creator)"), qry("launch events with this creator (topic 3)", FACTORY, [T_LAUNCH, None, None, pad(l["creator"])], A, B, k)], x=dict(l=l, A=A, B=B))


def sells_1000(c):
    # a count of Sell events: unambiguous although most sells come through routers (then the router is the seller topic)
    W = 1000
    n = lambda l: sum(1 for e in trades(c).get(l["curve"], []) if e["topics"][0] == T_SELL and bn(e) <= l["block"] + W)
    cands = [l for l in c["ls"] if l["block"] + W <= c["head"]]
    if not cands: raise Skip("no launch is 1000 blocks old yet")
    l = pick(c["rng"], cands, lambda l: n(l) >= 1)
    k = n(l)
    return dict(kind="sells_1000", q=f"How many sells did the bonding curve of the token {l['token']} from the launchpad factory {FACTORY} record from the token's launch block through {W} blocks later, inclusive?",
                a=str(k), evidence=[ref(l["log"], "launch event (curve, launch block)"), qry("sell events on the curve", l["curve"], [T_SELL], l["block"], l["block"] + W, k)], x=dict(l=l, W=W))


def grad_blocks(c):
    head, rng = c["head"], c["rng"]
    G = logs([T_GRAD], head - 7 * 24 * BLOCKS_PER_H, head)
    for g in rng.sample(G, min(6, len(G))):
        L = logs([T_LAUNCH, g["topics"][1]], max(1, head - 9_000_000), bn(g))   # inside one 10M getLogs span from the head
        # the curve's own graduation event is sometimes 1-100 blocks before the factory's; keep tokens where both share a tx,
        # so "the graduation block" is one block whichever event an agent reads
        if L and any(e["transactionHash"] == g["transactionHash"] for e in logs([T_CURVE_GRAD], bn(g), bn(g), a2(L[0]))):
            return dict(kind="grad_blocks", q=f"The token {a1(g)} from the launchpad factory {FACTORY} has graduated from its bonding curve. How many blocks after its launch did it graduate (the block of the factory's graduation event minus the block of the factory's launch event)?",
                        a=str(bn(g) - bn(L[0])), evidence=[ref(L[0], "launch event"), ref(g, "graduation event")], x=dict(l=dict(token=a1(g), curve=a2(L[0])), g=g))
    raise Skip("no sampled graduation of the last 7 days has its launch inside the last 9,000,000 blocks and one graduation tx")


# L3 Investigate: aggregation over many logs

def snipers(c):
    W = 20
    bl = lambda l: buys(c, l, l["block"], l["block"] + W)
    cands = [l for l in c["ls"] if l["block"] + W <= c["head"] and len(bl(l)) <= LOG_SHOW]
    if not cands: raise Skip("no launch is 20 blocks old yet")
    l = pick(c["rng"], cands, lambda l: len({a2(e) for e in bl(l)}) >= 2)
    who = sorted({a2(e) for e in bl(l)})
    return dict(kind="snipers", q=f"How many distinct addresses received tokens from the bonding curve of the token {l['token']} from the launchpad factory {FACTORY} in buys made from its launch block through {W} blocks later, inclusive?",
                a=str(len(who)), evidence=[ref(l["log"], "launch event (curve, launch block)"), qry("buy events on the curve; distinct recipients (topic 2)", l["curve"], [T_BUY], l["block"], l["block"] + W, len(bl(l)), recipients=who)], x=dict(l=l, W=W))


def most_buyers(c):
    head, rng, W = c["head"], c["rng"], 300
    ls = sorted(c["ls"], key=lambda l: (l["block"], int(l["log"]["logIndex"], 16)))
    for _ in range(60):
        k = rng.choice((3, 4))
        i = rng.randrange(len(ls) - k + 1)
        grp, rest = ls[i:i + k], ls[:i] + ls[i + k:]
        A, B = grp[0]["block"], grp[-1]["block"]
        if any(A <= l["block"] <= B for l in rest): continue                       # the range must hold exactly these launches
        if any(l["block"] + W > head or l["token"] in c["grads"] for l in grp): continue
        bl = {l["token"]: buys(c, l, l["block"], l["block"] + W) for l in grp}
        if any(len(v) > LOG_SHOW for v in bl.values()): continue
        n = {t: len({a2(e) for e in v}) for t, v in bl.items()}
        top = sorted(n.values(), reverse=True)
        if top[0] < 2 or top[0] == top[1]: continue
        return dict(kind="most_buyers", q=f"Of the tokens the launchpad factory {FACTORY} created from block {A} to block {B}, inclusive, which one had the most distinct buyers from its launch block through {W} blocks later? A buyer is an address that received tokens from the token's bonding curve in a buy. Answer with the token address.",
                    a=max(n, key=n.get), evidence=[qry("launch events in the range", FACTORY, [T_LAUNCH], A, B, k)] +
                    [qry(f"buys of {l['token']}: {n[l['token']]} distinct recipients (topic 2)", l["curve"], [T_BUY], l["block"], l["block"] + W, len(bl[l["token"]])) for l in grp], x=dict(grp=grp, W=W))
    raise Skip("no run of 3-4 consecutive launches with countable buys and a single leader")


def top_holder(c):
    B, cands = c["head"], []
    for l in c["ls"]:
        tl = xfers(c).get(l["token"], [])
        if l["token"] in c["grads"] or len(tl) > LOG_SHOW: continue
        bal = {}
        for x in tl:
            v = int(x["data"], 16)
            bal[a1(x)] = bal.get(a1(x), 0) - v
            bal[a2(x)] = bal.get(a2(x), 0) + v
        h = sorted(((v, a) for a, v in bal.items() if v > 0 and a not in (l["curve"], ZERO)), reverse=True)
        if h and (len(h) == 1 or h[0][0] >= 1.5 * h[1][0]): cands.append((l, h[:2], len(tl), bal))   # a clear leader, no near tie
    if not cands: raise Skip("no quiet token with a clear top holder")
    l, h, n, bal = pick(c["rng"], cands, lambda x: x[1][0][1] != x[0]["creator"])
    return dict(kind="top_holder", q=f"Not counting its bonding-curve contract, which address held the most of the token {l['token']} from the launchpad factory {FACTORY} at block {B}?",
                a=h[0][1], evidence=[ref(l["log"], "launch event (curve)"), qry("the token's Transfer events; balance = received minus sent", l["token"], [T_TRANSFER], l["block"], B, n, top=[[a, str(v)] for v, a in h])],
                x=dict(l=l, B=B, h=h, bal=bal))


def both_buyers(c):
    pairs = list(itertools.combinations(live(c), 2))
    if not pairs: raise Skip("fewer than two quiet, ungraduated launches with buys")
    s = lambda l: {a2(e) for e in buys(c, l)}
    p, q = pick(c["rng"], pairs, lambda pq: s(pq[0]) & s(pq[1]))
    B, both = c["head"], sorted(s(p) & s(q))
    return dict(kind="both_buyers", q=f"How many addresses received tokens from the bonding curves of both the token {p['token']} and the token {q['token']} (both from the launchpad factory {FACTORY}) in buys up to block {B}?",
                a=str(len(both)), evidence=[qry("buys of the first token", p["curve"], [T_BUY], p["block"], B, len(buys(c, p))), qry("buys of the second token", q["curve"], [T_BUY], q["block"], B, len(buys(c, q))),
                                            dict(what="recipients (topic 2) in both", addresses=both)], x=dict(pq=(p, q), B=B))


def repeat_buyers(c):
    cands = live(c)
    if not cands: raise Skip("no quiet, ungraduated launch with buys")
    rep = lambda l: sorted(a for a, m in Counter(a2(e) for e in buys(c, l)).items() if m >= 2)
    l = pick(c["rng"], cands, rep)
    B = c["head"]
    return dict(kind="repeat_buyers", q=f"How many addresses received tokens from the bonding curve of the token {l['token']} from the launchpad factory {FACTORY} in two or more separate buys up to block {B}?",
                a=str(len(rep(l))), evidence=[ref(l["log"], "launch event (curve)"), qry("buy events on the curve; recipients (topic 2) seen twice or more", l["curve"], [T_BUY], l["block"], B, len(buys(c, l)), addresses=rep(l))], x=dict(l=l, B=B))


KINDS = {1: L1_KINDS,
         2: ["first_buyer", "buys_100", "sells_1000", "creator_sold", "creator_launches", "grad_blocks"],
         3: ["snipers", "most_buyers", "top_holder", "both_buyers", "repeat_buyers"]}
BUILD = {k: (lambda c, k=k: l1(c, [k])[0]) for k in L1_KINDS}
BUILD.update({k: globals()[k] for k in KINDS[2] + KINDS[3]})


def make_hour(rng, level):
    """one hour of questions at this level: (context, tasks, skipped kinds with the reason)"""
    c = context(rng)
    tasks, skipped, bad = [], [], set()

    def add(kind, lvl, retention):
        try: t = BUILD[kind](c)
        except Skip as e:
            skipped.append(f"{kind}: {e}")
            bad.add(kind)
            return False
        if t["q"] in {x["q"] for x in tasks}: return False   # the same question twice
        tasks.append(dict(t, level=lvl, retention=retention, calls=LEVELS[lvl]["calls"]))
        return True

    if level == 1:
        tasks = [dict(t, level=1, retention=False, calls=LEVELS[1]["calls"]) for t in l1(c)]
    else:
        for lvl in ((1, 1) if level == 2 else (1, 2)):           # retention: two questions of earlier levels
            for k in rng.sample(KINDS[lvl], len(KINDS[lvl])):
                if k not in {t["kind"] for t in tasks} and add(k, lvl, True): break
        kinds = rng.sample(KINDS[level], len(KINDS[level]))
        for k in itertools.islice(itertools.cycle(kinds), 3 * len(kinds)):
            if sum(not t["retention"] for t in tasks) >= LEVELS[level]["n"] - N_RETENTION: break
            if k not in bad: add(k, level, False)
    rng.shuffle(tasks)
    return c, tasks, skipped


def norm(x):
    x = (x or "").strip().lower().strip("\"'` .")
    m = re.search(r"0x[0-9a-f]{40}", x)
    if m: return m.group(0)
    m = re.fullmatch(r"(yes|no)\b.*", x)
    if m: return m.group(1)
    m = re.search(r"\d[\d,_]*", x)
    return str(int(re.sub(r"[,_]", "", m.group(0)))) if m else x

