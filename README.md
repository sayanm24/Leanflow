<div align="center">

# LEANFLOW ⚡

**Same quality, less time, fewer tokens, for Claude, Claude Code and Codex.**

[![test](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml/badge.svg)](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml)
![version](https://img.shields.io/badge/version-4.5.0-blue)
![license](https://img.shields.io/badge/license-MIT-green)
![Claude app](https://img.shields.io/badge/Claude-app%20plugin-orange)
![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin-purple)
![Codex](https://img.shields.io/badge/Codex%20CLI-skills%20%2B%20AGENTS.md-black)
![platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-tested-lightgrey)

[Results](#results) · [Quickstart](#quickstart) · [Features](#features) · [How it works](#how-it-works) · [Benchmarks](#benchmarks) · [Team](#leanflow-team-claude-code) · [Commands](#commands) · [Codex](#codex-cli) · [Roadmap](#roadmap)

</div>

---

## Results

![LEANFLOW headline results](docs/assets/headline.png)

Measured on **LEANFLOW 4.4.1**, 28 Nov – 14 Dec 2026, from real Claude Code session logs (every token counted from the logs, not estimated).

- **11× cheaper messages:** 8.42M → 775k tokens per message.
- **Small, fast chats:** the average chat is 65% smaller, and the largest chat shrank from 965k to 205k.
- **No long waits:** the slowest 10% of replies went from 23 minutes to 4.5 minutes.
- **More reliable:** the tool error rate fell from 2.5% to 1.5%.

Full charts and tables are in [Benchmarks](#benchmarks) and [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

## Quickstart
**Claude Code**
```
/plugin marketplace add sayanm24/Leanflow
/plugin install leanflow@leanflow
```
Restart Claude Code. That's it: LEANFLOW runs automatically.

**Claude app:** download `leanflow.plugin` from [Releases](https://github.com/sayanm24/Leanflow/releases), open it in a chat, and press **Install**.

**Codex CLI**
```
git clone https://github.com/sayanm24/Leanflow
node Leanflow/codex/install.js --global
```
LEANFLOW now loads in every Codex chat. For one project only, use `node Leanflow/codex/install.js path/to/your-project`.

**Any other AI tool:** copy [`templates/AGENTS.md`](templates/AGENTS.md) into your project root.

## Why LEANFLOW?
In a long AI chat, most of the cost isn't your questions. It's the whole conversation being re-processed on every message, unchanged files being re-read, and whole files being rewritten for one-line changes. LEANFLOW removes exactly that waste and keeps every chat small, so each message stays cheap and fast.

> **No waste, not less thinking.** Small tasks stay fast. Heavy tasks still get full depth.

## Features
| | Feature | What it does |
|---|---|---|
| 📏 | **Automatic size control** | Watches the real chat size: saves a brief checkpoint at ~120k, keeps replies short at ~150k, pauses at ~200k until you `/compact` (your message is saved, nothing is lost) |
| 🧹 | **No-waste rules** | No re-reading unchanged files, small edits instead of rewrites, batched steps, trimmed logs |
| 🔁 | **Re-read guard** | Catches a repeat read of an unchanged file (Read tool or `cat`/`head`/`sed -n`), and still allows a second try so work never gets stuck |
| 📦 | **Output offload** | Big command output is saved to `.leanflow/out/`. Claude sees every error and warning line plus the file path, not thousands of lines |
| 🔢 | **Step counter** | Spots repeated calls with nothing changed and reminds Claude to batch, for the main chat and each subagent |
| 📋 | **PROJECT_BRIEF.md** | A ≤60-line project memory that loads in every new chat, so work resumes without re-scanning |
| 🩺 | **Brief health checks** | Flags a brief that's too long or behind recent commits |
| 🔁 | **Auto handoff** | Work chats at ~30 messages (after a task, never mid-task), Q&A chats at ~15 |
| 🎚️ | **Adaptive depth** | Small tasks done lean right away; heavy tasks use **plan deep, build lean** |
| ✂️ | **Short replies** | No recaps, no repetition unless you say `explain more` |
| 🔎 | **Plan-then-search** | Decides which facts are needed first, then runs only those searches |
| 👥 | **LEANFLOW Team** | 11 specialist agents on Claude 5.5 for heavy tasks, each on the cheapest capable model |
| 📊 | **Built-in stats** | `/leanflow:stats`, `/leanflow:doctor`, `/leanflow:statusline`: measured numbers that cost no model tokens |
| 🧪 | **A/B quality test** | `scripts/ab.js` checks that token savings never cost quality |
| 🌍 | **Portable** | Claude app, Claude Code, Codex CLI, and an `AGENTS.md` template for any other AI |

## How it works
The main workflow:
```mermaid
flowchart LR
    A[New task] --> B{Small or heavy?}
    B -- small --> C[Do it lean]
    B -- heavy --> D[Deep: understand + split]
    D --> E[Checklist in PROJECT_BRIEF.md]
    E --> F[Build each piece lean]
    F --> G[Final deep check]
    C --> H{Chat past limit?}
    G --> H
    H -- yes --> I[Update brief + paste-ready handoff]
    H -- no --> A
    I --> J[Fresh chat starts from the brief]
```

What happens on every message in Claude Code:
```mermaid
flowchart TD
    S[Chat starts] --> L[PROJECT_BRIEF.md loads automatically]
    L --> M[You send a message]
    M --> Z{Chat size?}
    Z -- under 120k --> W[Work normally]
    Z -- 120k --> K[Checkpoint the brief]
    Z -- 150k --> R[Short replies, compact after the task]
    Z -- 200k --> P[Pause: compact or start fresh, message saved]
    K --> W
    R --> W
    W --> T[Each step: skip repeat reads, offload big output, count steps]
    T --> D{Task done and chat long?}
    D -- yes --> H[Handoff: brief updated, fresh chat]
    D -- no --> M
    H --> L
```

### PROJECT_BRIEF.md
Created once per project (`set up LEANFLOW brief`) and updated as work happens. Fixed sections, ≤60 lines:
`What it is` · `How to run` · `Key files` · `Status (+ checklist)` · `Next steps` · `Gotchas`
See [`examples/PROJECT_BRIEF.example.md`](examples/PROJECT_BRIEF.example.md).

## Benchmarks
All numbers are from LEANFLOW 4.4.1's measurement period, compared with the same user's work before LEANFLOW ("Off") and earlier versions. They come from Claude Code's own session logs, and the tools to measure your own numbers are included (`/leanflow:stats`, `scripts/bench.js`).

### Tokens per message
Every message used 8.42M tokens without LEANFLOW. With 4.4.1 it uses 775k: **91% less**, the lowest of any version.

![Tokens per message](docs/assets/tokens-per-message.png)

### Chat size
Each model call re-reads the whole chat, so a small chat is the biggest saving. The average chat is **65% smaller**, and the largest chat is **79% smaller**.

![Chat size](docs/assets/chat-size.png)

The share of calls made in a chat over 150k tokens fell from 72% to **19%**, with every version improving on the last.

![Calls over 150k](docs/assets/big-chat-calls.png)

### Speed
The slowest replies are **81% faster** (23 min → 4.5 min), with **73% fewer** model calls per message.

![Speed](docs/assets/speed.png)

### Per call
Every Opus 5.5 call reads **70% less**, and output per message is **94% smaller**.

![Per call](docs/assets/per-call.png)

### Reliability
Fewer failed commands and edits: **2.5% → 1.5%**, the best of any full version.

![Reliability](docs/assets/reliability.png)

| Measure | Off | 4.3.x | 4.4.0 | **4.4.1** | Off → 4.4.1 |
|---|---|---|---|---|---|
| Tokens per message | 8.42M | 823k | 995k | **775k** | **−91%** |
| Output per message | 62k | 5k | 6k | **4k** | **−94%** |
| Average chat size per call | 329k | 138k | 121k | **114k** | **−65%** |
| Largest chat | 965k | 530k | 224k | **205k** | **−79%** |
| Calls while chat over 150k | 72% | 36% | 26% | **19%** | **−53 pts** |
| Model calls per message | 25.4 | 5.9 | 8.2 | **6.8** | **−73%** |
| Slowest 10% of replies | 1,373s | 190s | 381s | **266s** | **−81%** |
| Opus tokens per call | 338k | 139k | 105k | **103k** | **−70%** |
| Tool error rate | 2.5% | 2.3% | 2.5% | **1.5%** | **−1 pt** |
| Input served from cache | 98% | 97% | 97% | **98%** | steady |

4.4.1 vs 4.4.0: **−22% tokens, −17% calls, −35% median reply time, fewer errors.** Earlier measurements (−72% tokens per message in fresh chats on 4.3.1, −95% tokens per session on day 2) are in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

### Quality check: the A/B test
Saving tokens is only worth it if the work stays as good. `node scripts/ab.js` runs 5 fixed tasks (fix a bug, add a feature, refactor, write tests, explain without editing) on the same small project, once with LEANFLOW off and once on. For each run it records:
- **tokens, turns and cost** (from Claude Code's own JSON output),
- a **hidden check**: tests the run never saw, copied in afterwards,
- a **blind review score** (1–10) from a separate Claude run that isn't told which side it is grading.

It prints a table, saves `ab-results/ab-<time>.md` and `.json`, and **fails if LEANFLOW on passes fewer hidden checks or its review score drops by more than 0.5**. Each run works in a throwaway copy, so it never touches your projects. Use `--runs 3` for averages.

## LEANFLOW Team (Claude Code)
A token-aware dev team: the main chat plans and checks, and 11 specialist agents do the heavy work in their own context and return ≤15-line reports. Off by default.

```
/leanflow:team auto          # route heavy tasks automatically (ask | always | off)
/leanflow:team profile saver # quality | balanced (default) | saver
/leanflow:team status
```
| Squad | Agents (balanced profile) |
|---|---|
| Leadership | main chat (Opus) · `lf-architect` (Opus) |
| Design | `lf-designer` (Opus) · `lf-layout` (Sonnet) · `lf-animator` (Opus) |
| Build | `lf-coder` (Opus) · `lf-backend` (Sonnet) |
| Quality | `lf-debugger` (Opus) · `lf-tester` (Haiku) · `lf-reviewer` (Opus) |
| Support | `lf-scout` (Haiku) · `lf-scribe` (Haiku) |

- **Routing:** questions and small fixes stay solo (no extra cost); bugs go scout → debugger → tester; multi-area builds go scout → architect → up to 3 builders in parallel → tester ↔ debugger → reviewer → scribe. Say "solo" to skip.
- **Token-neutral rules:** exact files instead of exploring, one shared scout run, cheapest capable model, ≤20-line tasks and ≤15-line reports, max 3 agents at once. Past 150k the saver profile is used, and past 200k the team rests.
- **Budget guard:** every team task's tokens go to `~/.leanflow/team.log`, and five expensive tasks in a row switch `auto` back to `ask`.
- Models are pinned to Claude 5.5 (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`). Full design: [docs/TEAM.md](docs/TEAM.md).

## Commands
| Say | Effect |
|---|---|
| `go deep` | Full depth for this task |
| `keep it short` | Stay brief for this task |
| `explain more` | Expand the last answer |
| `set up LEANFLOW brief` | Create or update PROJECT_BRIEF.md |
| `handoff` | Wrap up now with a paste-ready summary |
| `/explain-usage` | Exact token breakdown (Claude app) |
| `/leanflow:stats [days]` | Your measured tokens per message, chat size and calls, per LEANFLOW version and without it (default 30 days). Costs no model tokens |
| `/leanflow:doctor` | Checks version, data folder, brief, size control, offload, team and status line |
| `/leanflow:statusline on\|off` | Shows the model and this chat's size in the status bar (green, then amber at the checkpoint, red at the pause). Never replaces a status line you already have |
| `/leanflow:team …` | Agent team on/off and model profile (see LEANFLOW Team) |

### Settings
| Variable | Default | Controls |
|---|---|---|
| `LEANFLOW_MSG_LIMIT` | `30` | Messages before the handoff reminder |
| `LEANFLOW_CTX_CHECKPOINT` / `_SOFT` / `_HARD` | `120k` / `150k` / `200k` | Size-control steps |
| `LEANFLOW_STRICT` | `1` | `0` turns the 200k pause into a reminder |
| `LEANFLOW_OFFLOAD` | `auto` | `auto` = commands you already allow, `1` = every command, `0` = off |
| `LEANFLOW_OUT_MAX` | `5000` | Characters of output before trimming kicks in |
| `LEANFLOW_STEP_NUDGE` | `15` | Steps before the batch reminder (subagents: 2×) |
| `LEANFLOW_TEAM_MAX` | `400k` | Team task budget for the budget guard |

## Codex CLI
`codex/install.js` sets LEANFLOW up in one step: `--global` for every chat, or a project path for one project. It's safe to re-run and never overwrites your own files.

| Installs | `--global` | Project |
|---|---|---|
| Skills | from the LEANFLOW plugin | `.agents/skills/leanflow*` |
| Always-on rules (marked section) | `~/.codex/AGENTS.md` | `AGENTS.md` |

`AGENTS.md` rules always load, so LEANFLOW runs automatically in every Codex chat. Re-run the installer after updating LEANFLOW. Upgrading from 4.4.x? The installer also tidies away files from older versions.

## Use with any AI
| Tool | How |
|---|---|
| Claude Code | Plugin (full LEANFLOW: size control, guards, offload, team, stats) |
| Claude app | Plugin (skills) |
| Codex CLI | `codex/install.js`: skills + AGENTS.md |
| Cursor, Copilot, others | Copy `templates/AGENTS.md` to `AGENTS.md` |
| Gemini CLI | Copy `templates/AGENTS.md` to `GEMINI.md` |

### Dev tools
```
node scripts/ab.js --runs 3         # A/B test: tokens + quality, off vs on
node scripts/bench.js --by version  # measured numbers from your real logs
node scripts/validate.js            # check plugin structure
node scripts/measure.js <project>   # brief size + token estimate
node --test test/hook.test.js       # run the test suite
```

## Repo layout
```
.claude-plugin/   plugin.json · marketplace.json
skills/           leanflow · leanflow-brief · leanflow-handoff
agents/           11 LEANFLOW Team agents
commands/         stats · doctor · statusline · team
hooks/            core scripts: size control, guards, offload, team, stats, status line
codex/            install.js (skills + AGENTS.md)
templates/        AGENTS.md for other AI tools
examples/         sample PROJECT_BRIEF.md
scripts/          ab.js · bench.js · validate.js · measure.js
docs/             BENCHMARKS.md · MEASUREMENTS.md · TEAM.md · assets/
test/             48 tests (node:test, CI on Windows, macOS and Linux)
```

## Roadmap
- [x] Codex CLI support
- [x] Automatic chat-size control
- [x] Output offload and log trimming
- [x] LEANFLOW Team (11 agents)
- [x] Built-in stats, doctor and status line
- [x] Measured benchmarks from real logs
- [x] A/B quality test with hidden checks and blind review
- [ ] Published A/B results (`ab.js --runs 3`)
- [ ] Claude plugin directory listing
- [ ] `npx leanflow init` to set up a project in one command

## Contributing
PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License
MIT © [Sayan Mahata](https://github.com/sayanm24)
