# LEANFLOW vs rivals — and the road to 9/10

Snapshot: 2026-12-05. LEANFLOW self-rating: ~6/10.

## Rivals at a glance

| Plugin | Core idea | Proof shown | Extras |
|---|---|---|---|
| **Token Optimizer** (alexgreensh, v5.5, PolyForm Noncommercial) | Audit "ghost tokens", smart compaction checkpoints, context-quality score | Independent test: ~18% fewer tokens on a repo review | Live dashboard, `doctor`, VS Code status bar, 6 platforms (Claude Code, Codex, OpenCode, OpenClaw, Hermes, Copilot) |
| **FewWord** (sheeki03, MIT) | Big Bash outputs go to files, only a ~35-token pointer stays in context | Same 3 commands, 2 fresh sessions: 26.0k → 4.7k message tokens (82%) | Zero config, scratch search/cleanup commands, update check |
| **context-mode** (mksglu, MCP + hooks) | Run/process data in a sandbox, index into SQLite FTS5, return only summaries | Per-tool table: Playwright 56KB → 299B, gh issues 59KB → 1.1KB (~98%) | `ctx-stats`, `ctx-doctor`, status line with $ saved, many platforms |
| **super-token-saver** (ww-w-ai) | Finds leaks from Claude Code internals, background "super-compact" handoff | Claims only | `/s-compact` handoff file per project |

## Where LEANFLOW stands

Has: no-waste rules, adaptive depth, PROJECT_BRIEF.md, auto handoff, repeat-read + Bash read guard, context-size check, strict mode, output/subagent nudges, Claude Code + Codex + Claude app, tests + CI.

Missing (why it is 6/10):
1. **No published numbers.** Every rival leads with a measured %. We have none.
2. **No output offload.** We warn on big output; FewWord/context-mode actually keep it out of context.
3. **No stats/doctor command.** Users can't see savings or check the install.
4. **No model routing yet** (v4.3.3 planned).
5. **No listing/proof**: not in the plugin directory or awesome-claude-code, low stars.

## Road to 9/10

| Step | Gives | Target version |
|---|---|---|
| 1. Live-test v4.3.2 a week, fix bugs | Reliability | 4.3.2.x |
| 2. A/B benchmark script (transcripts, with vs without), publish table in README | Proof (+1) | 4.3.3 |
| 3. Auto-save big outputs to `.leanflow/out/` + pointer + search command | Matches FewWord core (+1) | 4.4.0 |
| 4. `/leanflow:stats` (tokens saved, top wasters) + `/leanflow:doctor` | Visibility (+0.5) | 4.4.0 |
| 5. Model routing (lf-scout/lf-runner Haiku, lf-worker Sonnet) | Unique edge (+0.5) | 4.5.0 |
| 6. Directory submission: validate, README explains hooks, tidy changelog | Trust + reach | 4.5.x |
| 7. Submit to awesome-claude-code, demo GIF, landing page | Adoption | after 6 |

Unique angle to lean on: LEANFLOW is the only one that combines **workflow discipline** (brief + handoff + adaptive depth) with **enforcement hooks**. Rivals do one side. Lead the README with that plus the benchmark number.
