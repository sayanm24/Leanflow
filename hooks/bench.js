// LEANFLOW benchmark core: measured token counts from Claude Code logs (~/.claude/projects/**/*.jsonl).
// Used by scripts/bench.js (CLI) and the /leanflow:stats command.
const fs = require('fs'), path = require('path'), os = require('os');

function* files(dir, project, depth = 0) {
  let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of es) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth < 3) yield* files(p, project, depth + 1);
    else if (e.isFile() && e.name.endsWith('.jsonl') && (!project || p.toLowerCase().includes(project))) yield p;
  }
}

// A real user message: text from the person, not a tool result or a hook/system injection.
const isUserText = m => m.type === 'user' && !m.isMeta && m.message && (typeof m.message.content === 'string'
  ? !/^<(command-|local-command|system-reminder)/.test(m.message.content)
  : (m.message.content || []).some(c => c.type === 'text') && !(m.message.content || []).some(c => c.type === 'tool_result'));

// sessions.log lines: id, ISO time, host[, version]. Returns Map id -> version ('' for old lines).
function sessionVersions(home) {
  const map = new Map();
  try {
    for (const l of fs.readFileSync(path.join(home, 'sessions.log'), 'utf8').split('\n')) {
      const c = l.split('\t'); if (c[0]) map.set(c[0], c[3] || map.get(c[0]) || '');
    }
  } catch { }
  return map;
}

// opts: { root, since (ms), project, splits: [ms], by: 'onoff' | 'version' | 'date', home }
function measure(opts = {}) {
  const root = (opts.root || path.join(os.homedir(), '.claude', 'projects')).replace(/^~/, os.homedir());
  const home = opts.home || process.env.LEANFLOW_HOME || path.join(os.homedir(), '.leanflow');
  const since = opts.since || 0, project = (opts.project || '').toLowerCase();
  const splits = (opts.splits || []).slice().sort((a, b) => a - b);
  const versions = sessionVersions(home);
  const label = (ts, id) => {
    if (splits.length) { let i = 0; while (i < splits.length && ts >= splits[i]) i++; return i === 0 ? 'before' : `from ${new Date(splits[i - 1]).toISOString().slice(0, 10)}`; }
    if (!versions.has(id)) return 'LEANFLOW off';
    if (opts.by === 'version') return 'v' + (versions.get(id) || 'older');
    return 'LEANFLOW on';
  };
  const groups = {};
  for (const f of files(root, project)) {
    let lines; try { lines = fs.readFileSync(f, 'utf8').split('\n'); } catch { continue; }
    const seen = new Set();
    for (const line of lines) {
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      const ts = Date.parse(m.timestamp || ''); if (!ts || ts < since) continue;
      if (m.isSidechain) continue;                                  // subagent turns: counted in their own logs
      const g = label(ts, m.sessionId);
      const G = groups[g] = groups[g] || { sessions: new Set(), messages: 0, calls: 0, ctx: [], tokens: 0, output: 0, cached: 0, input: 0, subagents: 0, compactions: 0 };
      G.sessions.add(m.sessionId);
      if (isUserText(m)) G.messages++;
      if (m.type === 'system' && /compact/i.test(m.subtype || m.content || '')) G.compactions++;
      const u = m.message && m.message.usage;
      if (m.type === 'assistant' && u) {
        const id = m.message.id || m.uuid; if (seen.has(id)) continue; seen.add(id);
        const ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        G.calls++; G.ctx.push(ctx); G.tokens += ctx + (u.output_tokens || 0); G.output += u.output_tokens || 0;
        G.cached += u.cache_read_input_tokens || 0; G.input += ctx;
        for (const c of m.message.content || []) if (c.type === 'tool_use' && /^(Task|Agent)$/.test(c.name)) G.subagents++;
      }
    }
  }
  const res = {};
  for (const [g, G] of Object.entries(groups)) {
    if (!G.messages || !G.calls) continue;
    const ctx = G.ctx.sort((a, b) => a - b);
    res[g] = {
      sessions: G.sessions.size, messages: G.messages, modelCalls: G.calls,
      callsPerMessage: G.calls / G.messages, avgContext: ctx.reduce((a, b) => a + b, 0) / ctx.length,
      peakContext: ctx[ctx.length - 1], over150k: ctx.filter(c => c > 150000).length / ctx.length,
      tokensPerMessage: G.tokens / G.messages, outputPerMessage: G.output / G.messages,
      cacheShare: G.cached / Math.max(1, G.input), subagents: G.subagents, compactions: G.compactions
    };
  }
  return { root, res };
}

const fmt = (v, k) => v === undefined ? '—' : ['over150k', 'cacheShare'].includes(k) ? Math.round(v * 100) + '%' : k === 'callsPerMessage' ? v.toFixed(1)
  : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(Math.round(v));
const ROWS = [['sessions', 'Chats'], ['messages', 'Your messages'], ['callsPerMessage', 'Model calls per message'], ['avgContext', 'Avg chat size per call'],
  ['peakContext', 'Largest chat'], ['over150k', 'Calls made while over 150k'], ['tokensPerMessage', 'Tokens per message'],
  ['outputPerMessage', 'Output per message'], ['cacheShare', 'Input from cache'], ['subagents', 'Subagents used'], ['compactions', 'Compactions']];
const order = (a, b) => (a === 'before' || a === 'LEANFLOW off') ? -1 : (b === 'before' || b === 'LEANFLOW off') ? 1 : a.localeCompare(b, undefined, { numeric: true });

function table(res, rows = ROWS) {
  const cols = Object.keys(res).sort(order);
  if (!cols.length) return '';
  const out = [`| Metric | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`];
  for (const [k, l] of rows) out.push(`| ${l} | ${cols.map(c => fmt(res[c][k], k)).join(' | ')} |`);
  const a = res[cols[0]], b = res[cols[cols.length - 1]];
  if (cols.length > 1) out.push('', `Tokens per message: ${fmt(a.tokensPerMessage)} → ${fmt(b.tokensPerMessage)} (${Math.round((b.tokensPerMessage / a.tokensPerMessage - 1) * 100)}%), ${cols[0]} → ${cols[cols.length - 1]}.`);
  return out.join('\n');
}

module.exports = { measure, table, fmt, ROWS, sessionVersions, isUserText };
