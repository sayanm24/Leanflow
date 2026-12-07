#!/usr/bin/env node
// LEANFLOW benchmark from real Claude Code logs (~/.claude/projects/**/*.jsonl). Measured token counts, not estimates.
// Usage:
//   node scripts/bench.js                         # LEANFLOW on vs off (sessions in ~/.leanflow/sessions.log = on)
//   node scripts/bench.js --split 2026-11-28,2026-12-01,2026-12-04   # periods by date (e.g. install dates)
//   node scripts/bench.js --project eutopia --since 2026-11-16 --json
const fs = require('fs'), path = require('path'), os = require('os');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const root = (opt('--dir') || path.join(os.homedir(), '.claude', 'projects')).replace(/^~/, os.homedir());
const since = opt('--since') ? Date.parse(opt('--since')) : 0;
const project = (opt('--project') || '').toLowerCase();
const splits = (opt('--split') || '').split(',').filter(Boolean).map(d => Date.parse(d)).sort((a, b) => a - b);
const home = process.env.LEANFLOW_HOME || path.join(os.homedir(), '.leanflow');

const onIds = new Set();
try { for (const l of fs.readFileSync(path.join(home, 'sessions.log'), 'utf8').split('\n')) if (l.split('\t')[0]) onIds.add(l.split('\t')[0]); } catch { }

function* files(dir, depth = 0) {
  let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of es) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth < 3) yield* files(p, depth + 1);
    else if (e.isFile() && e.name.endsWith('.jsonl') && (!project || p.toLowerCase().includes(project))) yield p;
  }
}

// A real user message: text from the person, not a tool result or a hook/system injection.
const isUserText = m => m.type === 'user' && !m.isMeta && m.message && (typeof m.message.content === 'string'
  ? !/^<(command-|local-command|system-reminder)/.test(m.message.content)
  : (m.message.content || []).some(c => c.type === 'text') && !(m.message.content || []).some(c => c.type === 'tool_result'));

const groups = {};
const label = ts => {
  if (splits.length) { let i = 0; while (i < splits.length && ts >= splits[i]) i++; return i === 0 ? 'before' : `from ${new Date(splits[i - 1]).toISOString().slice(0, 10)}`; }
  return null;
};

for (const f of files(root)) {
  let lines; try { lines = fs.readFileSync(f, 'utf8').split('\n'); } catch { continue; }
  const seen = new Set();
  for (const line of lines) {
    if (!line.trim()) continue;
    let m; try { m = JSON.parse(line); } catch { continue; }
    const ts = Date.parse(m.timestamp || ''); if (!ts || ts < since) continue;
    if (m.isSidechain) continue;                                  // subagent turns: counted in their own logs
    const g = label(ts) || (onIds.has(m.sessionId) ? 'LEANFLOW on' : 'LEANFLOW off');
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
if (args.includes('--json')) { console.log(JSON.stringify(res, null, 2)); process.exit(0); }

const cols = Object.keys(res).sort((a, b) => a === 'before' || a === 'LEANFLOW off' ? -1 : b === 'before' || b === 'LEANFLOW off' ? 1 : a.localeCompare(b));
if (!cols.length) { console.log(`No Claude Code sessions found in ${root}.`); process.exit(0); }
const fmt = (v, k) => v === undefined ? '—' : ['over150k', 'cacheShare'].includes(k) ? Math.round(v * 100) + '%' : k === 'callsPerMessage' ? v.toFixed(1)
  : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(Math.round(v));
const rows = [['sessions', 'Chats'], ['messages', 'Your messages'], ['callsPerMessage', 'Model calls per message'], ['avgContext', 'Avg chat size per call'],
  ['peakContext', 'Largest chat'], ['over150k', 'Calls made while over 150k'], ['tokensPerMessage', 'Tokens per message'],
  ['outputPerMessage', 'Output per message'], ['cacheShare', 'Input from cache'], ['subagents', 'Subagents used'], ['compactions', 'Compactions']];
console.log(`LEANFLOW bench — ${root}${project ? ' (project: ' + project + ')' : ''}\n`);
console.log(`| Metric | ${cols.join(' | ')} |\n|---|${cols.map(() => '---').join('|')}|`);
for (const [k, l] of rows) console.log(`| ${l} | ${cols.map(c => fmt(res[c][k], k)).join(' | ')} |`);
const a = res[cols[0]], b = res[cols[cols.length - 1]];
if (cols.length > 1) console.log(`\nTokens per message: ${fmt(a.tokensPerMessage)} → ${fmt(b.tokensPerMessage)} (${Math.round((b.tokensPerMessage / a.tokensPerMessage - 1) * 100)}%).`);
console.log('Not a controlled test unless both groups did the same tasks. For a fair A/B, run the same 3–5 tasks from the same commit with LEANFLOW disabled and enabled.');
