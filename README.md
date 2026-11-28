<div align="center">

# LEANFLOW ⚡

**Same quality, less time, fewer tokens. For Claude and Claude Code.**

![version](https://img.shields.io/badge/version-0.2.0-blue) ![license](https://img.shields.io/badge/license-MIT-green) ![Claude app](https://img.shields.io/badge/Claude-app%20plugin-orange) ![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin%20%2B%20hooks-purple) ![node](https://img.shields.io/badge/hooks-Node.js-339933)

</div>

---

LEANFLOW is "no waste", not "less thinking". It cuts the tokens Claude burns on re-reading, rewriting, repeating and over-long chats, and it still goes deep when a task needs it.

## Why LEANFLOW?
In a long AI chat, most of the cost isn't your questions. It's the conversation being re-processed on every message, files being re-read, and whole files being rewritten for one-line changes. LEANFLOW targets exactly that waste.

## Features
| Feature | What it does |
|---|---|
| **No-waste rules** | No re-reading unchanged files, small edits instead of rewrites, batched steps, trimmed logs |
| **Plan-then-search research** | Decides which facts are needed first, then runs only those searches |
| **Short replies** | No recaps, no repetition unless you say `explain more` |
| **Adaptive depth** | Small tasks are done lean right away. Heavy tasks use **plan deep, build lean**: split into a checklist, build each piece lean, final check |
| **PROJECT_BRIEF.md** | A ~60-line project memory, so new chats start fast without re-scanning |
| **Auto handoff** | Work chats hand off at ~30 messages (after a task, never mid-task); Q&A chats at ~15. You get a paste-ready summary and a token estimate |
| **Hooks (Claude Code)** | Enforce the rules in code instead of relying on instructions alone (see below) |

## Hooks: from promise to lock (Claude Code)
| Hook | Event | What it enforces |
|---|---|---|
| Re-read guard | `PreToolUse` (Read) | Blocks re-reading a file range that hasn't changed since it was last read. A second identical try is allowed as an escape hatch. Resets on a new session or context compaction |
| Brief loader | `SessionStart` | Injects `PROJECT_BRIEF.md` automatically, so Claude doesn't re-scan the project |
| Handoff nudge | `UserPromptSubmit` | At 30 messages (then every 10), reminds Claude to hand off once the current task is done |

The hooks need only Node.js, which Claude Code already requires, and they work on Windows, macOS and Linux. On any hook error they exit safely and never block Claude by mistake.
Change the message limit with the `LEANFLOW_MSG_LIMIT` environment variable (default `30`).

## Install
### Claude app
1. Download `leanflow.plugin` from [Releases](../../releases).
2. Open it in a Claude chat and press **Install**.

### Claude Code
```
/plugin marketplace add sayanm24/leanflow
/plugin install leanflow@leanflow
```

## Commands
| Say | Effect |
|---|---|
| `go deep` | Full depth for this task |
| `keep it short` | Stay brief for this task |
| `explain more` | Expand the last answer |
| `set up LEANFLOW brief` | Create or update PROJECT_BRIEF.md |
| `handoff` | Wrap up now with a paste-ready summary |
| `/explain-usage` | Exact token breakdown (Claude app) |

## Repo layout
```
.claude-plugin/   plugin.json + marketplace.json
skills/           leanflow, leanflow-brief, leanflow-handoff (shared by the app and Claude Code)
hooks/            hooks.json + leanflow-hook.js (Claude Code enforcement)
```

## Roadmap
- [ ] Hook adapters for Codex CLI, Cursor and Cline
- [ ] Log trimming for long build/test output
- [ ] Measured before/after token benchmarks

## License
MIT © Sayan Mahata ([@sayanm24](https://github.com/sayanm24))
