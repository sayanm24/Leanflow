# LEANFLOW benchmarks

Measured from real Claude Code session logs on the author's machine. Every token count is read from the logs, not estimated. Run `/leanflow:stats` or `node scripts/bench.js --by version` to get the same numbers from your own logs.

![Headline results](assets/headline.png)

## LEANFLOW 4.4.1 (28 Nov – 14 Dec 2026)
Periods: **Off** (before 28 Nov) · **0.x** (early builds) · **4.3.x** (30 Nov – 6 Dec) · **4.4.0** (7 – 11 Dec) · **4.4.1** (12 – 14 Dec).

| | Off | 0.x | 4.3.x | 4.4.0 | **4.4.1** |
|---|---|---|---|---|---|
| Chats / your messages | 8 / 28 | 6 / 21 | 27 / 322 | 16 / 109 | 7 / 67 |

### Tokens
| Measure | Off | 0.x | 4.3.x | 4.4.0 | **4.4.1** | Off → 4.4.1 | 4.4.0 → 4.4.1 |
|---|---|---|---|---|---|---|---|
| Tokens per message | 8.42M | 4.54M | 823k | 995k | **775k** | **−91%** | **−22%** |
| Output per message | 62k | 20k | 5k | 6k | **4k** | **−94%** | **−33%** |
| Input from cache | 98% | 98% | 97% | 97% | **98%** | steady | +1 pt |

![Tokens per message](assets/tokens-per-message.png)

### Context
| Measure | Off | 0.x | 4.3.x | 4.4.0 | **4.4.1** | Off → 4.4.1 |
|---|---|---|---|---|---|---|
| Average chat size per call | 329k | 327k | 138k | 121k | **114k** | **−65%** |
| Largest chat | 965k | 492k | 530k | 224k | **205k** | **−79%** |
| Calls while chat over 150k | 72% | 77% | 36% | 26% | **19%** | **−53 pts** |

![Chat size](assets/chat-size.png)
![Calls over 150k](assets/big-chat-calls.png)

### Speed
Reply time runs from sending a message to the model's last step on it, tools included.

| Measure | Off | 0.x | 4.3.x | 4.4.0 | **4.4.1** | Off → 4.4.1 |
|---|---|---|---|---|---|---|
| Model calls per message | 25.4 | 13.8 | 5.9 | 8.2 | **6.8** | **−73%** |
| Median reply time | 68s | 53s | 20s | 102s | **66s** | −3% |
| Slowest 10% of replies | 1,373s | 321s | 190s | 381s | **266s** | **−81%** |

![Speed](assets/speed.png)

### Per model
| Model | Measure | Off | 4.3.x | 4.4.0 | **4.4.1** | Off → 4.4.1 |
|---|---|---|---|---|---|---|
| Opus 5.5 (main chat) | Tokens per call | 338k | 139k | 105k | **103k** | **−70%** |
| | Output per call | 2,307 | 903 | 790 | **756** | **−67%** |
| | Cache hit | 97.2% | 96.9% | 96.3% | **96.4%** | steady |
| Sonnet 5.5 (team) | Tokens per call | — | 117k | 37k | **23k** | |
| Haiku 5.5 (team) | Tokens per call | 14k | 34k | 16k | **12k** | |

![Per call](assets/per-call.png)

### Reliability
| Signal | Off | 0.x | 4.3.x | 4.4.0 | **4.4.1** |
|---|---|---|---|---|---|
| Tool error rate | 2.5% | 1.3% | 2.3% | 2.5% | **1.5%** |
| Interruptions per 100 messages | 5.6 | 0 | 1.2 | 0.9 | **1.6** |

![Reliability](assets/reliability.png)

**4.4.1 vs 4.4.0:** −22% tokens, −17% calls, −35% median time, and fewer errors. The step counter and default output offload in 4.4.1 closed the two leaks seen in 4.4.0.

## Earlier measurements
| Date | Version | Headline |
|---|---|---|
| 7 Dec 2026 | 4.3.2 | Largest chat 530k → 290k (−45%); big command outputs 6.6% → 1.7% |
| 4 Dec 2026 | 4.3.1 | Fresh chats: **−72% tokens per message** (2.78M → 0.79M), −43% model calls, −51% context per call |
| 1 Dec 2026 | 0.x | **−95% tokens per session** (51.0M → 2.6M), whole-file rewrites 51% → 7%, auto-compactions 6 → 0 |
| 30 Nov 2026 | 0.x | Fresh-chat builds 3–4× cheaper per request (16–18k vs 42–69k) |
| 29 Nov 2026 | Claude app | Tool calls per message −90%, peak context −89%, handoffs 10% → 38% |

Details for each are in [MEASUREMENTS.md](MEASUREMENTS.md).

## Method
- Source: Claude Code's `~/.claude/projects/*.jsonl` logs; LEANFLOW 4.4.1+ also tags each session with its version in `~/.leanflow/sessions.log`.
- Periods are split by install time; each period covers the real work done in it.
- Quality is checked separately with `scripts/ab.js` (fixed tasks, hidden checks, blind review, quality gate).
