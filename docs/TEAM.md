# LEANFLOW Team — design (built in v4.4.0; benchmarks pending)

A token-aware dev team inside Claude Code. The main chat stays small and does the thinking; specialists do the heavy work in their own context and return short reports. Replaces the v4.3.2 subagent nudge (fired ~95 times, 4 agents used).

## 1. The team (12 agents, 4 squads)

| # | Agent | Squad | Job | Model (balanced) | Tools | Owns |
|---|---|---|---|---|---|---|
| 0 | **Lead** (main chat) | Leadership | Classify the task, plan, assign files, merge, final check, update brief | Opus | all | the plan, PROJECT_BRIEF.md |
| 1 | `lf-architect` | Leadership | Big tasks only: split into pieces, define contracts (types, props, API shapes) so parallel agents don't clash | Opus | read, search | `docs/contracts.md` per task |
| 2 | `lf-designer` | Design | Design direction, design system (colours, type, spacing, components), hero screens | Opus | read, write, screenshots | `design/tokens.*`, hero screens |
| 3 | `lf-layout` | Design | Build more screens and components in the existing style; responsive | Sonnet | read, edit, write | `components/`, `styles/` (assigned files) |
| 4 | `lf-animator` | Design | Motion: cinematic scenes (Opus) and micro-interactions (Sonnet) | Opus / Sonnet by task | read, edit, write | `motion/`, animation files |
| 5 | `lf-coder` | Build | App logic, state, features, integration | Opus | read, edit, write, bash | `src/lib`, `src/features` (assigned) |
| 6 | `lf-backend` | Build | APIs, database, auth, server code | Sonnet | read, edit, write, bash | `api/`, `server/`, `db/` |
| 7 | `lf-debugger` | Quality | Reproduce, find root cause, minimal fix | Opus | read, edit, bash | only the files the bug touches |
| 8 | `lf-tester` | Quality | Run tests, builds, lint; write missing tests when asked | Haiku | bash, read, write tests | `test/` |
| 9 | `lf-reviewer` | Quality | Fresh-eyes review of code and UI (screenshots) before "done"; read-only | Opus | read, search, screenshots | nothing (reports only) |
| 10 | `lf-scout` | Support | Find where things are; return paths + line ranges | Haiku | read, search | nothing |
| 11 | `lf-scribe` | Support | Update brief, README, changelog after a task | Haiku | read, edit | docs files |

Claude Code subagents cannot start other subagents, so only the Lead dispatches. Every agent is a plugin file `agents/lf-*.md` (name, description, tools, model, instructions).

### Model profiles (one setting: `LEANFLOW_TEAM_PROFILE`)
| Profile | Opus | Sonnet | Haiku | Use when |
|---|---|---|---|---|
| `quality` | lead, architect, designer, layout, animator, coder, debugger, reviewer | backend | tester, scout, scribe | client work, launches, visuals that must impress |
| `balanced` (default) | lead, architect, designer, cinematic animation, coder, debugger, reviewer | layout, micro-animation, backend | tester, scout, scribe | everyday building |
| `saver` | lead, debugger | everything else that writes | tester, scout, scribe, reviewer → Sonnet | near the usage limit |

Final model choice per role is decided by the Opus-vs-Sonnet UI benchmark (section 8).

### Model versions (pinned)
All agents use the 5.5 generation, pinned by full ID in each `agents/lf-*.md` so they don't drift:
| Name in this doc | Model ID |
|---|---|
| Opus | `claude-opus-5-5` |
| Sonnet | `claude-sonnet-5-5` |
| Haiku | `claude-haiku-5-5` |
One setting overrides all three (`LEANFLOW_TEAM_MODELS`) when a newer generation ships.

### Haiku agents work alone
`lf-scout`, `lf-tester` and `lf-scribe` get only mechanical, fully specified jobs (find, run, update text) and finish them without any Opus help: no Opus pre-planning for them, no Opus re-check of their output. Their reports go straight to the Lead. If a Haiku job turns out to need judgement (unclear bug, design choice), Haiku reports `blocked` in one line and the Lead hands it to the right specialist instead of Opus "supporting" Haiku.

## 2. How it starts (automatic)

1. **Turn on once:** `/leanflow:team auto` adds one line to the user's own `~/.claude/CLAUDE.md`: *"Team mode is on: for heavy tasks, delegate to the LEANFLOW team agents. This is my standing request."* User instructions outrank Claude Code's "don't start subagents unless asked" default — that is why the old plugin nudge failed and this works.
2. **Classifier hook** (UserPromptSubmit) scores every message:

| Signal | Points |
|---|---|
| build / create / redesign / implement / "make a page/app/feature" | +2 |
| UI words (layout, screen, page, component, design, responsive) | +1 design |
| motion words (animate, animation, transition, motion, scroll effect) | +1 motion |
| logic/backend words (API, database, auth, state, endpoint) | +1 build |
| error, stack trace, "broken", "not working", failing test | bug route |
| screenshot or image attached | +1 design |
| mentions 3+ files or a whole folder | +1 |
| question words only (what/why/explain), < 30 words | solo |

3. **Route:**

| Result | Team |
|---|---|
| Small / question | Solo (no agents, no extra cost) |
| Bug | `lf-scout` → `lf-debugger` → `lf-tester` |
| One area, heavy | that specialist + `lf-tester` |
| Two or more areas | full flow (section 3) |

4. The hook injects one instruction: *"LEANFLOW team: route = <route>. Post one line with the split, then dispatch."* The Lead shows e.g. `Team: layout → Hero.tsx · animator → skyMotion.ts · coder → useSky.ts` and starts. The user can say "solo" to cancel.

Setting: `LEANFLOW_TEAM = off | ask | auto | always` (`ask` = the Lead proposes the split and waits for "go").

## 3. Workflow for a big task

```
You ─► Lead: classify + read brief
        │
        ├─ 1 PLAN      lf-scout (where is everything)  →  lf-architect (pieces + contracts)
        ├─ 2 DESIGN    lf-designer (tokens + hero)       — only for new looks
        ├─ 3 BUILD     parallel, max 3 at once:
        │               lf-layout   lf-animator   lf-coder / lf-backend
        ├─ 4 VERIFY    lf-tester  ─ fail ─►  lf-debugger  ─►  lf-tester  (max 2 loops, then ask you)
        ├─ 5 REVIEW    lf-reviewer (code + screenshots)  ─ fixes ─► owner agent
        └─ 6 WRAP      lf-scribe updates brief/changelog; Lead gives you a 5-line summary
```

Example — "Build the Fandom Fest card in EUTOPIA style with stage-light animation and live chat":
scout → architect (props + socket contract) → layout (card in EU style, Sonnet) ‖ animator (stage lights, Opus) ‖ coder (socket chat) → tester → reviewer (screenshot vs EUTOPIA style) → scribe.

## 4. Token-neutral rules (the team must not raise total tokens)
Goal: a team task uses **no more total tokens than the same task done solo**, and the main chat uses far fewer.
1. **Team only when it pays.** Small tasks and questions stay solo (most messages). Bugs get 2–3 agents, full team only for multi-area builds.
2. **No exploring.** Agents get exact files and line ranges from the Lead or one `lf-scout` run; the scout's result is shared with every agent, never repeated.
3. **Cheapest model that can do the job.** Reading, searching, running and doc updates are Haiku; Opus only writes or decides.
4. **Short in, short out.** Assignment ≤ 20 lines, report ≤ 15 lines. No whole files or logs in either direction.
5. **Turn budget per agent.** scout 8, tester 6, scribe 6, layout/animator/backend 25, coder/debugger 30 tool steps; hitting it means report `partly`, not keep going.
6. **One review, not many.** `lf-reviewer` runs once per task, only on what changed.
7. **Measured, then enforced.** The hook logs tokens per team task; if team tasks average more total tokens than solo for 10 tasks in a row, `auto` drops to `ask` and tells the user.

## 5. Team rules

1. **Brief first.** Every agent reads PROJECT_BRIEF.md and its assignment, never the whole repo.
2. **One owner per file.** The Lead's split lists files per agent; an agent that needs another's file asks the Lead instead of editing.
3. **Contracts before parallel work.** Shared types/props/API shapes are fixed by `lf-architect` first, so pieces fit.
4. **Isolation.** Parallel writers work in separate git worktrees; the Lead merges, and `lf-tester` runs after the merge.
5. **Short reports only** (≤ 15 lines, fixed format below). Never paste whole files or logs.
6. **Max 3 agents at once.** More parallelism costs more limit for little speed.
7. **Stop rules.** Same failure twice → stop and report. Debug loop max 2 rounds → ask the user.
8. **Budget guard.** If the chat is past 150k or the usage limit is close, the Lead switches to the `saver` profile; past 200k, solo only.
9. **Design consistency.** Design agents must use `design/tokens.*` and reference screenshots; `lf-reviewer` compares screenshots against them.

### Report format (every agent)
```
STATUS: done | partly | blocked
CHANGED: path — one line each
CONTRACT: kept | changed (what)
TESTS: pass | fail (names) | not run
NEXT/RISKS: max 3 lines
```

## 6. What gets built (v4.4 checklist)
- [x] `agents/lf-*.md` × 11 with tools, pinned model and instructions
- [x] `/leanflow:team` command (`auto | ask | off | always | profile <name> | status`), writes/removes the CLAUDE.md line
- [x] Classifier (`hooks/team.js`) + route injection; old subagent nudge removed
- [x] Budget guard (saver past 150k, solo past 200k)
- [x] Ownership + report rules in the leanflow skill and agent files (worktree merge is done by the Lead per the rules)
- [x] Tests for classifier routes, settings, CLAUDE.md line add/remove
- [ ] Token logging per team task + auto→ask fallback (rule 7) — needs real usage data first
- [ ] Team benchmark (section 8)

## 7. Expected effect (to be measured, not promised)
- **Main chat:** stays small (reports instead of raw work) — the proven LEANFLOW saving.
- **Speed:** parallel build phase should cut wall-clock time on multi-area tasks.
- **Total tokens:** target is equal to or below solo (section 4). Without those rules teams usually cost 1.2–2× solo, so the benchmark checks this before release.
- **Quality:** fresh-eyes reviewer and design-system rules should mean fewer bugs and a more consistent UI.

## 8. Benchmarks before release
1. **Solo vs team** on 3 multi-area tasks: wall-clock time, total tokens, main-chat peak, bugs found after.
2. **Opus vs Sonnet for UI**: same component (e.g. Fandom Fest card in EUTOPIA style) by `lf-layout` on each model; compare screenshots blind. Sonnet keeps the layout job only if it's as good.
3. **Classifier accuracy**: 50 real prompts from your logs → right route ≥ 90%.
