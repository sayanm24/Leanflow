// LEANFLOW commands answered by the hook itself: /leanflow:stats, /leanflow:doctor, /leanflow:statusline.
// The hook blocks the prompt and shows the answer, so these cost no model tokens.
const fs = require('fs'), path = require('path'), os = require('os');

function parse(prompt) {
  const m = String(prompt || '').match(/(?:^\s*\/leanflow:|\[leanflow:)(stats|doctor|statusline)\b\s*([^\]\n]*)/i);
  return m ? { name: m[1].toLowerCase(), arg: m[2].trim().toLowerCase() } : null;
}

const claudeDir = () => process.env.LEANFLOW_CLAUDE_DIR || path.join(os.homedir(), '.claude');
const k = n => Math.round(n / 1000) + 'k';

function version() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version || ''; } catch { return ''; }
}

function stats(arg, info) {
  const bench = require('./bench.js'), team = require('./team.js');
  const days = Math.min(365, Math.max(1, parseInt(arg, 10) || 30));
  const { res } = bench.measure({ since: Date.now() - days * 864e5, by: 'version', home: info.home });
  const rows = bench.ROWS.filter(r => ['messages', 'callsPerMessage', 'avgContext', 'peakContext', 'over150k', 'tokensPerMessage', 'cacheShare'].includes(r[0]));
  const t = bench.table(res, rows);
  const lines = [`LEANFLOW stats — last ${days} days of Claude Code chats (measured from your logs, not estimates)`, ''];
  lines.push(t || 'No Claude Code chats found in that period.');
  lines.push('', `This chat right now: ~${k(info.ctx)} tokens (checkpoint ${k(info.checkpoint)}, block ${k(info.hard)}).`);
  const log = team.readTeamLog(info.home).filter(r => Date.parse(r.time) > Date.now() - days * 864e5);
  if (log.length) {
    const known = log.filter(r => r.tokens > 0);
    lines.push(`Subagent tasks: ${log.length}` + (known.length ? `, average ${k(known.reduce((a, r) => a + r.tokens, 0) / known.length)} tokens each.` : '.'));
  }
  lines.push('', 'Columns: "LEANFLOW off" = chats without LEANFLOW, "v…" = chats per LEANFLOW version (versions before 4.4.1 show as "volder").',
    'Not a controlled test: the work differs between columns. For a fair test run node scripts/ab.js. Use /leanflow:stats 7 for one week.');
  return lines.join('\n');
}

function doctor(info) {
  const ok = (good, text) => `${good ? '✓' : '✗'} ${text}`;
  const lines = [`LEANFLOW doctor — version ${version() || 'unknown'} on ${info.host}, Node ${process.version}`];
  lines.push(ok(fs.existsSync(path.join(__dirname, 'hooks.json')) || info.host !== 'claude', 'hooks installed (this report comes from the hook, so they run)'));
  let writable = false; try { fs.mkdirSync(info.home, { recursive: true }); fs.accessSync(info.home, fs.constants.W_OK); writable = true; } catch { }
  lines.push(ok(writable, `data folder ${info.home}${writable ? '' : ' is not writable: stats and team settings will not be saved'}`));
  let sessions = 0; try { sessions = fs.readFileSync(path.join(info.home, 'sessions.log'), 'utf8').split('\n').filter(Boolean).length; } catch { }
  lines.push(ok(sessions > 0, `${sessions} chats logged`));
  const brief = path.join(info.cwd, 'PROJECT_BRIEF.md');
  if (fs.existsSync(brief)) {
    const text = fs.readFileSync(brief, 'utf8'), n = text.split('\n').length;
    lines.push(ok(n <= 60 && text.length <= 6000, `PROJECT_BRIEF.md: ${n} lines, ${text.length} characters` + (n > 60 || text.length > 6000 ? ' (over budget: condense to 60 lines / 6000 characters)' : '')));
  } else lines.push(ok(false, 'no PROJECT_BRIEF.md in this folder yet (Claude creates one after the first real work)'));
  lines.push(ok(info.strict, `size control: checkpoint ${k(info.checkpoint)}, soft ${k(info.soft)}, block ${k(info.hard)}${info.strict ? '' : ' — blocking is OFF (LEANFLOW_STRICT=0)'}`));
  lines.push(ok(info.offload !== '0', `offload: ${info.offload === '0' ? 'off' : info.offload === '1' ? 'always' : 'auto (commands your Bash rules already allow)'}`));
  const t = require('./team.js').settings(info.home);
  lines.push(ok(true, `team: mode ${t.mode}, profile ${t.profile}`));
  let sl = ''; try { sl = (JSON.parse(fs.readFileSync(path.join(claudeDir(), 'settings.json'), 'utf8')).statusLine || {}).command || ''; } catch { }
  const slOn = /leanflow/i.test(sl) || sl.includes(path.join(info.home, 'statusline.js').replace(/\\/g, '/'));
  lines.push(ok(slOn, slOn ? 'status line on' : 'status line off (turn on with /leanflow:statusline on)'));
  lines.push(`This chat: ~${k(info.ctx)} tokens.`);
  return lines.join('\n');
}

// The status line script is copied to ~/.leanflow so its path survives plugin updates (the plugin folder name changes).
function installStatusScript(home) {
  try { fs.mkdirSync(home, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'statusline.js'), path.join(home, 'statusline.js')); return true; } catch { return false; }
}

function statusline(arg, info) {
  const file = path.join(claudeDir(), 'settings.json');
  let s = {}; try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (fs.existsSync(file)) return `LEANFLOW: could not read ${file} (${e.message}); nothing changed.`; }
  const cur = (s.statusLine && s.statusLine.command) || '';
  const ours = /leanflow/i.test(cur) || cur.includes(path.join(info.home, 'statusline.js').replace(/\\/g, '/'));
  if (arg === 'off') {
    if (!ours) return 'LEANFLOW status line is not on; nothing changed.';
    delete s.statusLine; fs.writeFileSync(file, JSON.stringify(s, null, 2) + '\n');
    return 'LEANFLOW status line removed. It disappears after you restart Claude Code.';
  }
  if (arg !== 'on') return `LEANFLOW status line is ${ours ? 'on' : 'off'}. Use /leanflow:statusline on or /leanflow:statusline off.`;
  if (cur && !ours) return `You already have a status line (${cur}). LEANFLOW did not replace it. Remove it from ${file} first if you want LEANFLOW's.`;
  if (!installStatusScript(info.home)) return `LEANFLOW could not copy the status line script to ${info.home}; nothing changed.`;
  s.statusLine = { type: 'command', command: `node "${path.join(info.home, 'statusline.js').replace(/\\/g, '/')}"` };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(s, null, 2) + '\n');
  return 'LEANFLOW status line on: it shows the model and this chat\'s size (green under the checkpoint, amber up to the block, red past it). Restart Claude Code to see it.';
}

function run(cmd, info) {
  try {
    if (cmd.name === 'stats') return stats(cmd.arg, info);
    if (cmd.name === 'doctor') return doctor(info);
    if (cmd.name === 'statusline') return statusline(cmd.arg, info);
  } catch (e) { return `LEANFLOW ${cmd.name} failed: ${e.message}`; }
  return '';
}

module.exports = { parse, run, version, installStatusScript };
