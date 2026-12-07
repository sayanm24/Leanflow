# LEANFLOW — Project Brief

## What it is
Token-saving workflow for AI coding tools: no-waste rules, adaptive depth, PROJECT_BRIEF.md, auto handoff, plus hooks that enforce them. One shared Node hook script for Claude Code and Codex CLI. MIT, github.com/sayanm24/Leanflow.

## How to run
- Tests: `node scripts/validate.js && node --test test/hook.test.js` (24 tests, CI on Win/macOS/Linux)
- Install: Claude Code `/plugin marketplace add sayanm24/Leanflow`; Codex `node codex/install.js --global` (every chat) or `<proj>`
- Release: bump `.claude-plugin/plugin.json` + CHANGELOG, then `git tag vX.Y.Z && git push --tags` (release.yml publishes notes + leanflow.plugin). Or Actions > release > Run workflow (tag + optional commit; creates the tag).

## Key files
- `hooks/leanflow-hook.js` — env LEANFLOW_MSG_LIMIT, _CTX_SOFT, _CTX_HARD, _STRICT, _OUT_MAX; modes session-start | prompt | pre-read | pre-bash | post-tool | reset; host arg claude|codex
- `hooks/hooks.json` — Claude Code plugin hooks
- `codex/` — install.js + hooks.template.json
- `skills/` — leanflow, leanflow-brief, leanflow-handoff
- `templates/AGENTS.md` — rules for tools without hooks
- `.github/workflows/test.yml`, `release.yml`

## Status
- [x] v0.4.0 Codex support (tagged, released via workflow)
- [x] v0.4.1 Codex `--global` install (rules + hooks in ~/.codex)
- [x] release.yml (tag push or manual run publishes release + leanflow.plugin)
- [x] v4.3.1 context-size check, strict mode, subagent rule
- [x] v4.3.2 Bash read guard (Claude Code), brief-cut + resume warnings, output check, subagent nudge; installed in Claude Code (auto-update), leanflow.plugin sent for Claude app
- Rating ~6/10 vs rivals; comparison + 9/10 roadmap in `docs/COMPETITORS.md`
- [ ] v4.4 LEANFLOW Team: 12-agent design in `docs/TEAM.md` (auto start via user CLAUDE.md line + classifier hook, profiles quality/balanced/saver); designed, not built. Replaces v4.3.3 routing plan and the subagent nudge
- [ ] Real-session tests: Claude Code, Codex
- [ ] Controlled benchmarks (early data: −72%/message fresh chats, see `docs/MEASUREMENTS.md`)

## Next steps
1. Live-test v4.3.2 for a week (Claude Code + Codex); fix anything found
2. A/B benchmark script: read session transcripts, compare tokens with vs without LEANFLOW
3. Auto-save big outputs to file
4. v4.4 Team (docs/TEAM.md checklist) after auto size control
5. Directory submission prep: `claude plugin validate`, README explains hooks, tidy changelog 0.4.1 → 4.3.x jump

## Gotchas
- Commits authored as Sayan, no Claude co-author trailer
- Cloud sessions can't create GitHub releases directly; use the tag workflow
