// LEANFLOW Team: settings, /leanflow:team command, and the prompt classifier that routes heavy work to agents.
// Design: docs/TEAM.md. Pure functions + small file writes; never throws into the hook.
const fs = require('fs'), path = require('path'), os = require('os');

const MODES = ['off', 'ask', 'auto', 'always'];
const PROFILES = ['quality', 'balanced', 'saver'];
const MARK_START = '<!-- leanflow-team:start -->', MARK_END = '<!-- leanflow-team:end -->';

// Model per agent for each profile. Agent files pin the balanced model; other profiles are passed as the Agent tool's model.
const MODELS = {
  balanced: { 'lf-architect': 'opus', 'lf-designer': 'opus', 'lf-layout': 'sonnet', 'lf-animator': 'opus', 'lf-coder': 'opus', 'lf-backend': 'sonnet',
    'lf-debugger': 'opus', 'lf-tester': 'haiku', 'lf-reviewer': 'opus', 'lf-scout': 'haiku', 'lf-scribe': 'haiku' },
  quality: { 'lf-layout': 'opus', 'lf-animator': 'opus' },
  saver: { 'lf-architect': 'sonnet', 'lf-designer': 'sonnet', 'lf-animator': 'sonnet', 'lf-coder': 'sonnet', 'lf-reviewer': 'sonnet' }
};
const modelFor = (agent, profile) => ({ ...MODELS.balanced, ...(MODELS[profile] || {}) })[agent];

const cfgFile = home => path.join(home, 'config.json');
function settings(home) {
  let c = {}; try { c = JSON.parse(fs.readFileSync(cfgFile(home), 'utf8')); } catch { }
  const mode = process.env.LEANFLOW_TEAM || c.team || 'off';
  const profile = process.env.LEANFLOW_TEAM_PROFILE || c.profile || 'balanced';
  return { mode: MODES.includes(mode) ? mode : 'off', profile: PROFILES.includes(profile) ? profile : 'balanced' };
}

// "/leanflow:team auto", "/leanflow:team profile saver", or the expanded command marker "[leanflow:team auto]".
function parseCommand(prompt) {
  const m = String(prompt || '').match(/(?:^\s*\/(?:leanflow:)?team\b|\[leanflow:team)\s*([a-z]*)\s*([a-z]*)/i);
  if (!m) return null;
  const a = (m[1] || 'status').toLowerCase(), b = (m[2] || '').toLowerCase();
  const bare = /^\s*\/team\b/i.test(prompt);              // plain /team may belong to another plugin: only take our words
  if (bare && !(MODES.includes(a) || a === 'profile' || a === 'status')) return null;
  if (a === 'profile') return PROFILES.includes(b) ? { profile: b } : { error: `profile must be one of ${PROFILES.join(', ')}` };
  if (MODES.includes(a)) return { mode: a };
  if (a === 'status' || a === '') return { status: true };
  return { error: `use /leanflow:team ${MODES.join(' | ')} | profile <${PROFILES.join('|')}> | status` };
}

// The standing request lives in the user's own CLAUDE.md: user instructions outrank Claude Code's
// "don't start subagents unless asked" default, which is why the old plugin nudge was ignored.
function claudeMdPath() { return process.env.LEANFLOW_CLAUDE_MD || path.join(os.homedir(), '.claude', 'CLAUDE.md'); }
function setClaudeMd(mode) {
  const file = claudeMdPath();
  let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { }
  const re = new RegExp(`\\n?${MARK_START}[\\s\\S]*?${MARK_END}\\n?`, 'g');
  text = text.replace(re, '\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  if (mode !== 'off') {
    const line = mode === 'ask'
      ? 'LEANFLOW team mode is on (ask): for heavy multi-part tasks, propose a split across the LEANFLOW team agents (lf-*) and start it when I say go.'
      : 'LEANFLOW team mode is on: when LEANFLOW routes a task to its team agents (lf-*), delegate to them as described. This is my standing request to use these subagents.';
    text = (text ? text + '\n\n' : '') + `${MARK_START}\n${line}\n${MARK_END}`;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text + '\n');
}

function applyCommand(cmd, { home }) {
  try {
    if (cmd.error) return `LEANFLOW team: ${cmd.error}. Tell the user in one line.`;
    const cur = settings(home);
    if (cmd.status) return `LEANFLOW team: mode ${cur.mode}, profile ${cur.profile}. Tell the user in one line, and mention /leanflow:team auto | ask | off | profile <quality|balanced|saver>.`;
    let c = {}; try { c = JSON.parse(fs.readFileSync(cfgFile(home), 'utf8')); } catch { }
    if (cmd.mode) { c.team = cmd.mode; setClaudeMd(cmd.mode); }
    if (cmd.profile) c.profile = cmd.profile;
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(cfgFile(home), JSON.stringify(c, null, 2));
    const now = settings(home);
    return `LEANFLOW team settings saved: mode ${now.mode}, profile ${now.profile}` +
      (cmd.mode ? (cmd.mode === 'off' ? ' (team line removed from ~/.claude/CLAUDE.md)' : ' (standing request added to ~/.claude/CLAUDE.md; applies from the next chat)') : '') +
      '. Confirm to the user in one line; do nothing else.';
  } catch (e) { return 'LEANFLOW team: could not save settings (' + e.message + '). Tell the user in one line.'; }
}

// ---------- token log per team task + auto fallback ----------
// Each finished Task/Agent call is logged to ~/.leanflow/team.log (time, agent, tokens). If the last 5 team tasks
// all cost more than LEANFLOW_TEAM_MAX tokens, auto/always mode drops back to ask so the team can't quietly cost more.
const TEAM_MAX = () => parseInt(process.env.LEANFLOW_TEAM_MAX || '400000', 10);
function taskTokens(resp) {
  try {
    let r = resp; if (typeof r === 'string') { try { r = JSON.parse(r); } catch { return 0; } }
    if (!r || typeof r !== 'object') return 0;
    if (r.totalTokens) return r.totalTokens;
    const u = r.usage; if (!u) return 0;
    return (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  } catch { return 0; }
}
function readTeamLog(home) {
  try {
    return fs.readFileSync(path.join(home, 'team.log'), 'utf8').split('\n').filter(Boolean)
      .map(l => { const c = l.split('\t'); return { time: c[0], agent: c[1], tokens: +c[2] || 0 }; });
  } catch { return []; }
}
function logTask(home, ti, resp) {
  const agent = String((ti && ti.subagent_type) || 'general-purpose'), tokens = taskTokens(resp);
  try { fs.mkdirSync(home, { recursive: true }); fs.appendFileSync(path.join(home, 'team.log'), `${new Date().toISOString()}\t${agent}\t${tokens}\n`); } catch { }
  const set = settings(home);
  if ((set.mode !== 'auto' && set.mode !== 'always') || process.env.LEANFLOW_TEAM) return '';
  const recent = readTeamLog(home).filter(r => /(^|:)lf-/.test(r.agent) && r.tokens > 0).slice(-5);
  if (recent.length < 5 || !recent.every(r => r.tokens > TEAM_MAX())) return '';
  applyCommand({ mode: 'ask' }, { home });
  return `the last 5 team tasks each used over ${Math.round(TEAM_MAX() / 1000)}k tokens, so team mode was switched from ${set.mode} to ask. ` +
    'Tell the user in one line (they can turn it back on with /leanflow:team auto)';
}

// ---------- classifier ----------
const WORDS = {
  build: /\b(build|create|make|implement|add|develop|redesign|rebuild|refactor|migrate|set ?up|scaffold)\b/i,
  design: /\b(ui|ux|layout|screen|page|component|design|responsive|css|tailwind|style|styling|landing|dashboard|navbar|hero|card|theme)\b/i,
  motion: /\b(animat\w*|transition|motion|scroll effect|parallax|gsap|framer|keyframe|hover effect|micro-?interaction)\b/i,
  backend: /\b(api|endpoint|database|db|sql|schema|auth|login|server|backend|webhook|socket|supabase|firebase|prisma)\b/i,
  logic: /\b(feature|function|logic|state|hook|store|integration|algorithm|module)\b/i,
  bug: /\b(bug|error|exception|crash|broken|not working|doesn'?t work|fails?|failing|stack ?trace|undefined is not|typeerror|500)\b/i,
  question: /^\s*(what|why|how|when|where|which|who|explain|is|are|can|could|should|does|do)\b/i,
  small: /\b(typo|rename|small|tiny|quick|one line|minor|just)\b/i
};

function classify(prompt) {
  const p = String(prompt || ''), words = p.trim().split(/\s+/).filter(Boolean).length;
  const areas = [];
  if (WORDS.design.test(p) || /\[Image #\d+\]/.test(p)) areas.push('design');
  if (WORDS.motion.test(p)) areas.push('motion');
  if (WORDS.backend.test(p)) areas.push('backend');
  if (WORDS.logic.test(p)) areas.push('logic');
  const files = (p.match(/\b[\w./-]+\.(tsx?|jsx?|css|scss|html|py|go|rs|java|vue|svelte|json|md)\b/g) || []).length;
  if (WORDS.bug.test(p) && !WORDS.build.test(p)) return { route: 'bug', areas };
  if ((WORDS.question.test(p) && words < 40 && !WORDS.build.test(p)) || words < 6 || (WORDS.small.test(p) && words < 25)) return { route: 'solo', areas };
  if (!WORDS.build.test(p) && files < 3) return { route: 'solo', areas };
  if (areas.length >= 2 || files >= 3) return { route: 'full', areas };
  if (areas.length === 1) return { route: 'single', areas };
  return { route: words > 40 ? 'single' : 'solo', areas: areas.length ? areas : ['logic'] };
}

const AREA_AGENT = { design: 'lf-layout', motion: 'lf-animator', backend: 'lf-backend', logic: 'lf-coder' };

// Instruction for the main chat, or null when the task should stay solo.
function route(prompt, set, { ctx = 0, hard = 200000, soft = 150000 } = {}) {
  if (!set || set.mode === 'off') return null;
  let profile = set.profile;
  if (ctx >= hard) return null;                         // budget guard: very big chat → solo only
  if (ctx >= soft) profile = 'saver';
  const c = classify(prompt);
  const forced = set.mode === 'always' && c.route === 'solo' && !WORDS.question.test(prompt);
  if (c.route === 'solo' && !forced) return null;
  const m = a => `${a} (${modelFor(a, profile)})`;
  let plan;
  if (c.route === 'bug') plan = `bug route: ${m('lf-scout')} to locate → ${m('lf-debugger')} to fix → ${m('lf-tester')} to verify`;
  else if (c.route === 'single' || forced) {
    const a = AREA_AGENT[c.areas[0]] || 'lf-coder';
    plan = `single route: ${m(a)} for the work → ${m('lf-tester')} to verify`;
  } else {
    const builders = [...new Set(c.areas.map(a => AREA_AGENT[a]))].slice(0, 3).map(m).join(' ‖ ');
    plan = `full route: ${m('lf-scout')} → ${m('lf-architect')} (pieces + contracts)` +
      (c.areas.includes('design') ? ` → ${m('lf-designer')} only if this needs a new look` : '') +
      ` → build in parallel: ${builders} → ${m('lf-tester')} (failures → ${m('lf-debugger')}, max 2 loops) → ${m('lf-reviewer')} → ${m('lf-scribe')}`;
  }
  const ask = set.mode === 'ask' ? ' Propose this split in one line and wait for the user to say go.' :
    ' Post the split in one line (agent → files), then dispatch.';
  return `team ${plan}. Profile ${profile}: pass the shown model to each Agent call.${ask} Rules: each agent gets the brief, ` +
    'its exact files/lines and a ≤20-line task; one owner per file; max 3 agents at once; reports ≤15 lines; ' +
    'if the user says "solo", do it yourself';
}

module.exports = { MODES, PROFILES, MODELS, modelFor, settings, parseCommand, applyCommand, setClaudeMd, classify, route, MARK_START, MARK_END, logTask, readTeamLog, taskTokens };

// Terminal fallback: node hooks/team.js auto | off | profile saver | status
if (require.main === module) {
  const home = process.env.LEANFLOW_HOME || path.join(os.homedir(), '.leanflow');
  const cmd = parseCommand('[leanflow:team ' + process.argv.slice(2).join(' ') + ']');
  console.log(applyCommand(cmd, { home }).replace(/\. (Confirm|Tell) .*$/, '.'));
}
