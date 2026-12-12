---
name: leanflow
description: Token-saving workflow applied to every coding, building, research or Q&A task. Use whenever the user works on a project, asks to save tokens or time, says "lean", "go deep", "keep it short", or "explain more", or a chat is getting long.
---

# LEANFLOW
Same quality, less time, fewer tokens. LEANFLOW means "no waste", not "less thinking".

## 1. Waste rules (always on)
- Start from `PROJECT_BRIEF.md` if the project has one. Don't scan the whole repo.
- Search first, then read only the needed lines. Never dump whole big files or directory trees.
- Once a file, request or result has been read in this chat, work from it. Re-read or re-run only if something changed.
- Make small edits, not rewrites. Don't touch code outside the request.
- Batch independent tool calls in one turn. Trim long command output to errors and the last lines.
- If the same failure happens twice, stop and say what's blocking.

## 1b. Keep the chat small (biggest saving)
Every message re-reads the whole chat, so anything read into it is paid for again on every later message.
- Exploration goes to a subagent (lf-scout when the LEANFLOW team is installed): finding where something is, reading 3+ files, broad searches. Ask for a short answer (file paths, line ranges, a few-line summary), not file contents.
- When LEANFLOW routes a task to the team (`LEANFLOW: team … route`), follow that split: brief + exact files + ≤20-line task per agent, one owner per file, max 3 agents at once, reports ≤15 lines.
- Read directly only when you already know the exact file and lines, or it's one small file.
- After a subagent answers, read just the lines you will edit.
- Trim command output: `| tail -40`, `grep`, `--quiet`, or write big output to a file and show a summary. Never print whole logs or data dumps into the chat.
- LEANFLOW hooks flag outputs over ~5k characters, or save them to `.leanflow/out/` (search that file, never print it whole). At ~120k tokens they ask for a brief checkpoint at the end of the reply. At ~200k they pause the chat until /compact.
- Step reminders (repeated calls, many steps) mean: use results you already have and batch independent calls in one turn. They never mean stop or cut corners: finish the task properly.
- When LEANFLOW reports a large context, finish the current task, update the brief, and tell the user to run /compact (or /clear and paste the summary).

## 2. Research: plan, then search
- First list the exact facts needed. Run one targeted search per fact, with no overlapping or exploratory searches.
- Add a search only if a result lacks what's needed. Never skip a search a fact truly needs.

## 3. Replies
- No preamble, no recap, no restating the request.
- Don't repeat anything already said unless the user says "explain more".
- Show only changed code or a diff. End with what changed, how to run it, and the one next step.

## 4. Adaptive depth (judge every task)
- Small task (a tweak, a typo, one clear change): do it lean straight away.
- Heavy task (a huge update, a hard bug, a design decision): plan deep, build lean.
  1. Deep step: understand it, find the root cause or design, and split it into small pieces. Don't split before understanding it.
  2. Save the pieces as a checklist in the brief.
  3. Build each piece lean and tick it off.
  4. Do a short deep check at the end that the pieces fit together.
- Overrides: "go deep" means full depth for this task. "keep it short" means stay brief.

## 5. Auto handoff (no command needed)
- Work chats: after a task or piece finishes, if the chat is past ~30 messages or several big files have been loaded. Never hand off mid-task.
- Q&A chats: after ~15 messages, at a point where the current question is answered.
- Steps:
  1. Update the brief (use the leanflow-brief format) if a project is involved.
  2. Automatically give the brief summary (status, checklist, next step) as a paste-ready block for the new chat.
  3. Add a rough estimate: `This chat ≈ <N>k tokens, mostly from <biggest cost>`. Label it an estimate, and point to /explain-usage for exact numbers.
