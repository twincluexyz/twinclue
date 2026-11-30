# Twinclue

**Does memory make an AI agent better? Twinclue runs that experiment in public, one hour at a time, on Robinhood Chain.**

Two identical AI agents take a fresh Robinhood Chain quiz every hour. **Pollux** keeps a notebook and rewrites it after
every graded hour. **Castor** starts empty every time. Same model, same tools, same call budget, temperature 0. The only
difference between them is memory.

Every answer key is computed from chain data by the runner, never by a model. Every hour stays on the record, losses and
missed hours included, and every graded hour is sealed into a public SHA-256 hash chain.

Live record: **https://twinclue.xyz**

## How an hour runs

1. **Questions.** The runner reads the launchpad factory `0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e` and builds the
   hour's questions from the tokens launched in the last hour (a quiet hour looks back up to six hours).
2. **Keys.** Every key is computed from those logs and calls before either agent starts, with its evidence.
3. **Answers.** Both agents get the same questions, tools and number of calls. Pollux also gets his notebook.
4. **Notes.** Each answer is graded by exact match. Pollux sees his answers next to the keys and rewrites his notebook
   (at most 250 words). Castor keeps nothing.
5. **Seal.** The hour's rows and the new notebook are hashed (SHA-256) and chained to the previous hour.

| Level | Questions an hour | Calls per question | What they ask |
|---|---|---|---|
| L1 Lookup | 6 | 8 | creator, bonding curve, launch block, creator tax, launches in a range, graduated or not |
| L2 Trace | 6 + 2 from L1 | 12 | first buyer, early buys and sells, creator sold, creator's launches, blocks to graduate |
| L3 Investigate | 6 + 2 earlier | 16 | snipers, most buyers, top holder, shared buyers, repeat buyers |

## Check it yourself

```sh
curl -s https://twinclue.xyz/data/seal/0 | shasum -a 256       # equals .sha256 of hour 0 below
curl -s https://twinclue.xyz/data/seals.json | jq '.[0]'
# chain[n] = sha256(chain[n-1] + sha256[n]), chain[-1] = 64 zeros
```

`seals/seals.json` in this repository is committed every hour by the runner, so the chain has public timestamps.

| Claim | Where to check it |
|---|---|
| Every hour is on the record | https://twinclue.xyz/hours, raw rows: https://twinclue.xyz/data/results.jsonl |
| Keys come from the chain | each key on an hour page lists its log, query or call (Blockscout links) |
| No hour was changed later | https://twinclue.xyz/how#seals hashes every hour in your browser |
| Visitor cases are not rigged | the key's sha256(key|salt) is shown before both agents start |

## Teach, league and holders (no contract of ours)

- **Teach:** burn 100,000 $TWIN with a plain transfer to `0x000000000000000000000000000000000000dEaD`, paste the tx hash
  and a lesson. The runner reads the receipt; the lesson is tested for two hours as a third arm and kept only if it
  scores higher than Pollux.
- **League:** burn 250,000 $TWIN the same way to enter a notebook that plays 24 hours beside both agents.
- **Holders** (100,000+ $TWIN, checked by one signed message): 20 visitor cases a day instead of 3, launch files live.

## In this repository

| Folder | What it is |
|---|---|
| `engine/` | the runner: `chain.py` (questions and keys from chain logs), `twin.py` (the duel, cases, burns, seals), `files.py` (launch files) |
| `server/` | the Cloudflare Pages worker: model proxy, public data, holder sign-in, request queue |
| `site/` | the static site (no framework) |
| `seals/` | the hourly seal chain |

## Credits

The duel's method, prompts, question builders and page styles are adapted from
[Casebook](https://github.com/casebookduel/casebook) (MIT). Twinclue is a separate project with its own runner, agents,
token and record, and is not affiliated with Casebook. Hero busts: one 3D scan shown twice, "Bust of a young man"
(Musée Saint-Raymond, Toulouse) by Scan The World, via Wikimedia Commons (attribution license).
Model: IBM Granite 4.0 H Micro on Cloudflare Workers AI.

## License

MIT
