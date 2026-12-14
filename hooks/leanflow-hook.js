#!/usr/bin/env node
// LEANFLOW for Claude Code.
// Usage: node leanflow-hook.js <mode>
// Modes: session-start | prompt | pre-read (Read tool) | pre-bash (shell reads + offload) | post-tool (output size, step counter, team log) | reset (after compaction) | summarize (offload wrapper)
// Never blocks Claude on its own errors: any failure exits 0 (allow).
const fs = require('fs'), path = require('path'), os = require('os');
const { execSync } = require('child_process');
const mode = process.argv[2];
const host = process.argv[3] || 'claude';
const MSG_LIMIT = parseInt(process.env.LEANFLOW_MSG_LIMIT || '30', 10);
const BRIEF_MAX = 6000;      // chars of PROJECT_BRIEF.md injected at session start
const BRIEF_LINE_BUDGET = 60; // brief should stay under this many lines
const STALE_COMMITS = 5;      // commits since the brief changed before it is flagged stale
const CTX_CHECKPOINT = parseInt(process.env.LEANFLOW_CTX_CHECKPOINT || '120000', 10); // tokens: save the brief now
const CTX_SOFT = parseInt(process.env.LEANFLOW_CTX_SOFT || '150000', 10); // tokens: nudge to compact (and resume guard)
const CTX_HARD = parseInt(process.env.LEANFLOW_CTX_HARD || '200000', 10); // tokens: block until /compact
const STRICT = process.env.LEANFLOW_STRICT !== '0';  // blocking is on by default since 4.4; LEANFLOW_STRICT=0 turns it off
const REARM = 50000;          // after a block is skipped, block again after this much growth
// Offload big Bash output to .leanflow/out (Claude Code). auto (default): only commands your own Bash allow rules already
// run without a prompt (or bypass mode), so it never adds a permission prompt. 1: every command (normal prompt). 0: off.
const OFFLOAD = ['0', '1'].includes(process.env.LEANFLOW_OFFLOAD) ? process.env.LEANFLOW_OFFLOAD : 'auto';
const STEP_MAIN = parseInt(process.env.LEANFLOW_STEP_NUDGE || '15', 10);   // tool steps in one message before a batching reminder
const STEP_AGENT = STEP_MAIN * 2;                                         // subagents do the heavy work: twice the budget
const DISABLED = process.env.LEANFLOW_DISABLE === '1';                    // used by scripts/ab.js for the "off" runs
const LF_HOME = process.env.LEANFLOW_HOME || path.join(os.homedir(), '.leanflow');
const team = require('./team.js'), commands = require('./commands.js');
const VERSION = commands.version();
const OUT_MAX = parseInt(process.env.LEANFLOW_OUT_MAX || '5000', 10);   // chars: one command output this big gets flagged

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

if (DISABLED && mode !== 'summarize') {
  process.exit(0);
} else if (mode === 'summarize') {               // called by the offload wrapper, not by Claude Code: no stdin
  try { summarizeFile(process.argv[3], parseInt(process.argv[4] || OUT_MAX, 10)); } catch { }
} else {
let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () => {
  let input = {};
  try { input = JSON.parse(raw || '{}'); } catch { }
  try { run(input); } catch { process.exit(0); }
});
}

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
    const st = { ...fresh(), messages: input.source === 'compact' ? prev.messages || 0 : 0, ctxFrom: input.source === 'compact' ? tsize(input.transcript_path) : 0 };
    try { fs.mkdirSync(LF_HOME, { recursive: true }); fs.appendFileSync(path.join(LF_HOME, 'sessions.log'), `${input.session_id || ''}\t${new Date().toISOString()}\t${host}\t${VERSION}\n`); } catch { }
    if (fs.existsSync(path.join(LF_HOME, 'statusline.js'))) commands.installStatusScript(LF_HOME); // keep the status line current after updates
    const brief = path.join(input.cwd || process.cwd(), 'PROJECT_BRIEF.md');
    let ctx = 'LEANFLOW active.';
    if (fs.existsSync(brief)) {
      const text = fs.readFileSync(brief, 'utf8').replace(/\r\n/g, '\n');
      const lines = text.split('\n').length;
      const notes = [];
      if (lines > BRIEF_LINE_BUDGET) notes.push(`brief is ${lines} lines (budget ${BRIEF_LINE_BUDGET}): condense it at the next update`);
      const stale = commitsSince(brief, input.cwd || process.cwd());
      if (stale >= STALE_COMMITS) notes.push(`${stale} commits since the brief was updated: it may be stale, so verify key facts and refresh it`);
      if (text.length > BRIEF_MAX) {
        const cut = Math.round((1 - BRIEF_MAX / text.length) * 100);
        notes.push(`brief is ${text.length} characters but only the first ${BRIEF_MAX} are loaded, so ${cut}% is cut off: ` +
          `condense PROJECT_BRIEF.md below ${BRIEF_MAX} characters (about 60 lines) before other work, keeping status and next steps`);
      }
      ctx += ' Project brief below; work from it instead of re-scanning the project:\n\n' + text.slice(0, BRIEF_MAX) +
        (text.length > BRIEF_MAX ? '\n[... brief cut here by LEANFLOW]' : '');
      if (notes.length) ctx += '\n\nLEANFLOW notes: ' + notes.join('; ') + '.';
    } else {
      ctx += ' No PROJECT_BRIEF.md here yet; create one after the first meaningful work (leanflow-brief).';
    }
    // Resumed chat that is already big: every message will re-read all of it, so compact first.
    if (input.source === 'resume') {
      const k = Math.round(contextTokens(input.transcript_path) / 1000);
      if (k * 1000 >= CTX_SOFT) {
        st.resumeBig = k;
        ctx += `\n\nLEANFLOW: this resumed chat already carries ~${k}k tokens, and every message re-reads all of it. ` +
          'Before doing anything else, tell the user to run /compact now (or start a new chat; the brief carries the context).';
      }
    }
    save(f, st);
    out({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ctx } });
  }

  const s = load(f);

  // Every prompt: team command, size control (checkpoint, block, resume guard), team routing, handoff nudge.
  if (mode === 'prompt') {
    const prompt = String(input.prompt || '');
    const own = commands.parse(prompt);
    if (own) {
      const c0 = contextTokens(input.transcript_path, s.ctxFrom || 0);
      out({ decision: 'block', reason: commands.run(own, { home: LF_HOME, cwd: input.cwd || process.cwd(), host, ctx: c0, strict: STRICT,
        offload: OFFLOAD, checkpoint: CTX_CHECKPOINT, soft: CTX_SOFT, hard: CTX_HARD }) });
    }
    const cmd = team.parseCommand(prompt);
    if (cmd) out({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: team.applyCommand(cmd, { home: LF_HOME }) } });
    s.messages = (s.messages || 0) + 1;
    // New message: fresh step counter for the main chat and its subagents. "go deep" turns the reminders off for it.
    Object.assign(s, { steps: 0, sigs: {}, edits: 0, repeats: 0, stepNoted: false, repeatNoted: false, agents: {}, deep: /\bgo deep\b/i.test(prompt) });
    const ctx = contextTokens(input.transcript_path, s.ctxFrom || 0);
    const k = Math.round(ctx / 1000);
    const block = reason => { save(f, s); out({ decision: 'block', reason }); };
    // Resumed big chat: block the first prompt once (sending it again goes through).
    if (s.resumeBig && STRICT && host === 'claude') {
      const k0 = s.resumeBig; s.resumeBig = 0;
      if (!s.resumeBlocked) { s.resumeBlocked = true; s.messages--; block(
        `LEANFLOW: this resumed chat is ~${k0}k tokens and every message re-reads all of it. Run /compact first ` +
        '(the brief keeps the context), then send your message again. To continue anyway, press ↑ and send it again.'); }
    }
    // Hard limit: block once per 50k of growth until /compact.
    if (STRICT && ctx >= CTX_HARD && ctx >= (s.blockedAt || 0) + REARM) {
      s.blockedAt = ctx; s.messages--;
      let saved = '';
      try { fs.mkdirSync(LF_HOME, { recursive: true }); fs.writeFileSync(path.join(LF_HOME, 'last-prompt.txt'), prompt); saved = path.join(LF_HOME, 'last-prompt.txt'); } catch { }
      const hasBrief = fs.existsSync(path.join(input.cwd || process.cwd(), 'PROJECT_BRIEF.md'));
      block(`LEANFLOW: this chat is ~${k}k tokens and every message re-reads all of it, so it was paused. Nothing is lost:\n` +
        `1. Run /compact (keeps this chat, shrinks it), or start a new chat${hasBrief ? ' — PROJECT_BRIEF.md loads there automatically' : ''}.\n` +
        `2. Send your message again${saved ? ` (it is saved in ${saved})` : ''}. In a new chat, start with: "Continue from PROJECT_BRIEF.md: <your message>".\n` +
        'To keep going in this chat anyway, press ↑ and send it again. Blocking can be turned off with LEANFLOW_STRICT=0.');
    }
    const notes = [];
    if (ctx >= CTX_CHECKPOINT && !s.checkpointed) {
      s.checkpointed = true;
      notes.push(`context is ~${k}k tokens. At the end of this reply (not mid-step), update PROJECT_BRIEF.md in a few lines ` +
        '(status, checklist, next step; create it if missing) so a new chat can continue. When the current task is finished, tell the user to run /compact');
    } else if (ctx >= CTX_SOFT) {
      notes.push(`context is ~${k}k tokens (limit ${Math.round(CTX_SOFT / 1000)}k). Every message re-reads all of it. Keep replies short ` +
        'and once the current task is finished, update PROJECT_BRIEF.md and tell the user to run /compact');
    }
    if (host === 'claude' && !cmd) {
      const route = team.route(prompt, team.settings(LF_HOME), { ctx, hard: CTX_HARD, soft: CTX_SOFT });
      if (route) notes.push(route);
    }
    if (s.messages >= MSG_LIMIT && (s.messages - MSG_LIMIT) % 10 === 0) {
      notes.push(`this chat has reached ${s.messages} messages. Once the current task is finished (never mid-task), ` +
        'hand off: update PROJECT_BRIEF.md and give the user the paste-ready brief summary plus a rough token estimate');
    }
    save(f, s);
    if (notes.length) out({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'LEANFLOW: ' + notes.join('. ') + '.' } });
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

  // Reads through shell commands (cat, sed -n, head...) in Claude Code's Bash tool: guard those too.
  if (mode === 'pre-bash') {
    const read = parseRead(input.tool_input, input.cwd || process.cwd());
    if (!read) {
      const how = host === 'claude' && offloadMode(input);
      const wrapped = how && wrapCommand(input.tool_input, input.cwd || process.cwd());
      // 'allow' only when your own Bash rules already allow the original command; otherwise the normal prompt applies.
      if (wrapped) out({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...input.tool_input, command: wrapped },
        ...(how === 'allow' ? { permissionDecision: 'allow', permissionDecisionReason: 'LEANFLOW offload: already allowed by your Bash permission rules' } : {}) } });
      process.exit(0);
    }
    guard(f, s, 'bash|' + read.command, read.files.map(mtimeOf).join(','), read.files.map(x => path.basename(x)).join(', '));
  }

  // After a tool runs: team task log, step counter (main chat and each subagent apart), huge-output warning.
  if (mode === 'post-tool') {
    const tool = input.tool_name, ti = input.tool_input || {}, notes = [];
    if (!input.agent_id && /^(Task|Agent)$/.test(tool)) { const n = team.logTask(LF_HOME, ti, input.tool_response); if (n) notes.push(n); }
    const agents = s.agents = s.agents || {};
    const c = input.agent_id ? (agents[input.agent_id] = agents[input.agent_id] || {}) : s;
    const step = stepNote(c, tool, ti, input.agent_id ? STEP_AGENT : STEP_MAIN, s.deep);
    if (step) notes.push(step);
    save(f, s);
    if (input.agent_id) {                                           // subagents: only the step reminder
      if (notes.length) out({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: 'LEANFLOW: ' + notes.join('. ') + '.' } });
      process.exit(0);
    }
    const r = input.tool_response;
    const size = typeof r === 'string' ? r.length : r ? String(r.stdout || '').length + String(r.stderr || '').length : 0;
    if (tool === 'Bash' && size > OUT_MAX && !/LEANFLOW saved the full output/.test(String(r && r.stdout || ''))) notes.push(`that command printed ~${Math.round(size / 1000)}k characters, which now stays in the chat and is re-read every message. ` +
      'From now on trim output (| tail -40, grep, --quiet, write to a file and show a summary)' +
      (OFFLOAD === 'auto' ? '. LEANFLOW offloads big output automatically only for commands your Bash permission rules already allow' : ''));
    if (notes.length) out({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: 'LEANFLOW: ' + notes.join('. ') + '.' } });
    process.exit(0);
  }

  // Context was compacted: earlier reads may be gone, so forget them.
  if (mode === 'reset') { save(f, { ...fresh(), messages: s.messages || 0, ctxFrom: tsize(input.transcript_path) }); process.exit(0); }

  process.exit(0);
}

const mtimeOf = p => { try { return fs.statSync(p).mtimeMs; } catch { return 'x'; } };

// Step counter. Counts every tool step, but only *repeats* (same call, same input, nothing edited in between)
// count as waste. Reminders only: it never blocks, and "go deep" in the message turns it off.
const EDITS = /^(Edit|Write|MultiEdit|NotebookEdit)$/, NO_REPEAT = /^(Edit|Write|MultiEdit|NotebookEdit|TodoWrite|Task|Agent)$/;
function stepNote(c, tool, ti, budget, deep) {
  c.steps = (c.steps || 0) + 1; c.sigs = c.sigs || {};
  if (EDITS.test(tool)) { c.edits = (c.edits || 0) + 1; return ''; }
  if (!NO_REPEAT.test(tool)) {
    const sig = tool + '|' + JSON.stringify([ti.file_path, ti.path, ti.command, ti.pattern, ti.glob, ti.url, ti.query, ti.offset, ti.limit]);
    const stamp = ti.file_path ? String(mtimeOf(ti.file_path)) : 'e' + (c.edits || 0);
    if (c.sigs[sig] === stamp) c.repeats = (c.repeats || 0) + 1;
    c.sigs[sig] = stamp;
  }
  if (deep) return '';
  if ((c.repeats || 0) >= 2 && !c.repeatNoted) {
    c.repeatNoted = true;
    return `${c.repeats} tool calls in this message repeated an earlier call with the same input and nothing changed in between. ` +
      'Use the results you already have, and batch independent reads and searches into one turn';
  }
  if (c.steps >= budget && !c.stepNoted) {
    c.stepNoted = true;
    return `this message has taken ${c.steps} tool steps. Keep going if the task needs it, but batch independent calls into one turn ` +
      'and skip re-checking things already verified';
  }
  return '';
}

// ---------- offload permission check ----------
// auto: wrap only when Claude Code would run the original command without asking anyway.
function offloadMode(input) {
  if (OFFLOAD === '0') return null;
  if (OFFLOAD === '1' || input.permission_mode === 'bypassPermissions') return 'prompt';
  const cmd = String((input.tool_input || {}).command || '').trim();
  const r = bashRules(input.cwd || process.cwd());
  if (r.deny.some(x => ruleMatch(x, cmd)) || r.ask.some(x => ruleMatch(x, cmd))) return null;
  return r.allow.some(x => ruleMatch(x, cmd)) ? 'allow' : null;
}
function bashRules(cwd) {
  const dir = process.env.LEANFLOW_CLAUDE_DIR || path.join(os.homedir(), '.claude');
  const r = { allow: [], deny: [], ask: [] };
  const managed = process.env.LEANFLOW_MANAGED_SETTINGS || (process.platform === 'win32' ? 'C:\\ProgramData\\ClaudeCode\\managed-settings.json'
    : process.platform === 'darwin' ? '/Library/Application Support/ClaudeCode/managed-settings.json' : '/etc/claude-code/managed-settings.json');
  for (const f of [managed, path.join(dir, 'settings.json'), path.join(dir, 'settings.local.json'), path.join(cwd, '.claude', 'settings.json'), path.join(cwd, '.claude', 'settings.local.json')]) {
    try {
      const p = JSON.parse(fs.readFileSync(f, 'utf8')).permissions || {};
      for (const k of ['allow', 'deny', 'ask']) for (const x of p[k] || []) {
        const m = /^Bash(?:\((.*)\))?$/.exec(String(x)); if (m) r[k].push(m[1] === undefined || m[1] === '*' ? '*' : m[1]);
      }
    } catch { }
  }
  return r;
}
function ruleMatch(rule, cmd) {
  if (rule === '*') return true;
  if (/[;&|`$<>\n]/.test(cmd)) return false;          // chained commands: only a bare Bash rule covers them
  if (rule.endsWith(':*')) { const p = rule.slice(0, -2); return cmd === p || cmd.startsWith(p + ' '); }
  if (rule.endsWith('*')) return cmd.startsWith(rule.slice(0, -1));
  return cmd === rule;
}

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

// ---------- opt-in output offload (Claude Code Bash) ----------
// Wrap a command so its output goes to .leanflow/out/<time>.txt; the summarize step prints it as is when small,
// or prints errors + first/last lines + the file path when big. The exit code is preserved.
function wrapCommand(ti, cwd) {
  const cmd = ti && ti.command;
  if (typeof cmd !== 'string' || !cmd.trim() || ti.run_in_background) return null;
  if (/LEANFLOW_WRAP|(^|\s)(>|>>|&>)\s*\S|&\s*$|\b(npm|pnpm|yarn|bun)\s+(run\s+)?(dev|start|serve)\b|\b(vite|next dev|nodemon|tail -f|watch)\b/.test(cmd)) return null;
  if (/^\s*(cd|export|source|\.|alias|unset)\b/.test(cmd) && !/[;&|]/.test(cmd)) return null; // shell-state commands stay unwrapped
  const sq = v => "'" + String(v).replace(/'/g, "'\\''") + "'";   // single-quote for the shell: no $, `, or \" expansion
  const dir = sq(path.join(cwd, '.leanflow', 'out').replace(/\\/g, '/'));
  const hook = sq(__filename.replace(/\\/g, '/'));
  return `__lf_d=${dir}; mkdir -p "$__lf_d"; [ -f "$__lf_d/../.gitignore" ] || printf '*\\n' > "$__lf_d/../.gitignore"; ` +
    `__lf_f="$__lf_d/$(date +%Y%m%d-%H%M%S)-$$.txt"; __lf_sum() { node ${hook} summarize "$__lf_f" ${OUT_MAX}; }; ` +
    `trap __lf_sum EXIT; # LEANFLOW_WRAP\n{\n${cmd}\n} > "$__lf_f" 2>&1; __lf_ec=$?; ` +
    `trap - EXIT; __lf_sum; (exit $__lf_ec)`;   // trap covers commands that call exit
}

function summarizeFile(file, max) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.length <= max) { process.stdout.write(text); fs.unlinkSync(file); return; }
  const lines = text.split(/\r?\n/), cut = l => l.length > 200 ? l.slice(0, 200) + '…' : l;
  const errors = lines.filter(l => /\b(error|fail(ed|ure)?|exception|panic|fatal|warn(ing)?)\b/i.test(l)).slice(0, 10).map(cut);
  const rel = path.relative(process.cwd(), file) || file;
  process.stdout.write([
    `LEANFLOW saved the full output (${lines.length} lines, ~${Math.round(text.length / 1000)}k chars) to ${rel} instead of the chat.`,
    `Search it (grep, tail, sed -n 'A,Bp') rather than printing it whole.`,
    errors.length ? '--- error/warning lines ---\n' + errors.join('\n') : '',
    '--- first lines ---\n' + lines.slice(0, 10).map(cut).join('\n'),
    '--- last lines ---\n' + lines.slice(-20).map(cut).join('\n')
  ].filter(Boolean).join('\n') + '\n');
  try {                                                     // keep only the newest 50 saved outputs
    const dir = path.dirname(file), files = fs.readdirSync(dir).sort();
    for (const old of files.slice(0, Math.max(0, files.length - 50))) fs.unlinkSync(path.join(dir, old));
  } catch { }
}
