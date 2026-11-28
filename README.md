<div align="center">

# LEANFLOW ⚡

**Same quality, less time, fewer tokens, for Claude and Claude Code.**

[![test](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml/badge.svg)](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml)
![version](https://img.shields.io/badge/version-0.3.0-blue)
![license](https://img.shields.io/badge/license-MIT-green)
![Claude app](https://img.shields.io/badge/Claude-app%20plugin-orange)
![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin%20%2B%20hooks-purple)
![platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-tested-lightgrey)

[Quickstart](#quickstart) · [Features](#features) · [How it works](#how-it-works) · [Hooks](#hooks-claude-code) · [Any AI](#use-with-any-ai) · [Limits](#what-leanflow-cant-do) · [Roadmap](#roadmap)

</div>

---

## Quickstart
**Claude Code**
```
/plugin marketplace add sayanm24/Leanflow
/plugin install leanflow@leanflow
```
Restart Claude Code. That's it: LEANFLOW runs automatically.

**Claude app:** download `leanflow.plugin` from [Releases](https://github.com/sayanm24/Leanflow/releases), open it in a chat, and press **Install**.

**Any other AI tool:** copy [`templates/AGENTS.md`](templates/AGENTS.md) into your project root.

## Why LEANFLOW?
In a long AI chat, most of the cost isn't your questions. It's the whole conversation being re-processed on every message, unchanged files being re-read, and whole files being rewritten for one-line changes. LEANFLOW targets exactly that waste.

> **No waste, not less thinking.** Small tasks stay fast. Heavy tasks still get full depth.

## Features
| | Feature | What it does |
|---|---|---|
| 🧹 | **No-waste rules** | No re-reading unchanged files, small edits instead of rewrites, batched steps, trimmed logs |
| 🔎 | **Plan-then-search** | Decides which facts are needed first, then runs only those searches |
| ✂️ | **Short replies** | No recaps, no repetition unless you say `explain more` |
| 🎚️ | **Adaptive depth** | Small tasks done lean right away; heavy tasks use **plan deep, build lean** |
| 📋 | **PROJECT_BRIEF.md** | A ≤60-line project memory, so new chats start fast without re-scanning |
| 🔁 | **Auto handoff** | Work chats at ~30 messages (after a task, never mid-task); Q&A chats at ~15 |
| 🔒 | **Enforcement hooks** | Claude Code hooks turn the key rules from instructions into code |
| 🩺 | **Brief health checks** | Flags a brief that's over its size budget or stale behind recent commits |
| 🌍 | **Portable** | Skills for the Claude app and Claude Code, plus an `AGENTS.md` template for other AIs |

## How it works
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

### PROJECT_BRIEF.md
Created once per project (`set up LEANFLOW brief`) and updated as work happens. Fixed sections, ≤60 lines:
`What it is` · `How to run` · `Key files` · `Status (+ checklist)` · `Next steps` · `Gotchas`
See [`examples/PROJECT_BRIEF.example.md`](examples/PROJECT_BRIEF.example.md).

## Hooks (Claude Code)
Instructions are a *promise*: a model usually follows them, but it can slip. Hooks are a *lock*: code that runs on every action.

| Hook | Event | Enforces |
|---|---|---|
| **Re-read guard** | `PreToolUse` · Read | Blocks re-reading an unchanged file range. A second identical try is allowed, so Claude is never stuck. Resets on a new session or compaction |
| **Brief loader** | `SessionStart` | Injects `PROJECT_BRIEF.md` automatically, and flags it if it's over 60 lines or 5+ commits behind |
| **Handoff nudge** | `UserPromptSubmit` | At 30 messages, then every 10, reminds Claude to hand off once the current task is done |

- Only Node.js is needed. No dependencies, and it's tested on Windows, macOS and Linux.
- **Fail-safe:** on any error, the hook allows the action and never blocks you by mistake.
- Set the message limit with `LEANFLOW_MSG_LIMIT` (default `30`).

## Use with any AI
| Tool | How |
|---|---|
| Claude Code | Plugin + hooks (full LEANFLOW) |
| Claude app | Plugin (skills; hook support depends on the app) |
| Codex, Cursor, Copilot, others | Copy `templates/AGENTS.md` to `AGENTS.md` |
| Gemini CLI | Copy `templates/AGENTS.md` to `GEMINI.md` |

## Commands
| Say | Effect |
|---|---|
| `go deep` | Full depth for this task |
| `keep it short` | Stay brief for this task |
| `explain more` | Expand the last answer |
| `set up LEANFLOW brief` | Create or update PROJECT_BRIEF.md |
| `handoff` | Wrap up now with a paste-ready summary |
| `/explain-usage` | Exact token breakdown (Claude app) |

### Dev tools
```
node scripts/validate.js            # check plugin structure
node scripts/measure.js <project>   # brief size + token estimate
node --test test/hook.test.js       # run hook tests
```

## What LEANFLOW can't do
Being honest about limits:
- **It can't stop context re-processing.** Every message re-sends the conversation; LEANFLOW reduces how much there is (shorter chats, fewer reads), not the mechanism itself.
- **Rules without hooks are guidance.** In the Claude app and other AIs, the model follows them most of the time, not always.
- **No headline savings number yet.** Savings depend on how you work. Measured benchmarks are on the roadmap, and any number published will come with its method.
- **The depth judgment can miss.** Use `go deep` or `keep it short` to override it.

## Repo layout
```
.claude-plugin/   plugin.json · marketplace.json
skills/           leanflow · leanflow-brief · leanflow-handoff
hooks/            hooks.json · leanflow-hook.js
templates/        AGENTS.md for other AI tools
examples/         sample PROJECT_BRIEF.md
scripts/          validate.js · measure.js
test/             hook tests (node:test, CI on 3 OSes)
```

## Roadmap
- [ ] Hook adapters for Codex CLI, Cursor and Cline
- [ ] Log trimming for long build and test output
- [ ] Measured before/after benchmarks with a published method
- [ ] `npx leanflow init` to set up a project in one command

## Contributing
PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License
MIT © [Sayan Mahata](https://github.com/sayanm24)

