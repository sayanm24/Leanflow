#!/usr/bin/env node
// LEANFLOW hook for Claude Code and Codex CLI.
// Usage: node leanflow-hook.js <mode> [claude|codex]
// Modes: session-start | prompt | pre-read (Claude Read tool) | pre-bash (Codex shell reads) | reset (after compaction)
// Never blocks Claude on its own errors: any failure exits 0 (allow).
const fs = require('fs'), path = require('path'), os = require('os');
const { execSync } = require('child_process');
const mode = process.argv[2];
const host = process.argv[3] || 'claude';
const MSG_LIMIT = parseInt(process.env.LEANFLOW_MSG_LIMIT || '30', 10);
const BRIEF_MAX = 6000;      // chars of PROJECT_BRIEF.md injected at session start
const BRIEF_LINE_BUDGET = 60; // brief should stay under this many lines
const STALE_COMMITS = 5;      // commits since the brief changed before it is flagged stale
const CTX_SOFT = parseInt(process.env.LEANFLOW_CTX_SOFT || '150000', 10); // tokens: nudge to compact
const CTX_HARD = parseInt(process.env.LEANFLOW_CTX_HARD || '250000', 10); // tokens: strict mode blocks
const STRICT = process.env.LEANFLOW_STRICT === '1';

// Current context size = the last model request's input (fresh + cached) from the transcript. 0 if unknown.
function contextTokens(transcript, from = 0) {
  try {
    if (!transcript) return 0;
    const st = fs.statSync(transcript);
    const len = Math.min(st.size - Math.min(from, st.size), 512 * 1024);   // only the tail: the latest usage is near the end
    const buf = Buffer.alloc(len), fd = fs.openSync(transcript, 'r');
    fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      let e; try { e = JSON.parse(lines[i]); } catch { continue; }
      const u = (e.message && e.message.usage) || e.usage;
      if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    }
  } catch { }
  return 0;
}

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
// After compaction, only usage written after this byte offset counts (older entries describe the old, big chat).
const tsize = t => { try { return fs.statSync(t).size; } catch { return 0; } };
const load = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fresh(); } };
const save = (f, s) => fs.writeFileSync(f, JSON.stringify(s));
const out = o => { process.stdout.write(JSON.stringify(o)); process.exit(0); };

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
    save(f, { ...fresh(), messages: input.source === 'compact' ? prev.messages || 0 : 0, ctxFrom: input.source === 'compact' ? tsize(input.transcript_path) : 0 });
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
    // Context size: every prompt re-reads the whole chat, so act on size, not only message count.
    const ctx = contextTokens(input.transcript_path, s.ctxFrom || 0);
    const k = Math.round(ctx / 1000);
    if (STRICT && ctx >= CTX_HARD) {
      out({ decision: 'block', reason:
        `LEANFLOW strict mode: this chat is ~${k}k tokens, and every message re-reads all of it. ` +
        'Run /compact (or /clear and paste your handoff block), then send your message again. ' +
        'Turn strict mode off with LEANFLOW_STRICT=0.' });
    }
    if (ctx >= CTX_SOFT) {
      out({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext:
        `LEANFLOW: context is ~${k}k tokens (limit ${Math.round(CTX_SOFT / 1000)}k). Every message re-reads all of it. ` +
        'Keep replies short, send any multi-file reading to a subagent, and once the current task is finished, ' +
        'update PROJECT_BRIEF.md and tell the user to run /compact (or /clear and paste the brief summary).' } });
    }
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

  // Codex: reads happen through shell commands (cat, sed -n, head...), so guard those.
  if (mode === 'pre-bash') {
    const read = parseRead(input.tool_input, input.cwd || process.cwd());
    if (!read) process.exit(0);
    guard(f, s, 'bash|' + read.command, read.files.map(mtimeOf).join(','), read.files.map(x => path.basename(x)).join(', '));
  }

  // Context was compacted: earlier reads may be gone, so forget them.
  if (mode === 'reset') { save(f, { ...fresh(), messages: s.messages || 0, ctxFrom: tsize(input.transcript_path) }); process.exit(0); }
  process.exit(0);
}

const mtimeOf = p => { try { return fs.statSync(p).mtimeMs; } catch { return 'x'; } };

// Shared deny-once logic: block an unchanged repeat, allow a second identical try.
function guard(f, s, key, stamp, label) {
  if (s.reads[key] === stamp) {
    if (s.denied[key]) { delete s.denied[key]; save(f, s); process.exit(0); }
    s.denied[key] = 1; save(f, s);
    out({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason:
      `LEANFLOW: ${label} was already read in this session and hasn't changed. Use the output you already have. ` +
      'If you truly need it again, run the same command again and it will be allowed.' } });
  }
  s.reads[key] = stamp; delete s.denied[key]; save(f, s);
  process.exit(0);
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
