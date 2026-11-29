# Changelog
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
