# LEANFLOW — Project Brief

## What it is
Token-saving workflow for AI coding tools: no-waste rules, adaptive depth, PROJECT_BRIEF.md, auto handoff, plus hooks that enforce them. One shared Node hook script for Claude Code, Codex CLI and Cursor. MIT, github.com/sayanm24/Leanflow.

## How to run
- Tests: `node scripts/validate.js && node --test test/hook.test.js` (18 tests, CI on Win/macOS/Linux)
- Install: Claude Code `/plugin marketplace add sayanm24/Leanflow`; Codex `node codex/install.js <proj>`; Cursor `node cursor/install.js <proj>`
- Release: bump `.claude-plugin/plugin.json` + CHANGELOG, then `git tag vX.Y.Z && git push --tags` (release.yml publishes notes + leanflow.plugin). Or Actions > release > Run workflow (tag + optional commit; creates the tag).

## Key files
- `hooks/leanflow-hook.js` — modes session-start | prompt | pre-read | pre-bash | reset; host arg claude|codex|cursor
- `hooks/hooks.json` — Claude Code plugin hooks
- `codex/`, `cursor/` — install.js + hooks.template.json
- `skills/` — leanflow, leanflow-brief, leanflow-handoff
- `templates/AGENTS.md` — rules for tools without hooks
- `.github/workflows/test.yml`, `release.yml`

## Status
- [x] v0.4.0 Codex support (tagged, released via workflow)
- [x] v0.5.0 Cursor adapter + release workflow (on main, not tagged yet)
- [ ] Real-session tests: Claude Code, Codex, Cursor
- [ ] Measured benchmarks

## Next steps
1. Test each host for real (checklist in chat handoff); fix anything found
2. Tag v0.5.0
3. Benchmarks: script that reads session transcripts and compares tokens with vs without LEANFLOW
4. Cline adapter, log trimming, `npx leanflow init`

## Gotchas
- Cursor: permission hooks must always print JSON; empty output blocks the action
- Cursor prompt hook can't inject model context, so the handoff nudge is shown to the user
- Commits authored as Sayan, no Claude co-author trailer
- Cloud sessions can't create GitHub releases directly; use the tag workflow
