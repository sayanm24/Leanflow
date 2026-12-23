# LEANFLOW — Project Brief

## What it is
Token-saving workflow for Claude Code and the Claude app: no-waste rules, adaptive depth, PROJECT_BRIEF.md, auto handoff, plus automatic size control, guards and offload in Claude Code. MIT, github.com/sayanm24/Leanflow.

## How to run
- Tests: `node scripts/validate.js && node --test test/hook.test.js` (48 tests, CI on Win/macOS/Linux)
- Quality A/B: `node scripts/ab.js --runs 3` (needs `claude` on PATH; fails on any quality drop)
- Install: Claude Code `/plugin marketplace add sayanm24/Leanflow`
- Release: bump `.claude-plugin/plugin.json` + CHANGELOG, then `git tag vX.Y.Z && git push --tags` (release.yml publishes notes + leanflow.plugin). Or Actions > release > Run workflow (tag + optional commit; creates the tag).

## Key files
- `hooks/leanflow-hook.js` — env LEANFLOW_MSG_LIMIT, _CTX_CHECKPOINT, _CTX_SOFT, _CTX_HARD, _STRICT (default on), _OUT_MAX, _OFFLOAD, _HOME; modes session-start | prompt | pre-read | pre-bash | post-tool | reset | summarize
- `hooks/hooks.json` — Claude Code plugin hooks
- `docs/index.html` (GitHub Pages site, /docs), `docs/og.png`, `llms.txt` (root + docs), `CITATION.cff`, sitemap/robots — SEO
- `docs/BENCHMARKS.md` + `docs/assets/*.png` — published 4.4.1 results (charts made outside the repo)
- `skills/` — leanflow, leanflow-brief, leanflow-handoff
- `hooks/team.js` — team settings, /leanflow:team, classifier; `agents/lf-*.md` (11), `commands/team.md`
- `hooks/bench.js` (core) + `scripts/bench.js` (CLI, `--by version`) — measured numbers from ~/.claude/projects logs
- `hooks/commands.js` — /leanflow:stats, doctor, statusline (hook answers, no tokens); `hooks/statusline.js`
- `scripts/ab.js` + `ab/` (fixture, tasks.json, hidden checks) — A/B test with quality gate
- `.github/workflows/test.yml`, `release.yml`

## Status
- [x] v0.4.0 Codex support (tagged, released via workflow)
- [x] v0.4.1 Codex `--global` install (rules + hooks in ~/.codex)
- [x] release.yml (tag push or manual run publishes release + leanflow.plugin)
- [x] v4.3.1 context-size check, strict mode, subagent rule
- [x] v4.3.2 Bash read guard (Claude Code), brief-cut + resume warnings, output check, subagent nudge; installed in Claude Code (auto-update), leanflow.plugin sent for Claude app
- Rating ~6/10 vs rivals; comparison + 9/10 roadmap in `docs/COMPETITORS.md`
- [x] v4.4.0 auto size control, opt-in offload, LEANFLOW Team (11 agents, /leanflow:team), bench.js; subagent nudge removed
- [x] v4.4.1 step counter, offload auto (default), gentler block, stats/doctor/statusline, team log + fallback, version tags, ab.js, short agent descriptions
- [ ] Real-session tests: Claude Code
- [x] v4.5.0 README benchmarks (4.4.1: −91% tokens/message), Claude-only (Codex + AGENTS.md template removed)
- [x] v4.5.0 security fix (offload quoting, managed settings) + SEO site
- [x] SEO fix 24 Dec: guide page, icon, metadata, IndexNow workflow (`indexnow.yml`, key file in docs/)
- [ ] GitHub Pages is OFF (site 404 since 15 Dec): Settings > Pages > main, /docs; then Search Console + sitemap
- [ ] Controlled A/B results (`ab.js --runs 3`)

## Next steps
1. Turn on Pages, add About description/website/topics, submit sitemap in Search Console + Bing Webmaster Tools
2. Run `node scripts/ab.js --runs 3` → put the table in README (rating proof)
3. Use it a week, then `/leanflow:stats 7`; check calls per message fell from 7.9
4. Marketplace: validate passes with no findings; submit at claude.ai/directory/manage (Plugin bundle)

## Gotchas
- Commits authored as Sayan, no Claude co-author trailer
- Cloud sessions can't create GitHub releases directly; use the tag workflow
