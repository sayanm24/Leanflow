#!/usr/bin/env node
// LEANFLOW status line for Claude Code: model name + current chat size, coloured by LEANFLOW's limits.
// Turned on with /leanflow:statusline on (writes statusLine to ~/.claude/settings.json).
const fs = require('fs');
const CHECK = parseInt(process.env.LEANFLOW_CTX_CHECKPOINT || '120000', 10);
const HARD = parseInt(process.env.LEANFLOW_CTX_HARD || '200000', 10);

function contextTokens(t) {
  try {
    const st = fs.statSync(t), len = Math.min(st.size, 512 * 1024), buf = Buffer.alloc(len), fd = fs.openSync(t, 'r');
    fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      let e; try { e = JSON.parse(lines[i]); } catch { continue; }
      if (e.isSidechain) continue;
      const u = (e.message && e.message.usage) || e.usage;
      if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    }
  } catch { }
  return 0;
}

let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () => {
  let i = {}; try { i = JSON.parse(raw || '{}'); } catch { }
  const ctx = contextTokens(i.transcript_path);
  const color = ctx >= HARD ? '\x1b[31m' : ctx >= CHECK ? '\x1b[33m' : '\x1b[32m';
  const model = (i.model && (i.model.display_name || i.model.id)) || 'Claude';
  process.stdout.write(`${model} · ${color}LEANFLOW ${Math.round(ctx / 1000)}k/${Math.round(HARD / 1000)}k\x1b[0m`);
});
