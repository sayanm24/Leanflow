#!/usr/bin/env node
// LEANFLOW hook for Claude Code. Modes: session-start | prompt | pre-read
// Never blocks Claude on its own errors: any failure exits 0 (allow).
const fs = require('fs'), path = require('path'), os = require('os');
const mode = process.argv[2];
const MSG_LIMIT = parseInt(process.env.LEANFLOW_MSG_LIMIT || '30', 10);
const BRIEF_MAX = 6000; // chars of PROJECT_BRIEF.md injected at session start

let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () => {
  let input = {};
  try { input = JSON.parse(raw || '{}'); } catch { }
  try { run(input); } catch { process.exit(0); }
});

function stateFile(id) {
  const dir = path.join(os.tmpdir(), 'leanflow-state');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, String(id || 'default').replace(/[^\w-]/g, '_') + '.json');
}
const fresh = () => ({ reads: {}, denied: {}, messages: 0 });
const load = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fresh(); } };
const save = (f, s) => fs.writeFileSync(f, JSON.stringify(s));
const out = o => { process.stdout.write(JSON.stringify(o)); process.exit(0); };

function run(input) {
  const f = stateFile(input.session_id);

  // New chat, resume or context compaction: earlier reads may be gone, so reset read tracking.
  if (mode === 'session-start') {
    const prev = load(f);
    save(f, { ...fresh(), messages: input.source === 'compact' ? prev.messages || 0 : 0 });
    const brief = path.join(input.cwd || process.cwd(), 'PROJECT_BRIEF.md');
    let ctx = 'LEANFLOW active.';
    if (fs.existsSync(brief)) {
      ctx += ' Project brief below; work from it instead of re-scanning the project:\n\n' +
        fs.readFileSync(brief, 'utf8').slice(0, BRIEF_MAX);
    } else {
      ctx += ' No PROJECT_BRIEF.md here yet; create one after the first meaningful work (leanflow-brief).';
    }
    out({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ctx } });
  }

  const s = load(f);

  // Count user messages; nudge a handoff at the limit and every 10 messages after.
  if (mode === 'prompt') {
    s.messages = (s.messages || 0) + 1;
    save(f, s);
    if (s.messages >= MSG_LIMIT && (s.messages - MSG_LIMIT) % 10 === 0) {
      out({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext:
        `LEANFLOW: this chat has reached ${s.messages} messages. Once the current task is finished (never mid-task), ` +
        'hand off: update PROJECT_BRIEF.md and give the user the paste-ready brief summary plus a rough token estimate.' } });
    }
    process.exit(0);
  }

  // Block re-reading a file (same range) that is unchanged since it was last read in this chat.
  if (mode === 'pre-read') {
    const ti = input.tool_input || {};
    const p = ti.file_path;
    if (!p) process.exit(0);
    let mtime;
    try { mtime = fs.statSync(p).mtimeMs; } catch { process.exit(0); }
    const key = [p, ti.offset || 0, ti.limit || 0, ti.pages || ''].join('|');
    if (s.reads[key] === mtime) {
      if (s.denied[key]) { delete s.denied[key]; save(f, s); process.exit(0); } // escape hatch: 2nd try allowed
      s.denied[key] = 1; save(f, s);
      out({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason:
        `LEANFLOW: ${path.basename(p)} was already read in this chat and hasn't changed. Use the content you already have. ` +
        'If you truly need it again, repeat the same read and it will be allowed.' } });
    }
    s.reads[key] = mtime; delete s.denied[key]; save(f, s);
    process.exit(0);
  }
  process.exit(0);
}
