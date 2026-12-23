# Changelog
> Version numbers jumped from 0.4.1 to 4.3.1 on purpose (author's choice); there are no 1.x–4.2 releases.

## Unreleased
- **Discoverability:** new guide page (`docs/reduce-claude-code-token-usage.html`), "not the manufacturing LeanFlow" note in the FAQ, structured data and `llms.txt`, plugin icon, fuller marketplace metadata, and a workflow that tells Bing (IndexNow) when the site changes

## 4.5.0
- **Benchmarks published:** README results and charts from LEANFLOW 4.4.1's measured logs: −91% tokens per message (8.42M → 775k), −65% average chat size, −81% slowest-reply time, −73% model calls per message, tool errors 2.5% → 1.5%. Full tables in `docs/BENCHMARKS.md`, charts in `docs/assets/`
- **Claude only:** LEANFLOW is now built just for Claude Code and the Claude app. Codex support (`codex/`) and the `templates/AGENTS.md` file for other AI tools are removed
- **README rewritten:** results first, two workflow diagrams, full feature list, settings table
- **Security:** the offload wrapper now single-quotes the project and script paths (a folder name with `$(...)` or backticks can no longer run code), calls the summary through a shell function instead of `eval`, and auto-approve also honours Claude Code's managed (admin) settings, so a managed deny or ask rule always wins
- **Website + discoverability:** landing page at sayanm24.github.io/Leanflow (structured data, FAQ, social card), `llms.txt`, `sitemap.xml`, `robots.txt`, `CITATION.cff`
- 48 tests

## 4.4.1
Aimed at the two leaks the 4.4.0 logs showed (more model calls per message, big output still entering the chat) and at proof.
- **Step counter:** per message, main chat and each subagent counted apart. One reminder when calls repeat with nothing changed, one at 15 steps (subagents 30). Never blocks; `go deep` turns it off. `LEANFLOW_STEP_NUDGE`
- **Offload on by default (`auto`):** wraps only commands your own Bash allow rules already allow (or bypass mode), so it adds no permission prompts; every error/warning line is kept in the summary. `LEANFLOW_OFFLOAD=1` = every command, `0` = off
- **Gentler 200k block:** the paused message is saved to `~/.leanflow/last-prompt.txt` and the note says exactly how to continue; the 120k checkpoint now happens at the end of a reply, not mid-step
- **New commands (answered by the hook, no model tokens):** `/leanflow:stats [days]`, `/leanflow:doctor`, `/leanflow:statusline on|off`
- **Team token log + fallback:** `~/.leanflow/team.log`; 5 team tasks in a row over `LEANFLOW_TEAM_MAX` (400k) switch auto back to ask
- **`scripts/ab.js`:** A/B test, 5 fixed tasks on `ab/fixture`, hooks off vs on, tokens + hidden checks + blind review score, quality gate (exit 1 on any drop). `LEANFLOW_DISABLE=1` turns all hooks off
- **Version tagging:** `sessions.log` records the LEANFLOW version; `bench.js --by version`. Bench core moved to `hooks/bench.js`
- Agent descriptions halved (1,710 → 845 characters, loaded into every call); PostToolUse now runs for all tools; 52 tests

## 4.4.0
- **Automatic size control (on by default):** brief checkpoint at ~120k tokens, prompt blocked at ~200k until `/compact` (resend to continue; re-arms every +50k), resumed chats over 150k blocked once. `LEANFLOW_STRICT=0` turns blocking off. Measured logs showed warnings alone were often ignored
- **Output offload (opt-in, `LEANFLOW_OFFLOAD=1`):** big Bash output is saved to `.leanflow/out/` and Claude sees errors, first/last lines and the path; exit codes kept; normal permission prompts still apply
- **LEANFLOW Team:** 11 agents (`agents/lf-*.md`, pinned Claude 5.5 models), `/leanflow:team auto|ask|always|off|profile`, classifier routing (solo / bug / single / full), quality/balanced/saver profiles, budget guard, token-neutral rules. Design in `docs/TEAM.md`
- **Removed:** the 3rd-file-read subagent nudge (fired ~95 times, 4 subagents used); team routing replaces it
- **`scripts/bench.js`:** before/after from real Claude Code logs (on vs off via `~/.leanflow/sessions.log`, or `--split` dates)
- PreCompact hook wired to reset; Codex installer copies `team.js`; validator checks agents and commands; 38 tests
## 4.3.2
- **Shell read guard for Claude Code:** the Bash tool now goes through the same deny-once re-read guard as Read (was Codex only). In real logs 451 of 504 reads were shell reads
- **Brief cut warning:** a PROJECT_BRIEF.md over 6,000 characters is flagged at session start (with the % lost) and Claude is told to condense it first; the cut point is marked
- **Resume warning:** resuming a chat already above 150k tokens tells Claude to suggest /compact before anything else
- **Output check:** a Bash output over 5k characters (`LEANFLOW_OUT_MAX`) tells Claude to trim output from then on
- **Subagent nudge:** the 3rd file read in one turn tells Claude to send further exploration to a subagent (once per turn, never inside subagents)
- New PostToolUse hook (`post-tool` mode); 5 new tests (24 total)
## 4.3.1
- **Context-size check:** the prompt hook reads the real context size from the transcript (not just message count). Past 150k tokens it nudges: short replies, subagents, `/compact` after the task
- **Strict mode:** `LEANFLOW_STRICT=1` blocks new messages past 250k until the chat is compacted or cleared; ignores pre-compaction usage so it never blocks right after `/compact`
- **Subagent rule:** exploration (finding code, reading 3+ files, broad searches) goes to a subagent that returns a short answer, keeping the main chat small
- Docs: compacting earlier with Claude Code's auto-compact setting
- Version jumps from 0.4.1 to 4.3.1 by choice
- 5 new tests (19 total)
## 0.4.1
- **Codex global install:** `node codex/install.js --global` puts the hooks in `~/.codex/hooks.json` and the rules in `~/.codex/AGENTS.md` (respects `$CODEX_HOME`), so LEANFLOW runs automatically in every Codex chat, not only when the skill is picked
- Release workflow: pushing a `v*` tag publishes a GitHub release with changelog notes and `leanflow.plugin`
- 1 new test (14 total)
## 0.4.0
- **Codex CLI support:** the shared hook script now handles Codex (`pre-bash` read guard for cat/head/tail/sed -n/nl/bat/type/Get-Content, including the `bash -lc` form; `PostCompact` reset)
- `codex/install.js`: one-step, idempotent project install (hooks merged into `.codex/hooks.json`, skills in `.agents/skills/`, rules in `AGENTS.md`)
- 5 new tests (13 total), including installer idempotency
## 0.3.0
- Brief health checks: warns when PROJECT_BRIEF.md is over 60 lines or 5+ commits behind
- `templates/AGENTS.md` for Codex, Cursor, Copilot and Gemini
- `scripts/validate.js` and `scripts/measure.js`
- Hook test suite (8 tests) and CI on Windows, macOS and Linux
- Example brief, CONTRIBUTING.md, and a README rewrite with quickstart, flow diagram and honest limits
## 0.2.0
- Claude Code hooks: re-read guard, brief loader, handoff nudge
- marketplace.json for `/plugin marketplace add`
## 0.1.1
- Work-chat handoff at ~30 messages, with the brief summary given automatically
## 0.1.0
- First release: leanflow, leanflow-brief and leanflow-handoff skills
