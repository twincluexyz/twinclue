"""Twinclue files: every launch on the launchpad factory gets a file within about a minute, from chain data alone (no model).
A file is the launch plus its creator's record at that moment (launches in 24 hours and 7 days, how many of them graduated)
and its first buyer that is not the creator (the duel's rule), with how many seconds after the launch block that buy came,
and how many launches that wallet bought first in the last 24 hours. Holders read files live; the server shows everyone
else only files older than 15 minutes. State: out/files_state.json. Runs as a thread of twin.py."""
import json, os, time
import chain as C
from chain import log, post, OUT

DAY_B = 24 * C.BLOCKS_PER_H
WEEK_B = 7 * DAY_B
P = lambda n: os.path.join(OUT, n)


def load():
    try: return json.load(open(P("files_state.json")))
    except Exception: return dict(scanned=0, launches={}, grads=[], files=[], firsts={})


def save(st):
    tmp = P("files_state.json.tmp"); json.dump(st, open(tmp, "w")); os.replace(tmp, P("files_state.json"))


def block_ts(n, cache={}):
    if n not in cache:
        b = C.call("eth_getBlockByNumber", [hex(n), False]); cache[n] = int(b["timestamp"], 16)
        if len(cache) > 5000: cache.clear()
    return cache[n]


def scan(st, head):
    """launch and graduation logs since the last scan (the first scan reads 7 days)"""
    a = st["scanned"] + 1 if st["scanned"] else head - WEEK_B
    for e in C.logs([C.T_LAUNCH], a, head):
        tok = C.a1(e); st["launches"][tok] = dict(curve=C.a2(e), creator="0x" + e["topics"][3][-40:], block=C.bn(e))
    for g in C.logs([C.T_GRAD], a, head): st["grads"].append(C.a1(g))
    st["scanned"] = head
    cut = head - WEEK_B
    st["launches"] = {t: l for t, l in st["launches"].items() if l["block"] >= cut}
    st["grads"] = st["grads"][-20000:]


def first_buy(l, head):
    """first buy on the curve whose recipient is not the creator, within 600 blocks of the launch"""
    es = C.logs([C.T_BUY], l["block"], min(head, l["block"] + 600), l["curve"])
    for e in sorted(es, key=lambda e: (C.bn(e), int(e["logIndex"], 16))):
        if C.a2(e) != l["creator"]: return e
    return None


def abi_str(h):
    """an ABI-encoded string (or a bytes32) from eth_call"""
    try:
        b = bytes.fromhex(h[2:])
        if len(b) >= 64:
            off = int.from_bytes(b[:32], "big")
            if off == 32:
                n = int.from_bytes(b[32:64], "big")
                if n < 200: return b[64:64 + n].decode("utf-8", "replace").strip()
        return b.rstrip(b"\0").decode("utf-8", "replace").strip()
    except Exception:
        return ""


def token_meta(tok):
    out = {}
    for k, sel in (("name", "0x06fdde03"), ("symbol", "0x95d89b41")):
        try: out[k] = "".join(ch for ch in abi_str(C.call("eth_call", [{"to": tok, "data": sel}, "latest"])) if ch.isprintable())[:40]
        except Exception: out[k] = ""
    return out


def trades(f, head):
    """buys and sells on the token's curve since the last check; when the creator first sold"""
    a = f.get("checked_block", f["block"] - 1) + 1
    if a > head: return
    es = C.logs([[C.T_BUY, C.T_SELL]], a, head, f["curve"])
    f["buys"] = f.get("buys", 0) + sum(1 for e in es if e["topics"][0] == C.T_BUY)
    f["sells"] = f.get("sells", 0) + sum(1 for e in es if e["topics"][0] == C.T_SELL)
    if "dev_sold_s" not in f:
        dev = [e for e in es if e["topics"][0] == C.T_SELL and C.a1(e) == f["creator"]]
        if dev:
            e = min(dev, key=lambda e: (C.bn(e), int(e["logIndex"], 16)))
            f["dev_sold_s"] = max(0, block_ts(C.bn(e)) - f["t"]); f["dev_sold_tx"] = e["transactionHash"]
    f["checked_block"] = head; f["checked"] = int(time.time())


def make(st, tok, head):
    l = st["launches"][tok]
    mine = [x for x in st["launches"].values() if x["creator"] == l["creator"]]
    grads = set(st["grads"])
    d1 = sum(1 for x in mine if x["block"] >= head - DAY_B)
    gtok = [t for t, x in st["launches"].items() if x["creator"] == l["creator"] and t in grads]
    t0 = block_ts(l["block"])
    f = dict(token=tok, curve=l["curve"], creator=l["creator"], block=l["block"], t=t0, d1=d1, d7=len(mine), grad=len(gtok))
    f.update(token_meta(tok))
    e = first_buy(l, head)
    if e:
        f["first"] = C.a2(e); f["first_s"] = max(0, block_ts(C.bn(e)) - t0); f["first_tx"] = e["transactionHash"]
        st["firsts"].setdefault(f["first"], []).append(t0)
    notes = []
    if f["d7"] > 1: notes.append(f"This creator launched {f['d7']} tokens in 7 days; {f['grad']} graduated.")
    else: notes.append("The creator's first launch in 7 days.")
    if e:
        n24 = len([t for t in st["firsts"].get(f["first"], []) if t >= t0 - 86400])
        f["first_n24"] = n24
        if n24 >= 3: notes.append(f"Its first buyer bought first on at least {n24} launches in the last 24 hours.")
    f["note"] = " ".join(notes)
    try: trades(f, head)
    except Exception as ex: log(f"trades {tok}: {str(ex)[:120]}")
    return f


def publish(st, head):
    now = time.time()
    files = sorted(st["files"], key=lambda f: -f["t"])[:80]
    week = sorted(((len(ts), a) for a, ts in st["firsts"].items()), reverse=True)
    rank = {a: (i + 1, n) for i, (n, a) in enumerate(week)}
    for f in files:
        if f.get("first") in rank: f["first_rank"], f["first_n7"] = rank[f["first"]]
    day = [x for x in st["launches"].values() if x["block"] >= head - DAY_B]
    devs = {}
    for x in day: devs[x["creator"]] = devs.get(x["creator"], 0) + 1
    d24 = sorted((len([t for t in ts if t >= now - 86400]) for ts in st["firsts"].values()), reverse=True)
    summary = dict(launches=len(day), devs=len(devs), repeat_devs=sum(1 for n in devs.values() if n > 1), first_buys=sum(d24), top8=sum(d24[:8]))
    lead = sorted(((len([t for t in ts if t >= now - 86400]), a) for a, ts in st["firsts"].items()), reverse=True)[:10]
    post("/engine/put", dict(items=[dict(k="files.json", v=json.dumps(dict(updated=int(now), summary=summary, files=files, first_buyers=[dict(address=a, n=n) for n, a in lead if n > 0])))]
                         + [dict(k=f"files/{f['token']}.json", v=json.dumps(f)) for f in files[:12]]))


def loop():
    st = load()
    while True:
        try:
            C.resolve_rpc()
            head = int(C.call("eth_blockNumber", []), 16)
            scan(st, head)
            have = {f["token"] for f in st["files"]}
            new = [t for t, l in st["launches"].items() if t not in have and l["block"] >= head - 2 * C.BLOCKS_PER_H and l["block"] <= head - 300]
            for tok in sorted(new, key=lambda t: st["launches"][t]["block"])[:40]:
                try: st["files"].append(make(st, tok, head))
                except Exception as e: log(f"file {tok}: {str(e)[:120]}")
            st["files"] = sorted(st["files"], key=lambda f: -f["t"])[:400]
            # recent files: trades and whether the dev sold, refreshed every few minutes for three hours
            fresh = sorted([f for f in st["files"] if f["t"] >= time.time() - 3 * 3600 and time.time() - f.get("checked", 0) >= 150], key=lambda f: f.get("checked", 0))[:20]
            for f in fresh:
                if not f.get("symbol") and not f.get("name"):
                    try: f.update(token_meta(f["token"]))
                    except Exception: pass
                try: trades(f, head)
                except Exception as e: log(f"trades {f['token']}: {str(e)[:120]}")
            for a in list(st["firsts"]): st["firsts"][a] = [t for t in st["firsts"][a] if t >= time.time() - 7 * 86400]
            st["firsts"] = {a: v for a, v in st["firsts"].items() if v}
            save(st)
            st["tick"] = st.get("tick", 0) + 1
            if new or (fresh and st["tick"] % 2 == 0): publish(st, head)
        except Exception as e:
            log(f"files loop: {str(e)[:200]}")
        time.sleep(60)
