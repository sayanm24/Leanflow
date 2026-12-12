#!/usr/bin/env node
// LEANFLOW A/B test: the same tasks on the same starting code, with LEANFLOW's hooks off and on.
// Measures tokens AND quality (hidden tests + a blind review score), so a saving that breaks the work shows up.
//
// Needs Claude Code (`claude`) on PATH with LEANFLOW installed. Each run works in a throwaway copy of ab/fixture
// and runs with --dangerously-skip-permissions there (so nothing waits for approval); your own projects are not touched.
//
// Usage:
//   node scripts/ab.js                       # all 5 tasks, 1 run each side
//   node scripts/ab.js --runs 3              # 3 runs per side (better: results vary run to run)
//   node scripts/ab.js --tasks fix-total,discount --model sonnet --no-review
// Output: a table here, plus ab-results/ab-<time>.md and .json. Exit code 1 if the quality gate fails.
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const RUNS = Math.max(1, parseInt(opt('--runs', '1'), 10));
const MODEL = opt('--model');
const CLAUDE = opt('--claude', 'claude');
const REVIEW = !args.includes('--no-review');
const TIMEOUT = parseInt(opt('--timeout', '900'), 10) * 1000;
const only = (opt('--tasks') || '').split(',').filter(Boolean);
const tasks = JSON.parse(fs.readFileSync(path.join(ROOT, 'ab', 'tasks.json'), 'utf8')).filter(t => !only.length || only.includes(t.id));

function sh(cmd, a, o = {}) { return spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...o }); }
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}
function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leanflow-ab-'));
  copyDir(path.join(ROOT, 'ab', 'fixture'), dir);
  const g = (...a) => sh('git', a, { cwd: dir });
  g('init', '-q'); g('add', '-A');
  g('-c', 'user.name=ab', '-c', 'user.email=ab@example.com', 'commit', '-qm', 'start');
  return dir;
}
function claude(prompt, cwd, env) {
  const a = ['-p', prompt, '--output-format', 'json', '--dangerously-skip-permissions'];
  if (MODEL) a.push('--model', MODEL);
  const r = sh(CLAUDE, a, { cwd, env, timeout: TIMEOUT });
  if (r.error) throw new Error(`could not run ${CLAUDE}: ${r.error.message}`);
  let j = {}; try { j = JSON.parse(r.stdout); } catch { j = { is_error: true, result: (r.stderr || r.stdout || '').slice(0, 500) }; }
  return j;
}
const tokensOf = u => u ? (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0) : 0;

// Quality 1: hidden check. Quality 2: blind review by a separate Claude run (LEANFLOW off, never told which side).
function check(task, dir) {
  if (task.check === 'nochange') return sh('git', ['status', '--porcelain'], { cwd: dir }).stdout.trim() === '';
  fs.copyFileSync(path.join(ROOT, 'ab', task.check), path.join(dir, 'test', '_ab_check.test.js'));
  return sh(process.execPath, ['--test'], { cwd: dir, timeout: 120000 }).status === 0;
}
function review(task, dir, answer, env) {
  if (!REVIEW) return null;
  const diff = sh('git', ['diff', 'HEAD', '--', '.', ':(exclude)test/_ab_check.test.js'], { cwd: dir }).stdout.slice(0, 40000);
  const untracked = sh('git', ['ls-files', '--others', '--exclude-standard'], { cwd: dir }).stdout.split('\n').filter(f => f && !f.includes('_ab_check'));
  const added = untracked.map(f => `--- new file ${f}\n` + fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 8000)).join('\n');
  const prompt = 'You are grading one attempt at a coding task. Be strict and consistent. Do not use tools.\n\n' +
    `TASK:\n${task.prompt}\n\nFINAL ANSWER FROM THE ATTEMPT:\n${String(answer || '').slice(0, 6000)}\n\nCODE CHANGES:\n${diff || '(none)'}\n${added}\n\n` +
    'Score 1-10 for correctness, completeness, code quality and following the task exactly (10 = what a senior engineer would ship). ' +
    'Reply with only JSON: {"score": <number>, "reason": "<one sentence>"}';
  const j = claude(prompt, os.tmpdir(), env);
  const m = String(j.result || '').match(/\{[\s\S]*\}/);
  try { const r = JSON.parse(m[0]); return { score: Number(r.score), reason: String(r.reason || '') }; } catch { return null; }
}

function runSide(task, side) {
  const dir = workspace();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'leanflow-ab-home-'));   // keeps test chats out of your own stats
  const env = { ...process.env, LEANFLOW_HOME: home };
  if (side === 'off') env.LEANFLOW_DISABLE = '1';
  const t0 = Date.now();
  const j = claude(task.prompt, dir, env);
  const secs = (Date.now() - t0) / 1000;
  const pass = check(task, dir);
  const rev = review(task, dir, j.result, { ...process.env, LEANFLOW_DISABLE: '1', LEANFLOW_HOME: home });
  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(home, { recursive: true, force: true });
  return { task: task.id, side, tokens: tokensOf(j.usage), turns: j.num_turns || 0, cost: j.total_cost_usd || 0, secs, pass, score: rev ? rev.score : null, reason: rev ? rev.reason : '', error: !!j.is_error };
}

const results = [];
for (const task of tasks) for (let r = 0; r < RUNS; r++) {
  for (const side of r % 2 ? ['on', 'off'] : ['off', 'on']) {             // alternate order so caching doesn't favour one side
    process.stderr.write(`${task.id} run ${r + 1}/${RUNS}, LEANFLOW ${side}... `);
    try { const x = runSide(task, side); results.push(x); process.stderr.write(`${Math.round(x.tokens / 1000)}k tokens, check ${x.pass ? 'pass' : 'FAIL'}${x.score != null ? ', review ' + x.score : ''}\n`); }
    catch (e) { process.stderr.write(e.message + '\n'); process.exit(2); }
  }
}

const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const k = n => isNaN(n) ? '—' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.round(n / 1000) + 'k';
const pct = (a, b) => isNaN(a) || !a ? '—' : `${b > a ? '+' : ''}${Math.round((b / a - 1) * 100)}%`;
const sideOf = (id, side) => results.filter(x => (id === '*' || x.task === id) && x.side === side);
const row = id => {
  const off = sideOf(id, 'off'), on = sideOf(id, 'on');
  const tOff = avg(off.map(x => x.tokens)), tOn = avg(on.map(x => x.tokens));
  const sc = xs => { const s = xs.filter(x => x.score != null).map(x => x.score); return s.length ? avg(s).toFixed(1) : '—'; };
  const ps = xs => `${xs.filter(x => x.pass).length}/${xs.length}`;
  return `| ${id === '*' ? '**All tasks**' : id} | ${k(tOff)} | ${k(tOn)} | ${pct(tOff, tOn)} | ${avg(off.map(x => x.turns)).toFixed(0)} / ${avg(on.map(x => x.turns)).toFixed(0)} | ${ps(off)} / ${ps(on)} | ${sc(off)} / ${sc(on)} |`;
};
const offAll = sideOf('*', 'off'), onAll = sideOf('*', 'on');
const passOff = offAll.filter(x => x.pass).length, passOn = onAll.filter(x => x.pass).length;
const sOff = avg(offAll.filter(x => x.score != null).map(x => x.score)), sOn = avg(onAll.filter(x => x.score != null).map(x => x.score));
const fails = [];
if (passOn < passOff) fails.push(`fewer hidden checks passed with LEANFLOW on (${passOn} vs ${passOff})`);
if (!isNaN(sOff) && !isNaN(sOn) && sOn < sOff - 0.5) fails.push(`review score dropped by more than 0.5 (${sOn.toFixed(1)} vs ${sOff.toFixed(1)})`);
if (onAll.some(x => x.error) || offAll.some(x => x.error)) fails.push('some runs ended in an error (see the .json file)');

const md = [
  `# LEANFLOW A/B — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
  `${tasks.length} tasks × ${RUNS} run(s) per side${MODEL ? ', model ' + MODEL : ''}. Same starting code each time. "off" = LEANFLOW hooks disabled.`, '',
  '| Task | Tokens off | Tokens on | Change | Turns off / on | Hidden check off / on | Review score off / on |', '|---|---|---|---|---|---|---|',
  ...tasks.map(t => row(t.id)), row('*'), '',
  `Cost: $${offAll.reduce((a, x) => a + x.cost, 0).toFixed(2)} off vs $${onAll.reduce((a, x) => a + x.cost, 0).toFixed(2)} on.`,
  `Quality gate: ${fails.length ? 'FAILED — ' + fails.join('; ') : 'passed (LEANFLOW on kept every check and the review score)'}.`, '',
  'Limits: one fixture project; results vary between runs, so use --runs 3 or more before publishing. "off" disables the hooks only: the LEANFLOW skill can still be loaded, so uninstall it for a fully clean baseline.'
].join('\n');
console.log('\n' + md);
const outDir = path.join(process.cwd(), 'ab-results'); fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
fs.writeFileSync(path.join(outDir, `ab-${stamp}.md`), md + '\n');
fs.writeFileSync(path.join(outDir, `ab-${stamp}.json`), JSON.stringify({ model: MODEL || null, runs: RUNS, results }, null, 2));
process.exit(fails.length ? 1 : 0);
