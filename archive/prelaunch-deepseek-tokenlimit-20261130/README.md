# Pre-launch test hours (prelaunch-deepseek-tokenlimit-20261130)

Hours 0–0 of the first run, played on IBM Granite 4.0 H Micro (Cloudflare Workers AI) before launch. The record restarted at hour 0 on 30 Nov 2026 when the model changed to DeepSeek V4.1 Flash (OpenRouter).

`seals.json` is the old chain; every `seal_NNN.txt` is the exact sealed text, so each hash can still be checked with `shasum -a 256 seal_NNN.txt`.
