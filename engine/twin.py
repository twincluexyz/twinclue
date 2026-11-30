"""Twinclue runner: the hourly duel, visitor cases, burn checks and the public record.

Two identical agents answer the same fresh Robinhood Chain questions every hour. POLLUX (arm A) keeps a notebook that his
own reflection rewrites after every graded hour; CASTOR (arm B) starts empty every hour. Same model, same tools, same
call budget, temperature 0. Every answer key comes from chain data (chain.py), never from a model.

The duel's method (levels, budgets, prompts, grading, reflection, lessons, league) follows Casebook's m1 (MIT License,
Copyright (c) 2026 Casebook contributors; see LICENSE-casebook.txt). Twinclue changes: the model runs on Cloudflare
Workers AI through the Twinclue server; lessons and league entries are paid by a plain burn transfer of $TWIN to
0x...dEaD, checked from the transaction receipt (no contract of ours); each graded hour is sealed into a SHA-256 hash
chain published at /data/seals.json (and committed to GitHub when TWIN_GITHUB is set).

usage: python3 twin.py run          hourly duel + queue worker (the service)
       python3 twin.py once         one hour now
       python3 twin.py publish      rebuild and upload the public record from out/
       python3 twin.py queue        process the request queue once"""
import hashlib, json, math, os, random, re, secrets, subprocess, sys, threading, time
import chain as C
from chain import log, post, norm, OUT

def _or_key():
    """an OpenRouter key in the Keychain switches the duel to Casebook's model; without it the free Workers AI model runs"""
    try: return subprocess.run(["security", "find-generic-password", "-a", "twinclue", "-s", "twinclue-openrouter-key", "-w"], capture_output=True, text=True).stdout.strip()
    except Exception: return ""


OR_KEY = _or_key()
OR_CAP_USD = float(os.environ.get("TWIN_DAY_CAP", "3"))          # daily spend cap on OpenRouter
if OR_KEY:
    MODEL, MODEL_NAME = os.environ.get("TWIN_OR_MODEL", "deepseek/deepseek-v4.1-flash"), "DeepSeek V4.1 Flash (OpenRouter)"
else:
    MODEL, MODEL_NAME = os.environ.get("TWIN_MODEL", "@cf/ibm-granite/granite-4.0-h-micro"), "IBM Granite 4.0 H Micro (Workers AI)"
DEAD = "0x000000000000000000000000000000000000dead"
TEACH_BURN, LEAGUE_BURN = 100_000, 250_000
TEST_HOURS, KEEP_MAX = 2, 10                 # lessons: tested 2 hours, the newest 10 kept ones are read
LEAGUE_HOURS, LEAGUE_PLAYING = 24, 3
LOCK = threading.RLock()                     # one model job at a time (an hour, or a case)

BASE = f"""You answer questions about Robinhood Chain (chain id 4663, an Arbitrum Orbit L2 making about 9-10 blocks a second) with read-only tools.
The questions are about tokens from the launchpad factory {C.FACTORY}. It creates every one of these tokens and emits an event when it does, and a different event when a token graduates from its bonding curve. Each token trades on its own bonding-curve contract until it graduates; the curve contract has a function creatorTaxBps(), and it emits an event for every buy and every sell.
Tools: rpc (read-only JSON-RPC), keccak (keccak-256 of a text such as a function or event signature), words (split hex data into 32-byte words), answer (your final answer).
You have at most {{calls}} tool calls in total, and the answer call counts. Give only the value in the answer: an address, a number, or yes/no."""
TOOLS = [
    {"type": "function", "function": {"name": "rpc", "description": "Read-only JSON-RPC call to Robinhood Chain. Methods: " + ", ".join(sorted(C.ALLOWED)) + ".",
     "parameters": {"type": "object", "properties": {"method": {"type": "string"}, "params": {"type": "array", "items": {}}}, "required": ["method", "params"]}}},
    {"type": "function", "function": {"name": "keccak", "description": "keccak-256 of a UTF-8 text, for example 'transfer(address,uint256)'. Returns 0x hex.",
     "parameters": {"type": "object", "properties": {"text": {"type": "string"}}, "required": ["text"]}}},
    {"type": "function", "function": {"name": "words", "description": "Split 0x hex data into 32-byte words, each shown as hex, integer and address.",
     "parameters": {"type": "object", "properties": {"hex": {"type": "string"}}, "required": ["hex"]}}},
    {"type": "function", "function": {"name": "answer", "description": "Your final answer: only the value (an address, a number or yes/no).",
     "parameters": {"type": "object", "properties": {"value": {"type": "string"}}, "required": ["value"]}}},
]


def P(name): return os.path.join(OUT, name)


def put_file(name, text):
    tmp = P(name + ".tmp")
    with open(tmp, "w") as f: f.write(text)
    os.replace(tmp, P(name))


def jload(name, default):
    try: return json.load(open(P(name)))
    except Exception: return default


# ---------- the agents ----------

def tidy_rpc(args):
    """The harness accepts the common shapes a small model writes (the same for every arm): params nested in params,
    params as a JSON string, one object instead of an array, and "true"/"false" as strings."""
    m, p = args.get("method"), args.get("params")
    if isinstance(p, dict) and "params" in p: m, p = p.get("method", m), p["params"]
    if isinstance(p, str):
        try: p = json.loads(p)
        except Exception: p = [p]
    if isinstance(p, dict): p = [p]
    if p is None: p = []
    if isinstance(p, list): p = [{"true": True, "false": False}.get(x, x) if isinstance(x, str) else x for x in p]
    return m, p


def parse_args(raw):
    try: a = json.loads(raw or "{}")
    except Exception:
        mm = re.search(r"\{.*\}", raw or "", re.S)
        try: a = json.loads(mm.group(0)) if mm else {}
        except Exception: a = {}
    for _ in range(2):
        if isinstance(a, str):
            try: a = json.loads(a)
            except Exception: break
    return a if isinstance(a, dict) else {}


def run_tool(name, args):
    if name == "rpc":
        m, p = tidy_rpc(args)
        if m not in C.ALLOWED: return "error: method not allowed. Use one of: " + ", ".join(sorted(C.ALLOWED))
        if not isinstance(p, list): return "error: params must be a JSON array"
        r = C.rpc(m, p, tries=2)
        if "error" in r: return "error: " + json.dumps(r["error"])[:400]
        res = r.get("result")
        if m == "eth_getLogs" and isinstance(res, list):
            first = [dict(block=int(x["blockNumber"], 16), address=x["address"], topics=x["topics"], data=x["data"][:200], tx=x["transactionHash"]) for x in res[:C.LOG_SHOW]]
            return json.dumps(dict(count=len(res), first=first))
        if m == "eth_getBlockByNumber" and isinstance(res, dict):
            res = {k: res.get(k) for k in ("number", "timestamp", "hash")}
        s = json.dumps(res)
        return s if len(s) <= 3000 else s[:3000] + "...(truncated)"
    if name == "keccak":
        return C.kec(str(args.get("text", "")))
    if name == "words":
        hx = str(args.get("hex", ""))
        hx = hx[2:] if hx.startswith("0x") else hx
        out = []
        for i in range(0, min(len(hx), 64 * 12), 64):
            w = hx[i:i + 64]
            if len(w) < 64: break
            out.append(dict(i=i // 64, hex="0x" + w, int=str(int(w, 16)), address="0x" + w[-40:]))
        return json.dumps(out)
    return "error: unknown tool"


def add_spend(neurons):
    s = jload("spend.json", dict(neurons=0.0, calls=0, day={}))
    d = time.strftime("%Y-%m-%d", time.gmtime())
    s["neurons"] += neurons; s["calls"] += 1; s.setdefault("day", {})[d] = s["day"].get(d, 0) + neurons
    put_file("spend.json", json.dumps(s))


class Budget(Exception): pass


def chat_or(messages, tools=None, max_tokens=900):
    import urllib.request
    d = time.strftime("%Y-%m-%d", time.gmtime())
    if jload("spend.json", {}).get("usd_day", {}).get(d, 0) >= OR_CAP_USD: raise Budget("daily OpenRouter cap reached")
    # DeepSeek V4.1 Flash thinks before it answers: give it a small reasoning budget and room for the answer on top,
    # or the reasoning eats the whole limit and the reply comes back empty (hour 0 of 30 Nov did exactly that)
    body = {"model": MODEL, "messages": messages, "temperature": 0, "max_tokens": max(max_tokens, 3000), "usage": {"include": True},
            "reasoning": {"effort": os.environ.get("TWIN_OR_EFFORT", "low")}}
    if tools: body["tools"] = tools
    err = ""
    for k in range(6):
        try:
            req = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions", json.dumps(body).encode(),
                                         {"content-type": "application/json", "authorization": "Bearer " + OR_KEY, "user-agent": "twinclue-runner"})
            r = json.load(urllib.request.urlopen(req, timeout=180))
            if "error" in r: raise RuntimeError(str(r["error"])[:300])
            usd = float((r.get("usage") or {}).get("cost") or 0)
            s = jload("spend.json", dict(neurons=0.0, calls=0, day={})); s["calls"] += 1
            s["usd"] = s.get("usd", 0) + usd; s.setdefault("usd_day", {})[d] = s.get("usd_day", {}).get(d, 0) + usd
            put_file("spend.json", json.dumps(s))
            return r
        except Exception as e:
            err = str(e)[:300]
        time.sleep(min(60, 8 * (k + 1)))
    raise RuntimeError("model: " + err)


def chat(messages, tools=None, max_tokens=900):
    if OR_KEY: return chat_or(messages, tools, max_tokens)
    body = {"model": MODEL, "messages": messages, "temperature": 0, "max_tokens": max_tokens}
    if tools: body["tools"] = tools
    err = ""
    for k in range(8):   # this connection drops now and then: keep trying for a few minutes before giving up
        try:
            r = post("/engine/llm", body, timeout=180)
            if r.get("error") == "budget": raise Budget(r.get("message"))
            if "choices" in r:
                add_spend(float((r.get("usage") or {}).get("neurons") or 0))
                return r
            err = json.dumps(r)[:300]
        except Budget: raise
        except Exception as e:
            err = str(e)[:300]
        time.sleep(min(60, 8 * (k + 1)))
    raise RuntimeError("model: " + err)


def solve(task, notes, on_step=None):
    """one agent on one question (Casebook's loop: every tool call answered, one nudge, one last turn when out of calls)"""
    budget = task["calls"]
    system = BASE.format(calls=budget) + (f"\n\nYour notes from earlier hours:\n{notes}" if notes else "")
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": task["q"]}]
    trace, calls, ans, nudged = [], 0, None, False
    while ans is None and calls < budget:
        m = chat(msgs, TOOLS)["choices"][0]["message"]
        msgs.append({k: v for k, v in m.items() if k in ("role", "content", "tool_calls") and v is not None})
        tcs = m.get("tool_calls") or []
        if not tcs:
            if nudged:
                ans = (m.get("content") or "").strip() or None
                break
            nudged = True
            msgs.append({"role": "user", "content": "Use the answer tool for your final answer."})
            continue
        for tc in tcs:
            name = tc["function"]["name"]
            args = parse_args(tc["function"].get("arguments"))
            if not args and tc["function"].get("arguments") not in (None, "", "{}"): args = {"_raw": str(tc["function"].get("arguments"))[:200]}
            if ans is not None or calls >= budget:
                msgs.append({"role": "tool", "tool_call_id": tc["id"], "content": "skipped: tool budget used up"})
                continue
            calls += 1
            if name == "answer":
                ans = str(args.get("value", "")).strip()
                msgs.append({"role": "tool", "tool_call_id": tc["id"], "content": "ok"})
                continue
            out = run_tool(name, args)
            trace.append(dict(tool=name, args=args, out=out[:240]))
            if on_step: on_step(trace[-1], calls)
            msgs.append({"role": "tool", "tool_call_id": tc["id"], "content": out})
    if ans is None and calls >= budget:
        msgs.append({"role": "user", "content": "Your tool budget is used up. Give your final answer now with the answer tool."})
        m = chat(msgs, TOOLS)["choices"][0]["message"]
        for tc in m.get("tool_calls") or []:
            if tc["function"]["name"] == "answer":
                try: ans = str(json.loads(tc["function"].get("arguments") or "{}").get("value", "")).strip()
                except Exception: pass
                break
        if ans is None: ans = (m.get("content") or "").strip() or None
    return dict(answer=ans, calls=calls, trace=trace)


def reflect(notes, rows):
    parts = []
    for t, res in rows:
        ok = norm(res["answer"]) == norm(t["a"])
        steps = "; ".join(f"{s['tool']}({json.dumps(s['args'])[:200]}) -> {s['out'][:420]}" for s in res["trace"])
        parts.append(f"Q: {t['q']}\nYour answer: {res['answer']} | correct answer: {t['a']} | {'RIGHT' if ok else 'WRONG'} | tool calls used: {res['calls']}\nYour steps: {steps}")
    prompt = (f"Your notes so far:\n{notes or '(none yet)'}\n\nThis hour's questions, your answers and the correct answers:\n\n" + "\n\n".join(parts) +
              "\n\nRewrite your notes for the next hour. The tokens and blocks will be different next hour, so keep only general facts and short "
              "procedures that this hour's results confirm and that would let you answer these kinds of questions correctly in fewer tool calls: "
              "contract addresses, event topics and which topic holds what, function selectors, block-range tips, mistakes to avoid. "
              "Drop anything that turned out wrong. Record an event topic or selector only if it appeared in a real tool result "
              "(for example topics[0] of a log you received) or a call with it returned data; never record a hash you computed "
              "for a guessed signature that matched nothing. At most 250 words. Output only the notes.")
    m = chat([{"role": "user", "content": prompt}], max_tokens=1200)["choices"][0]["message"]
    new = (m.get("content") or "").strip()
    words = new.split()
    if len(words) > 260: new = " ".join(words[:250])
    return new or notes


# ---------- lessons and league (burn-paid, plain text) ----------

def refused(text, lines=False):
    """the published rules: plain printable ASCII, no links, no handles"""
    if not text.strip(): return "empty"
    if any(not (32 <= ord(ch) < 127 or (lines and ch == "\n")) for ch in text): return "ascii"
    if re.search(r"https?:|://|www\.|t\.me/|discord\.gg|\.(com|io|xyz|org|net|app)\b", text, re.I): return "link"
    if "@" in text: return "handle"
    return None


def under_test(st):
    for l in st["lessons"]:
        if l["status"] == "testing": return l
    for l in st["lessons"]:
        if l["status"] == "queued":
            l["status"] = "testing"
            return l
    return None


def taught_block(st):
    ls = [l for l in st["lessons"] if l["id"] in st["taught"]]
    if not ls: return ""
    return "\n\nTaught (lessons from holders, each kept after a public test):\n" + "\n".join(f"- {l['text']}" for l in ls)


def record_lesson(st, lesson, hour, with_ok, without_ok, n):
    lesson["hours"].append(hour); lesson["with_ok"] += with_ok; lesson["without_ok"] += without_ok; lesson["n"] += n
    if len(lesson["hours"]) >= TEST_HOURS:
        if lesson["with_ok"] > lesson["without_ok"]:
            lesson["status"] = "kept"
            taught = (st["taught"] + [lesson["id"]])[-KEEP_MAX:]
            for l in st["lessons"]:
                if l["id"] in st["taught"] and l["id"] not in taught: l["status"] = "retired"
            st["taught"] = taught
        else:
            lesson["status"] = "rejected"


def playing(lg):
    now = [e for e in lg["entries"] if e["status"] == "playing"]
    for e in lg["entries"]:
        if len(now) >= LEAGUE_PLAYING: break
        if e["status"] == "queued":
            e["status"] = "playing"; now.append(e)
    return sorted(now, key=lambda e: e["id"])


def site_ca():
    """the contract address in the live config.js; empty before launch"""
    try:
        import urllib.request
        s = urllib.request.urlopen(urllib.request.Request(C.SITE + "/config.js", headers={"user-agent": "twinclue-runner"}), timeout=30).read().decode()
        m = re.search(r"contractAddress\s*:\s*'(0x[0-9a-fA-F]{40})'", s)
        return m.group(1).lower() if m else ""
    except Exception: return ""


def verify_burn(tx, ca, need):
    """(burner, amount) when tx burned at least `need` whole tokens of ca to 0x...dEaD, else raises ValueError(reason)"""
    rc = C.call("eth_getTransactionReceipt", [tx])
    if not rc: raise ValueError("not_found")
    if rc.get("status") != "0x1": raise ValueError("failed_tx")
    for lg in rc.get("logs") or []:
        if lg["address"].lower() == ca and lg["topics"][0] == C.T_TRANSFER and len(lg["topics"]) == 3 and C.a2(lg) == DEAD:
            amount = int(lg["data"], 16)
            if amount >= need * 10 ** 18: return C.a1(lg), amount
            raise ValueError("too_small")
    raise ValueError("no_burn")


def handle_burn(item):
    b = json.loads(item["body"]); kind = item["kind"]
    ca = site_ca()
    if not ca: return dict(status="refused", why="no_token")
    try: who, amount = verify_burn(b["tx"], ca, b["need"])
    except ValueError as e: return dict(status="refused", why=str(e))
    except Exception as e: return None   # chain hiccup: try again later
    why = refused(b["text"], lines=(kind == "league"))
    with LOCK:
        if kind == "teach":
            st = jload("lessons.json", dict(lessons=[], taught=[]))
            nid = len(st["lessons"]) + 1
            st["lessons"].append(dict(id=nid, teacher=who, burned=str(amount), text=b["text"], tx=b["tx"], t=int(time.time()),
                                      status="filtered" if why else "queued", why=why, hours=[], with_ok=0, without_ok=0, n=0))
            put_file("lessons.json", json.dumps(st, indent=1))
        else:
            lg = jload("league.json", dict(entries=[]))
            nid = len(lg["entries"]) + 1
            lg["entries"].append(dict(id=nid, player=who, burned=str(amount), text=b["text"], tx=b["tx"], t=int(time.time()),
                                      status="filtered" if why else "queued", why=why, hours=[], right=0, pollux=0, castor=0, n=0))
            put_file("league.json", json.dumps(lg, indent=1))
    publish_side()
    return dict(status="refused" if why else "accepted", why=why, id=nid, burner=who, amount=str(amount))


# ---------- the hour ----------

def hour(i, rng, notes, level):
    C.resolve_rpc()
    c, tasks, skipped = C.make_hour(rng, level)
    for s in skipped: log(f"hour {i}: skipped {s}")
    L = jload("launches.json", [])
    known = {x["token"] for x in L}
    for l in c["ls"]:
        if l["token"] not in known: L.append(dict(token=l["token"], curve=l["curve"], creator=l["creator"], block=l["block"]))
    gr = set(c["grads"])
    for x in L: x["graduated"] = x.get("graduated") or x["token"] in gr
    L = sorted(L, key=lambda x: -x["block"])[:3000]
    put_file("launches.json", json.dumps(L))
    st = jload("lessons.json", dict(lessons=[], taught=[]))
    lesson, taught = under_test(st), taught_block(st)
    lg = jload("league.json", dict(entries=[]))
    entries = playing(lg)
    ids = list(st["taught"])
    rows, pairs, with_ok, b_ok, played = [], [], 0, 0, {e["id"]: 0 for e in entries}
    lesson_rows, league_rows = [], []
    for t in tasks:
        for arm, n in (("A", notes + taught), ("B", "")):
            res = C_solve(t, n)
            ok = norm(res["answer"]) == norm(t["a"])
            if arm == "B": b_ok += ok
            rows.append(dict(hour=i, ts=int(time.time()), head=c["head"], model=MODEL, kind=t["kind"], q=t["q"], truth=t["a"], arm=arm,
                             answer=res["answer"], ok=ok, calls=res["calls"], trace=res["trace"], level=t["level"], evidence=t["evidence"],
                             retention=t["retention"], **(dict(taught=ids) if arm == "A" and ids else {})))
            if arm == "A": pairs.append((t, res))
        if lesson:
            res = C_solve(t, notes + taught + f"\n\nA lesson to try this hour:\n- {lesson['text']}")
            ok = norm(res["answer"]) == norm(t["a"]); with_ok += ok
            lesson_rows.append(dict(hour=i, lesson=lesson["id"], kind=t["kind"], answer=res["answer"], ok=ok, calls=res["calls"]))
        for e in entries:
            res = C_solve(t, e["text"])
            ok = norm(res["answer"]) == norm(t["a"]); played[e["id"]] += ok
            league_rows.append(dict(hour=i, entry=e["id"], kind=t["kind"], answer=res["answer"], ok=ok, calls=res["calls"]))
    a_ok = sum(r["ok"] for r in rows if r["arm"] == "A")
    if lesson and pairs:
        record_lesson(st, lesson, i, with_ok, a_ok, len(pairs))
        log(f"lesson #{lesson['id']}: with it {with_ok}/{len(pairs)}, Pollux {a_ok}/{len(pairs)} -> {lesson['status']}")
    if entries and pairs:
        for e in entries:
            e["hours"].append(i); e["right"] += played[e["id"]]; e["pollux"] += a_ok; e["castor"] += b_ok; e["n"] += len(pairs)
            if len(e["hours"]) >= LEAGUE_HOURS: e["status"] = "done"
    with LOCK:   # a burn may have been added meanwhile: merge by id
        cur = jload("lessons.json", dict(lessons=[], taught=[]))
        mine = {l["id"]: l for l in st["lessons"]}
        cur["lessons"] = [mine.get(l["id"], l) for l in cur["lessons"]]; cur["taught"] = st["taught"]
        put_file("lessons.json", json.dumps(cur, indent=1))
        cur = jload("league.json", dict(entries=[]))
        mine = {e["id"]: e for e in lg["entries"]}
        cur["entries"] = [mine.get(e["id"], e) for e in cur["entries"]]
        put_file("league.json", json.dumps(cur, indent=1))
    with open(P("results.jsonl"), "a") as f:
        for r in rows: f.write(json.dumps(r) + "\n")
    if lesson_rows:
        with open(P("lessons_results.jsonl"), "a") as f:
            for r in lesson_rows: f.write(json.dumps(r) + "\n")
    if league_rows:
        with open(P("league_results.jsonl"), "a") as f:
            for r in league_rows: f.write(json.dumps(r) + "\n")
    new = reflect(notes, pairs) if pairs else notes
    put_file(f"notes_h{i:03d}.md", new)
    put_file("notes_latest.md", new)
    put_file(f"read_h{i:03d}.md", notes + taught)   # exactly what Pollux read this hour
    meta = jload("hours_meta.json", {})
    meta[str(i)] = dict(head=c["head"], level=level, skipped=skipped, lesson=lesson["id"] if lesson else None,
                        league=[e["id"] for e in entries], ts=int(time.time()), model=MODEL)
    put_file("hours_meta.json", json.dumps(meta))
    seal(i, rows, new)
    return new


def C_solve(t, notes):
    return solve(t, notes)


def seal_text(rows, notebook):
    return "\n".join(json.dumps(r, sort_keys=True, separators=(",", ":")) for r in rows) + "\n#notebook\n" + notebook


def seal(i, rows, notebook):
    text = seal_text(rows, notebook)
    put_file(f"seal_{i:03d}.txt", text)
    seals = jload("seals.json", [])
    seals = [s for s in seals if s["hour"] != i]
    prev = seals[-1]["chain"] if seals else "0" * 64
    h = hashlib.sha256(text.encode()).hexdigest()
    seals.append(dict(hour=i, sha256=h, prev=prev, chain=hashlib.sha256((prev + h).encode()).hexdigest(), ts=int(time.time())))
    put_file("seals.json", json.dumps(seals, indent=1))
    github_seal(seals)


def github_seal(seals):
    """commit seals.json to the public repo (TWIN_GITHUB = local clone path); never fails the hour"""
    repo = os.environ.get("TWIN_GITHUB", "")
    if not repo or not os.path.isdir(os.path.join(repo, ".git")): return
    try:
        os.makedirs(os.path.join(repo, "seals"), exist_ok=True)
        open(os.path.join(repo, "seals", "seals.json"), "w").write(json.dumps(seals, indent=1) + "\n")
        s = seals[-1]
        env = dict(os.environ, GIT_SSH_COMMAND=os.environ.get("TWIN_GIT_SSH", "ssh"))
        subprocess.run(["git", "-C", repo, "add", "seals/seals.json"], check=True, capture_output=True)
        subprocess.run(["git", "-C", repo, "commit", "-m", f"Seal hour {s['hour']}: {s['sha256']}"], capture_output=True)
        subprocess.run(["git", "-C", repo, "push", "-q"], capture_output=True, env=env, timeout=120)
    except Exception as e:
        log(f"github seal skipped: {str(e)[:160]}")


# ---------- the public record ----------

def load_rows():
    path = P("results.jsonl")
    return [json.loads(l) for l in open(path)] if os.path.exists(path) else []


def sign_test(rows):
    pairs = {}
    for r in rows: pairs.setdefault((r["hour"], r["q"]), {})[r["arm"]] = r["ok"]
    a_only = sum(1 for p in pairs.values() if p.get("A") and not p.get("B"))
    b_only = sum(1 for p in pairs.values() if p.get("B") and not p.get("A"))
    n, k = a_only + b_only, max(a_only, b_only)
    pval = min(1.0, 2 * sum(math.comb(n, j) for j in range(k, n + 1)) / 2 ** n) if n else 1.0
    return a_only, b_only, pval


def publish():
    rows = load_rows()
    meta, seals = jload("hours_meta.json", {}), jload("seals.json", [])
    sealmap = {s["hour"]: s for s in seals}
    level = jload("level.json", dict(level=1, since_hour=0, history=[dict(level=1, from_hour=0)]))
    items, hours = [], []
    for h in sorted({r["hour"] for r in rows}):
        hr = [r for r in rows if r["hour"] == h]
        A = [r for r in hr if r["arm"] == "A"]; B = [r for r in hr if r["arm"] == "B"]
        m = meta.get(str(h), {})
        qs = []
        for a in A:
            b = next((x for x in B if x["q"] == a["q"]), None)
            qs.append(dict(kind=a["kind"], level=a["level"], retention=a["retention"], q=a["q"], key=a["truth"], evidence=a["evidence"],
                           A=dict(answer=a["answer"], ok=a["ok"], calls=a["calls"], trace=a["trace"]),
                           B=dict(answer=b["answer"], ok=b["ok"], calls=b["calls"], trace=b["trace"]) if b else None))
        sa, sb = sum(r["ok"] for r in A), sum(r["ok"] for r in B)
        hours.append(dict(hour=h, ts=max(r["ts"] for r in hr), level=max(r["level"] for r in hr), A=sa, B=sb, n=len(A),
                          kinds=[dict(kind=q["kind"], A=q["A"]["ok"], B=bool(q["B"] and q["B"]["ok"]), retention=q["retention"]) for q in qs]))
        read = open(P(f"read_h{h:03d}.md")).read() if os.path.exists(P(f"read_h{h:03d}.md")) else ""
        after = open(P(f"notes_h{h:03d}.md")).read() if os.path.exists(P(f"notes_h{h:03d}.md")) else ""
        detail = dict(hour=h, ts=hours[-1]["ts"], head=m.get("head"), level=hours[-1]["level"], model=m.get("model", MODEL), model_name=MODEL_NAME,
                      skipped=m.get("skipped", []), score=dict(A=sa, B=sb, n=len(A)), questions=qs, notebook_read=read, notebook_after=after,
                      seal=sealmap.get(h), lesson=m.get("lesson"), league=m.get("league", []))
        items.append(dict(k=f"hours/{h}.json", v=json.dumps(detail)))
        if os.path.exists(P(f"seal_{h:03d}.txt")): items.append(dict(k=f"seal/{h}.txt", v=open(P(f"seal_{h:03d}.txt")).read()))
    tot = dict(A=sum(x["A"] for x in hours), B=sum(x["B"] for x in hours), n=sum(x["n"] for x in hours), hours=len(hours),
               ahead=sum(1 for x in hours if x["A"] > x["B"]), behind=sum(1 for x in hours if x["A"] < x["B"]), tied=sum(1 for x in hours if x["A"] == x["B"]))
    a_only, b_only, pval = sign_test(rows)
    kinds = {}
    for r in rows:
        k = kinds.setdefault(r["kind"], dict(kind=r["kind"], level=r["level"], A=0, B=0, n=0))
        if r["arm"] == "A": k["A"] += r["ok"]; k["n"] += 1
        else: k["B"] += r["ok"]
    expected = sorted(int(h) for h in meta) if meta else []
    missed = jload("missed.json", [])
    duel = dict(updated=int(time.time()), model=MODEL, model_name=MODEL_NAME, level=level, totals=tot, sign=dict(a_only=a_only, b_only=b_only, p=pval),
                kinds=sorted(kinds.values(), key=lambda k: (k["level"], k["kind"])), hours=hours[::-1], missed=missed,
                next_hour=(max(x["hour"] for x in hours) + 1) if hours else 0, seals=len(seals))
    items.append(dict(k="launches.json", v=json.dumps(dict(head=max([x["block"] for x in jload("launches.json", [])] or [0]), launches=jload("launches.json", [])[:400]))))
    items += [dict(k="duel.json", v=json.dumps(duel)), dict(k="seals.json", v=json.dumps(seals)),
              dict(k="results.jsonl", v="\n".join(json.dumps({k: r[k] for k in ("hour", "ts", "kind", "level", "retention", "arm", "answer", "truth", "ok", "calls")}) for r in rows) + "\n")]
    notes = open(P("notes_latest.md")).read() if os.path.exists(P("notes_latest.md")) else ""
    hist = []
    for h in [x["hour"] for x in hours]:
        if os.path.exists(P(f"notes_h{h:03d}.md")):
            t = open(P(f"notes_h{h:03d}.md")).read(); hist.append(dict(hour=h, words=len(t.split()), chars=len(t)))
    prev = open(P(f"notes_h{hours[-2]['hour']:03d}.md")).read() if len(hours) > 1 and os.path.exists(P(f"notes_h{hours[-2]['hour']:03d}.md")) else ""
    items.append(dict(k="notebook.json", v=json.dumps(dict(hour=hours[-1]["hour"] if hours else None, text=notes, previous=prev, words=len(notes.split()), chars=len(notes), history=hist))))
    items.append(dict(k="updated.json", v=json.dumps(dict(ts=int(time.time()), hour=hours[-1]["hour"] if hours else None, level=level["level"]))))
    for i in range(0, len(items), 25):
        r = post("/engine/put", dict(items=items[i:i + 25]), timeout=120)
        if not r.get("ok"): log(f"publish failed: {json.dumps(r)[:200]}")
    publish_side()


def publish_side():
    st = jload("lessons.json", dict(lessons=[], taught=[]))
    lg = jload("league.json", dict(entries=[]))
    burned = sum(int(l.get("burned") or 0) for l in st["lessons"]) + sum(int(e.get("burned") or 0) for e in lg["entries"])
    les = dict(lessons=st["lessons"][::-1], taught=st["taught"], burned=str(burned), test_hours=TEST_HOURS, keep_max=KEEP_MAX, burn=TEACH_BURN)
    lea = dict(entries=lg["entries"][::-1], hours=LEAGUE_HOURS, playing=LEAGUE_PLAYING, burn=LEAGUE_BURN)
    post("/engine/put", dict(items=[dict(k="lessons.json", v=json.dumps(les)), dict(k="league.json", v=json.dumps(lea))]), timeout=120)


# ---------- visitor cases ----------

CASE_KINDS = {"creator": 1, "curve": 1, "launch_block": 1, "tax": 1, "graduated": 1, "first_buyer": 2, "buys_100": 2, "sells_1000": 2,
              "creator_sold": 2, "snipers": 3, "top_holder": 3, "repeat_buyers": 3}


def case_task(token, kind):
    head = int(C.call("eth_blockNumber", []), 16)
    L = C.logs([C.T_LAUNCH, C.pad(token)], max(1, head - 8_900_000), head)
    if not L: raise C.Skip("this token was not launched by the factory in the last ten days")
    e = L[0]
    l = dict(token=C.a1(e), curve=C.a2(e), creator="0x" + e["topics"][3][-40:], block=C.bn(e), log=e)
    G = C.logs([C.T_GRAD, C.pad(token)], l["block"], head)
    c = dict(head=head, rng=random.Random(), ls=[l], grads={C.a1(g): g for g in G}, span=head - l["block"] + 1)
    F = C.FACTORY
    if kind == "creator": t = dict(q=f"Who created the token {token} from the launchpad factory {F}? Answer with the creator's address.", a=l["creator"], evidence=[C.ref(e, "launch event (topic 3)")])
    elif kind == "curve": t = dict(q=f"What is the address of the bonding-curve contract of the token {token} from the launchpad factory {F}?", a=l["curve"], evidence=[C.ref(e, "launch event (topic 2)")])
    elif kind == "launch_block": t = dict(q=f"In which block number did the launchpad factory {F} create the token {token}?", a=str(l["block"]), evidence=[C.ref(e, "launch event")])
    elif kind == "tax": t = dict(q=f"What creator tax, in basis points, does the token {token} from the launchpad factory {F} charge on its bonding curve?", a=str(int(C.call("eth_call", [{"to": l["curve"], "data": C.SEL_TAX}, hex(head)]), 16)), evidence=[C.ref(e, "launch event (curve)"), dict(what="creatorTaxBps() on the curve", eth_call=dict(to=l["curve"], data=C.SEL_TAX), block=head)])
    elif kind == "graduated":
        g = c["grads"].get(token)
        t = dict(q=f"As of block {head}, had the token {token} from the launchpad factory {F} graduated from its bonding curve? Answer yes or no.", a="yes" if g else "no",
                 evidence=[C.ref(g, "graduation event") if g else C.qry("graduation events of this token", F, [C.T_GRAD, C.pad(token)], l["block"], head, 0)])
    else:
        t = C.BUILD[kind](c)
    lvl = CASE_KINDS[kind]
    return dict(t, kind=kind, level=lvl, retention=False, calls=C.LEVELS[lvl]["calls"])


def handle_case(item):
    b = json.loads(item["body"]); token, kind = b["token"].lower(), b["kind"]
    if kind not in CASE_KINDS: return dict(status="refused", why="unknown kind")
    C.resolve_rpc()
    try: t = case_task(token, kind)
    except C.Skip as e: return dict(status="refused", why=str(e))
    salt = secrets.token_hex(16)
    commit = hashlib.sha256(f"{norm(t['a'])}|{salt}".encode()).hexdigest()
    post("/engine/done", dict(id=item["id"], status="running", result=dict(commit=commit, q=t["q"], level=t["level"], started=int(time.time()))))
    notes = (open(P("notes_latest.md")).read() if os.path.exists(P("notes_latest.md")) else "") + taught_block(jload("lessons.json", dict(lessons=[], taught=[])))
    with LOCK:
        A = solve(t, notes); B = solve(t, "")
    res = dict(commit=commit, salt=salt, key=t["a"], evidence=t["evidence"], q=t["q"], level=t["level"], kind=kind, token=token,
               A=dict(A, ok=norm(A["answer"]) == norm(t["a"])), B=dict(B, ok=norm(B["answer"]) == norm(t["a"])), done=int(time.time()))
    cases = jload("cases.json", [])
    cases.append(dict(id=item["id"], kind=kind, token=token, A=res["A"]["ok"], B=res["B"]["ok"], t=res["done"]))
    put_file("cases.json", json.dumps(cases[-500:]))
    post("/engine/put", dict(items=[dict(k="cases.json", v=json.dumps(cases[-200:][::-1]))]))
    return dict(status="done", **res)


def queue_once():
    r = post("/engine/queue", {}, timeout=60)
    for item in r.get("items") or []:
        try:
            if item["kind"] == "case" and item["status"] == "new":
                if not LOCK.acquire(blocking=False): continue   # the hour is running; the case waits
                try: res = handle_case(item)
                finally: LOCK.release()
            elif item["kind"] in ("teach", "league") and item["status"] == "new":
                res = handle_burn(item)
                if res is None: continue
            else: continue
            post("/engine/done", dict(id=item["id"], status=res.pop("status"), result=res))
            log(f"queue {item['kind']} {item['id']}: done")
        except Exception as e:
            log(f"queue {item['id']} failed: {str(e)[:200]}")
            post("/engine/done", dict(id=item["id"], status="failed", result=dict(why="the runner could not finish this request")))


def queue_loop():
    while True:
        try: queue_once()
        except Exception as e: log(f"queue loop: {str(e)[:200]}")
        time.sleep(12)


# ---------- the loop ----------

def unlock(st, i, rows):
    lvl = st["level"]
    mine = [r for r in rows if r["arm"] == "A" and r["level"] == lvl and not r["retention"]]
    hrs = sorted({r["hour"] for r in mine})[-C.UNLOCK_HOURS:]
    last = [r for r in mine if r["hour"] in hrs]
    if lvl < max(C.LEVELS) and len(hrs) == C.UNLOCK_HOURS and sum(r["ok"] for r in last) >= C.UNLOCK_ACC * len(last):
        return dict(level=lvl + 1, since_hour=i + 1, history=st["history"] + [dict(level=lvl + 1, from_hour=i + 1)])
    return st


def one_hour():
    rows = load_rows()
    i = max([r["hour"] for r in rows] + [h["hour"] for h in jload("missed.json", [])] + [-1]) + 1
    st = jload("level.json", dict(level=1, since_hour=0, history=[dict(level=1, from_hour=0)]))
    notes = open(P("notes_latest.md")).read() if os.path.exists(P("notes_latest.md")) else ""
    t0 = time.time()
    try:
        with LOCK:
            try: hour(i, random.Random(int(time.time())), notes, st["level"])
            except Budget: raise
            except Exception as e:   # one more try with fresh questions when the network dropped early in the hour
                if time.time() - t0 > 25 * 60: raise
                log(f"hour {i}: first try failed ({str(e)[:120]}), trying again")
                time.sleep(60)
                hour(i, random.Random(int(time.time())), notes, st["level"])
        rows = load_rows()
        hr = [r for r in rows if r["hour"] == i]
        new = unlock(st, i, rows)
        put_file("level.json", json.dumps(new))
        a = sum(r["ok"] for r in hr if r["arm"] == "A"); b = sum(r["ok"] for r in hr if r["arm"] == "B"); n = len(hr) // 2
        sp = jload("spend.json", {}).get("day", {}).get(time.strftime("%Y-%m-%d", time.gmtime()), 0)
        log(f"hour {i} L{st['level']}: Pollux {a}/{n}  Castor {b}/{n}  {time.time() - t0:.0f}s  neurons today {sp:.0f}"
            + (f"; L{new['level']} from hour {i + 1}" if new["level"] != st["level"] else ""))
    except Exception as e:
        log(f"hour {i} failed: {str(e)[:300]}")
        if not any(r["hour"] == i for r in load_rows()):
            missed = jload("missed.json", []); missed.append(dict(hour=i, ts=int(time.time()), why=str(e)[:160])); put_file("missed.json", json.dumps(missed))
    publish()


def run():
    threading.Thread(target=queue_loop, daemon=True).start()
    import files as FL
    threading.Thread(target=FL.loop, daemon=True).start()
    rows, missed = load_rows(), jload("missed.json", [])
    last = max([r["ts"] for r in rows] + [m["ts"] for m in missed] + [0])
    if time.time() - last > 50 * 60: one_hour()     # a fresh start or a long gap: play now, then on the hour
    while True:
        now = time.time()
        nxt = (now // 3600 + 1) * 3600 + 120       # every hour at :02 UTC
        time.sleep(max(5, nxt - now))
        one_hour()


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "run": run()
    elif cmd == "once": one_hour()
    elif cmd == "publish": publish()
    elif cmd == "queue": queue_once()
    else: print(__doc__)
