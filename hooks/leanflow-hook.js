#!/usr/bin/env node
// LEANFLOW hook for Claude Code, Codex CLI and Cursor.
// Usage: node leanflow-hook.js <mode> [claude|codex|cursor]
// Modes: session-start | prompt | pre-read (Claude Read tool) | pre-bash (Codex shell reads) | reset (after compaction)
// Never blocks the agent on its own errors: any failure allows the action.
const fs = require('fs'), path = require('path'), os = require('os');
const { execSync } = require('child_process');
const mode = process.argv[2];
const host = process.argv[3] || 'claude';
const MSG_LIMIT = parseInt(process.env.LEANFLOW_MSG_LIMIT || '30', 10);
const BRIEF_MAX = 6000;      // chars of PROJECT_BRIEF.md injected at session start
const BRIEF_LINE_BUDGET = 60; // brief should stay under this many lines
const STALE_COMMITS = 5;      // commits since the brief changed before it is flagged stale

let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () => {
  let input = {};
  try { input = JSON.parse(raw || '{}'); } catch { }
  try { run(host === 'cursor' ? fromCursor(input) : input); } catch { allow(); }
});

function stateFile(id) {
  const dir = path.join(os.tmpdir(), 'leanflow-state');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, String(id || 'default').replace(/[^\w-]/g, '_') + '.json');
}
const fresh = () => ({ reads: {}, denied: {}, messages: 0 });
const load = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fresh(); } };
const save = (f, s) => fs.writeFileSync(f, JSON.stringify(s));
const out = o => { process.stdout.write(JSON.stringify(host === 'cursor' ? toCursor(o) : o)); process.exit(0); };

// "Allow" / "nothing to add". Cursor treats empty output from a permission hook as a block, so it gets explicit JSON.
const CURSOR_OK = { 'pre-read': { permission: 'allow' }, 'pre-bash': { permission: 'allow' }, prompt: { continue: true } };
function allow() {
  if (host === 'cursor' && CURSOR_OK[mode]) process.stdout.write(JSON.stringify(CURSOR_OK[mode]));
  process.exit(0);
}

// Cursor sends flat fields (conversation_id, workspace_roots, file_path, command); map them to the shared shape.
function fromCursor(i) {
  const cwd = i.cwd || (i.workspace_roots || [])[0] || process.cwd();
  const ti = i.file_path ? { file_path: path.resolve(cwd, i.file_path) } : i.command ? { command: i.command } : i.tool_input;
  return { ...i, session_id: i.conversation_id || i.session_id, cwd, tool_input: ti };
}
function toCursor(o) {
  const h = o.hookSpecificOutput || {};
  if (h.permissionDecision) return { permission: h.permissionDecision, user_message: h.permissionDecisionReason, agent_message: h.permissionDecisionReason };
  if (h.hookEventName === 'UserPromptSubmit') return { continue: true, user_message: h.additionalContext }; // Cursor can't inject prompt context
  if (h.additionalContext) return { additional_context: h.additionalContext };
  return o;
}

// Commits made after the brief file was last modified (0 if not a git repo or on any error).
function commitsSince(file, cwd) {
  try {
    const since = new Date(fs.statSync(file).mtimeMs).toISOString();
    const outp = execSync(`git log --since="${since}" --oneline`, { cwd, timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] });
    return outp.toString().trim().split('\n').filter(Boolean).length;
  } catch { return 0; }
}

function run(input) {
  const f = stateFile(input.session_id);

  // New chat, resume or context compaction: earlier reads may be gone, so reset read tracking.
  if (mode === 'session-start') {
    const prev = load(f);
    save(f, { ...fresh(), messages: input.source === 'compact' ? prev.messages || 0 : 0 });
    const brief = path.join(input.cwd || process.cwd(), 'PROJECT_BRIEF.md');
    let ctx = 'LEANFLOW active.';
    if (fs.existsSync(brief)) {
      const text = fs.readFileSync(brief, 'utf8').replace(/\r\n/g, '\n');
      const lines = text.split('\n').length;
      const notes = [];
      if (lines > BRIEF_LINE_BUDGET) notes.push(`brief is ${lines} lines (budget ${BRIEF_LINE_BUDGET}): condense it at the next update`);
      const stale = commitsSince(brief, input.cwd || process.cwd());
      if (stale >= STALE_COMMITS) notes.push(`${stale} commits since the brief was updated: it may be stale, so verify key facts and refresh it`);
      ctx += ' Project brief below; work from it instead of re-scanning the project:\n\n' + text.slice(0, BRIEF_MAX);
      if (notes.length) ctx += '\n\nLEANFLOW notes: ' + notes.join('; ') + '.';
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
    allow();
  }

  // Block re-reading a file (same range) that is unchanged since it was last read in this chat.
  if (mode === 'pre-read') {
    const ti = input.tool_input || {};
    const p = ti.file_path;
    if (!p) allow();
    let mtime;
    try { mtime = fs.statSync(p).mtimeMs; } catch { allow(); }
    const key = [p, ti.offset || 0, ti.limit || 0, ti.pages || ''].join('|');
    if (s.reads[key] === mtime) {
      if (s.denied[key]) { delete s.denied[key]; save(f, s); allow(); } // escape hatch: 2nd try allowed
      s.denied[key] = 1; save(f, s);
      out({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason:
        `LEANFLOW: ${path.basename(p)} was already read in this chat and hasn't changed. Use the content you already have. ` +
        'If you truly need it again, repeat the same read and it will be allowed.' } });
    }
    s.reads[key] = mtime; delete s.denied[key]; save(f, s);
    allow();
  }

  // Codex: reads happen through shell commands (cat, sed -n, head...), so guard those.
  if (mode === 'pre-bash') {
    const read = parseRead(input.tool_input, input.cwd || process.cwd());
    if (!read) allow();
    guard(f, s, 'bash|' + read.command, read.files.map(mtimeOf).join(','), read.files.map(x => path.basename(x)).join(', '));
  }

  // Context was compacted: earlier reads may be gone, so forget them.
  if (mode === 'reset') { save(f, { ...fresh(), messages: s.messages || 0 }); allow(); }
  allow();
}

const mtimeOf = p => { try { return fs.statSync(p).mtimeMs; } catch { return 'x'; } };

// Shared deny-once logic: block an unchanged repeat, allow a second identical try.
function guard(f, s, key, stamp, label) {
  if (s.reads[key] === stamp) {
    if (s.denied[key]) { delete s.denied[key]; save(f, s); allow(); }
    s.denied[key] = 1; save(f, s);
    out({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason:
      `LEANFLOW: ${label} was already read in this session and hasn't changed. Use the output you already have. ` +
      'If you truly need it again, run the same command again and it will be allowed.' } });
  }
  s.reads[key] = stamp; delete s.denied[key]; save(f, s);
  allow();
}

// Recognise simple read-only shell commands and the files they read. Anything complex is left alone.
const READERS = new Set(['cat', 'head', 'tail', 'nl', 'bat', 'less', 'more', 'type', 'get-content', 'gc', 'sed']);
function parseRead(ti, cwd) {
  let cmd = ti && ti.command;
  if (Array.isArray(cmd)) {
    const i = cmd.findIndex(a => a === '-lc' || a === '-c' || a === '-Command');
    cmd = i >= 0 ? cmd[i + 1] : cmd.join(' ');
  }
  if (typeof cmd !== 'string') return null;
  cmd = cmd.trim();
  if (!cmd || /[|;&><`$]/.test(cmd)) return null;              // pipes, chains, redirects, substitution: skip
  const tokens = (cmd.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(t => t.replace(/^["']|["']$/g, ''));
  const prog = (tokens[0] || '').toLowerCase();
  if (!READERS.has(prog)) return null;
  if (prog === 'sed' && !tokens.includes('-n')) return null;     // only sed -n is read-only
  if (tokens.includes('-i') || tokens.includes('-f') || tokens.includes('--follow')) return null;
  const files = tokens.slice(1).filter(t => !t.startsWith('-'))
    .map(t => path.resolve(cwd, t)).filter(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  return files.length ? { command: tokens.join(' '), files } : null;
}
