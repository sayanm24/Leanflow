# LEANFLOW measured results (Sayan's own logs)

Early, single-user, not a controlled test: the work differed between Before and After.

## Day 3 — 4 Dec 2026 (Claude Code, v4.3.1, 9 chats, 920 model calls)
| Metric | Before (2 chats) | Resumed old chat | Fresh LEANFLOW (6 chats) | Before → Fresh |
|---|---|---|---|---|
| Model calls per message | 10.3 | 11.9 | 5.9 | −43% |
| Avg context per call | 270k | 285k | 133k | −51% |
| Peak context | 483k | 492k | 274k | −43% |
| Tokens per message | 2.78M | 3.39M | 0.79M | **−72%** |
| Output tokens per message | 24.2k | 12.5k | 5.4k | −78% |
| Compactions | 0 | 1 | 5 | |

## Day 2 — 1 Dec 2026 (all Claude Code logs)
Before 9–28 Nov (10 sessions, 1,294 replies) · After 28 Nov–1 Dec (8 sessions, 232 replies) · Today 1 Dec (60 replies)
| Metric | Before | After | Today |
|---|---|---|---|
| Tokens per reply | 394k | 261k (−34%) | 130k (−67%) |
| Tokens per session | 51.0M | 7.6M (−85%) | 2.6M (−95%) |
| Largest reply | 965k | 492k | 229k |
| Auto-compactions | 6 | 2 | 0 |
| Replies per session | 129 | 29 | 20 |
| Whole-file rewrites | 51% | 14% | 7% |
| File reads per session | 24 | 4 | 5 |
| Shell output per command | 1.1k chars | 1.4k | 1.8k |

## Day 1 — 30 Nov 2026 (EUTOPIA weather chats, weighted cost)
Total +57% (4.87M → 7.64M) because the 2D/3D task ran in a ~450k chat after `/clear` was suggested and ignored. Same question: 0.74M in a long chat vs 0.12M fresh. Fresh-chat builds were 3–4× cheaper per request (16–18k vs 42–69k).

## Claude app (export, 29 Nov cutoff, estimates = chars ÷ 4)
20 chats Before vs 8 After (After mostly planning/Q&A): tool calls per message 16.4 → 1.6 (−90%), output per chat 48k → 3k (−94%), peak context 79k → 8k (−89%), handoff rate 10% → 38%. Not improved: tool error rate 5.0% → 6.3%, tool output per call 220 → 404 tokens.

## What the data says
1. Cost ≈ model calls per message × context per call. Chat size is the main lever (~98% of tokens are the chat being re-read).
2. Users ignore handoff/`/clear` nudges → LEANFLOW must keep chats small **automatically**.
3. Resuming an old big chat is the worst case.
4. Brief was 83 lines / 8.2k chars; only 6k loaded (fixed by v4.3.2 warning).
5. Shell reads (451) dwarf Read calls (53); guard now covers Bash (v4.3.2).
6. Subagents almost unused (1 per period); single outputs growing.

Safe public claim: "In my own logs, LEANFLOW cut tokens per message by about 72% in fresh chats (early, single-user data; the work also differed)."

## v4.3.2 check — 7 Dec 2026 (Claude Code, all logs on the machine, split by install time)
| Metric | Before | v0.x | v4.3.1 | v4.3.2 |
|---|---|---|---|---|
| Chats / messages / model calls | 10 / 40 / 1,412 | 9 / 23 / 273 | 17 / 218 / 1,250 | 11 / 80 / 602 |
| Model calls per message | 35.3 | 11.9 | 5.7 | 7.5 |
| Avg chat size per call | 380k | 282k | 137k | 139k |
| Largest chat | 965k | 492k | 530k | 290k |
| Tokens per message | 13.5M | 3.36M | 0.79M | 1.05M |
| Output per message | 70k | 17k | 5k | 7k |
| Tokens per chat | 54.0M | 8.6M | 10.2M | 7.6M |
| Command outputs over 5k chars | 2.8% | 3.9% | 6.6% | 1.7% |
| Subagents used | 1 | 1 | 3 | 1 |

Single project (EUTOPIA, 16 chats, 16 Nov–7 Dec): avg chat size per answer 279k → 128k; answers sent over 150k 87% → 29%; tokens read per message 5.3M → 676k; largest chat 483k → 240k; big outputs 0.42 → 0.16 per message (4.3.1 → 4.3.2). 97% of input came from cache in every period.

Findings: savings come from small chats. 4.3.2 cut the largest chat (−45%) and big outputs, but tokens per message rose 33% vs 4.3.1 on all logs (heavier build work). Subagent nudge fired ~95 times for 4 subagents: Claude Code's own rules win, so it adds text without effect. Re-read guard fired ~once per version. Resume warning fired ~9 times: big chats still get resumed. Brief went stale (6 commits behind).
