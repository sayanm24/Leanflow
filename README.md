<div align="center">

# LEANFLOW ⚡

**Same quality, less time, fewer tokens, for Claude, Claude Code and Codex.**

[![test](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml/badge.svg)](https://github.com/sayanm24/Leanflow/actions/workflows/test.yml)
![version](https://img.shields.io/badge/version-4.3.2-blue)
![license](https://img.shields.io/badge/license-MIT-green)
![Claude app](https://img.shields.io/badge/Claude-app%20plugin-orange)
![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin%20%2B%20hooks-purple)
![Codex](https://img.shields.io/badge/Codex%20CLI-hooks%20%2B%20skills-black)
![platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-tested-lightgrey)

[Quickstart](#quickstart) · [Features](#features) · [How it works](#how-it-works) · [Hooks](#hooks) · [Codex](#codex-cli) · [Any AI](#use-with-any-ai) · [Limits](#what-leanflow-cant-do) · [Roadmap](#roadmap)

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

**Codex CLI**
```
git clone https://github.com/sayanm24/Leanflow
node Leanflow/codex/install.js --global
```
Then start Codex, run `/hooks`, and trust the LEANFLOW hooks. LEANFLOW now runs in every Codex chat. For one project only, use `node Leanflow/codex/install.js path/to/your-project`. See [Codex CLI](#codex-cli).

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

## Hooks
Instructions are a *promise*: a model usually follows them, but it can slip. Hooks are a *lock*: code that runs on every action.

| Hook | Claude Code | Codex CLI | Enforces |
|---|---|---|---|
| **Re-read guard** | `PreToolUse` · Read | `PreToolUse` · Bash | Blocks re-reading an unchanged file (or the same range). A second identical try is allowed, so the AI is never stuck |
| **Brief loader** | `SessionStart` | `SessionStart` | Injects `PROJECT_BRIEF.md`, and flags it if it's over 60 lines or 5+ commits behind |
| **Handoff nudge** | `UserPromptSubmit` | `UserPromptSubmit` | At 30 messages, then every 10, reminds the AI to hand off once the current task is done |
| **Compaction reset** | `SessionStart` (compact) | `PostCompact` | Forgets tracked reads when context is compacted, so needed re-reads aren't blocked |

- One shared script (`hooks/leanflow-hook.js`), Node.js only, no dependencies, tested on Windows, macOS and Linux.
- **Fail-safe:** on any error, the hook allows the action and never blocks you by mistake.
- Set the message limit with `LEANFLOW_MSG_LIMIT` (default `30`).
- **Context-size check:** before each message, LEANFLOW reads the chat's real size from the transcript. Past `LEANFLOW_CTX_SOFT` (default `150000` tokens) it tells Claude to keep replies short, use subagents and suggest `/compact` once the task is done.
- **Shell read guard (Claude Code):** repeated `cat`/`head`/`sed -n` of an unchanged file through the Bash tool is blocked once, like the Read tool.
- **Output and reading checks:** a command output over `LEANFLOW_OUT_MAX` (default `5000` characters) or a 3rd file read in one turn tells Claude to trim output or use a subagent. Skipped inside subagents.
- **Brief and resume checks:** a brief over 6,000 characters is flagged for condensing (not cut silently); resuming a chat already over 150k suggests `/compact` straight away.
- **Strict mode (optional):** set `LEANFLOW_STRICT=1` and messages are blocked past `LEANFLOW_CTX_HARD` (default `250000`) until you run `/compact` or `/clear`. Useful if you always ignore handoffs.
- **Compact earlier (recommended):** Claude Code compacts on its own near the window limit. To make it happen sooner, set its auto-compact threshold in your environment (check the Claude Code docs for the current variable, e.g. `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`). The brief keeps state safe across compaction.

## Codex CLI
Codex reads files through shell commands, so the re-read guard recognises simple read-only commands: `cat`, `head`, `tail`, `nl`, `bat`, `sed -n`, `type` and `Get-Content`, including the `bash -lc "..."` form. Anything with pipes, chains, redirects, `sed -i` or `tail -f` is never touched.

`codex/install.js` sets up Codex in one step: `--global` for every chat, or a project path for one project. It's safe to re-run, and it never overwrites your own hooks or rules:

| Installs | `--global` | Project |
|---|---|---|
| Hook script | `~/.codex/leanflow/leanflow-hook.js` | `.codex/leanflow/leanflow-hook.js` |
| Hooks (merged with yours) | `~/.codex/hooks.json` | `.codex/hooks.json` |
| Skills | from the LEANFLOW plugin | `.agents/skills/leanflow*` |
| Always-on rules (marked section) | `~/.codex/AGENTS.md` | `AGENTS.md` |

Why global matters: Codex picks skills on its own, so `@leanflow` alone isn't guaranteed to run. `AGENTS.md` rules and hooks always load, so the global install makes LEANFLOW automatic in every chat.

> Codex requires new hooks to be **trusted** before they run: open `/hooks` in Codex and trust the LEANFLOW entries. Re-run the installer after updating LEANFLOW.

## Use with any AI
| Tool | How |
|---|---|
| Claude Code | Plugin + hooks (full LEANFLOW) |
| Claude app | Plugin (skills; hook support depends on the app) |
| Codex CLI | `codex/install.js`: hooks + skills + AGENTS.md (full LEANFLOW) |
| Cursor, Copilot, others | Copy `templates/AGENTS.md` to `AGENTS.md` |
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
- **Rules without hooks are guidance.** In the Claude app, Cursor and other AIs, the model follows them most of the time, not always.
- **No headline savings number yet.** Savings depend on how you work. Measured benchmarks are on the roadmap, and any number published will come with its method.
- **The Codex re-read guard only sees simple read commands.** Reads hidden inside scripts or pipelines aren't tracked.
- **The depth judgment can miss.** Use `go deep` or `keep it short` to override it.

## Repo layout
```
.claude-plugin/   plugin.json · marketplace.json
skills/           leanflow · leanflow-brief · leanflow-handoff
hooks/            hooks.json · leanflow-hook.js (shared by Claude Code and Codex)
codex/            install.js · hooks.template.json
templates/        AGENTS.md for other AI tools
examples/         sample PROJECT_BRIEF.md
scripts/          validate.js · measure.js
test/             14 hook + installer tests (node:test, CI on 3 OSes)
```

## Roadmap
- [x] Codex CLI support (hooks, skills, installer)
- [ ] Hook adapters for Cursor and Cline
- [ ] Log trimming for long build and test output
- [ ] Measured before/after benchmarks with a published method
- [ ] `npx leanflow init` to set up a project in one command

## Contributing
PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License
MIT © [Sayan Mahata](https://github.com/sayanm24)

