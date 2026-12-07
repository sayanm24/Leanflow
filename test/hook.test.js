// Run: node --test test/hook.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

const HOOK = path.join(__dirname, '..', 'hooks', 'leanflow-hook.js');
process.env.LEANFLOW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-home-'));
process.env.LEANFLOW_CLAUDE_MD = path.join(process.env.LEANFLOW_HOME, 'CLAUDE.md');
delete process.env.LEANFLOW_TEAM; delete process.env.LEANFLOW_STRICT;
const run = (mode, input, env = {}, host = 'claude') => {
  const r = spawnSync(process.execPath, [HOOK, mode, host], { input: typeof input === 'string' ? input : JSON.stringify(input), env: { ...process.env, ...env } });
  assert.strictEqual(r.status, 0, 'hook must always exit 0');
  const out = r.stdout.toString();
  return out ? JSON.parse(out) : null;
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lf-'));
const sid = () => 'test-' + Math.random().toString(36).slice(2);

test('session start injects the project brief', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'PROJECT_BRIEF.md'), '# Demo — Brief\n');
  const o = run('session-start', { session_id: sid(), cwd: dir, source: 'startup' });
  assert.match(o.hookSpecificOutput.additionalContext, /Demo — Brief/);
});

test('session start suggests a brief when missing', () => {
  const o = run('session-start', { session_id: sid(), cwd: tmp(), source: 'startup' });
  assert.match(o.hookSpecificOutput.additionalContext, /No PROJECT_BRIEF\.md/);
});

test('oversized brief is flagged', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'PROJECT_BRIEF.md'), 'x\n'.repeat(80));
  const o = run('session-start', { session_id: sid(), cwd: dir });
  assert.match(o.hookSpecificOutput.additionalContext, /budget 60/);
});

test('re-read guard: allow, deny, escape hatch, allow after change', () => {
  const dir = tmp(), f = path.join(dir, 'a.txt'), s = sid(); fs.writeFileSync(f, 'one');
  const input = { session_id: s, tool_input: { file_path: f } };
  assert.strictEqual(run('pre-read', input), null);
  assert.strictEqual(run('pre-read', input).hookSpecificOutput.permissionDecision, 'deny');
  assert.strictEqual(run('pre-read', input), null);           // second identical try allowed
  fs.writeFileSync(f, 'two'); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
  assert.strictEqual(run('pre-read', input), null);           // changed file allowed
});

test('different ranges of the same file are separate reads', () => {
  const dir = tmp(), f = path.join(dir, 'b.txt'), s = sid(); fs.writeFileSync(f, 'x');
  run('pre-read', { session_id: s, tool_input: { file_path: f, offset: 1, limit: 10 } });
  assert.strictEqual(run('pre-read', { session_id: s, tool_input: { file_path: f, offset: 50, limit: 10 } }), null);
});

test('new session resets read tracking', () => {
  const dir = tmp(), f = path.join(dir, 'c.txt'), s = sid(); fs.writeFileSync(f, 'x');
  const input = { session_id: s, tool_input: { file_path: f } };
  run('pre-read', input);
  run('session-start', { session_id: s, cwd: dir, source: 'compact' });
  assert.strictEqual(run('pre-read', input), null);
});

test('handoff nudge fires at the message limit', () => {
  const s = sid(); let o;
  for (let i = 0; i < 5; i++) o = run('prompt', { session_id: s }, { LEANFLOW_MSG_LIMIT: '5' });
  assert.match(o.hookSpecificOutput.additionalContext, /reached 5 messages/);
});

test('bad input never blocks', () => {
  assert.strictEqual(run('pre-read', '{not json'), null);
});

// ---------- Codex ----------
const runC = (mode, input) => run(mode, input, {}, 'codex');

test('codex: shell read guard on cat, allows repeat, allows after change', () => {
  const dir = tmp(), f = path.join(dir, 'main.ts'), s = sid(); fs.writeFileSync(f, 'one');
  const input = { session_id: s, cwd: dir, tool_name: 'Bash', tool_input: { command: 'cat main.ts' } };
  assert.strictEqual(runC('pre-bash', input), null);
  assert.strictEqual(runC('pre-bash', input).hookSpecificOutput.permissionDecision, 'deny');
  assert.strictEqual(runC('pre-bash', input), null);
  fs.writeFileSync(f, 'two'); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
  assert.strictEqual(runC('pre-bash', input), null);
});

test('codex: bash -lc array form and sed -n ranges', () => {
  const dir = tmp(), f = path.join(dir, 'a.rs'), s = sid(); fs.writeFileSync(f, 'x');
  const i1 = { session_id: s, cwd: dir, tool_input: { command: ['bash', '-lc', "sed -n '1,40p' a.rs"] } };
  runC('pre-bash', i1);
  assert.strictEqual(runC('pre-bash', i1).hookSpecificOutput.permissionDecision, 'deny');
  const i2 = { session_id: s, cwd: dir, tool_input: { command: ['bash', '-lc', "sed -n '41,80p' a.rs"] } };
  assert.strictEqual(runC('pre-bash', i2), null);               // different range = new read
});

test('codex: non-read and complex commands are never blocked', () => {
  const dir = tmp(), s = sid(); fs.writeFileSync(path.join(dir, 'f.txt'), 'x');
  for (const command of ['npm test', 'cat f.txt | grep x', 'sed -i s/x/y/ f.txt', 'tail -f f.txt', 'cat missing.txt'])
    for (let k = 0; k < 2; k++) assert.strictEqual(runC('pre-bash', { session_id: s, cwd: dir, tool_input: { command } }), null, command);
});

test('codex: reset after compaction forgets reads', () => {
  const dir = tmp(), s = sid(); fs.writeFileSync(path.join(dir, 'g.txt'), 'x');
  const input = { session_id: s, cwd: dir, tool_input: { command: 'cat g.txt' } };
  runC('pre-bash', input); runC('reset', { session_id: s });
  assert.strictEqual(runC('pre-bash', input), null);
});

test('codex: installer is idempotent and keeps user hooks', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.codex'));
  fs.writeFileSync(path.join(dir, '.codex', 'hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# My rules\n');
  const inst = path.join(__dirname, '..', 'codex', 'install.js');
  for (let k = 0; k < 2; k++) assert.strictEqual(spawnSync(process.execPath, [inst, dir]).status, 0);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, '.codex', 'hooks.json'), 'utf8'));
  assert.strictEqual(cfg.hooks.Stop.length, 1);
  assert.strictEqual(cfg.hooks.PreToolUse.length, 1);
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /# My rules/);
  assert.strictEqual(agents.split('LEANFLOW:start').length - 1, 1);
  assert.ok(fs.existsSync(path.join(dir, '.agents', 'skills', 'leanflow', 'SKILL.md')));
});

test('codex: --global installs into CODEX_HOME, idempotent, keeps user files', () => {
  const home = tmp();
  fs.writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  fs.writeFileSync(path.join(home, 'AGENTS.md'), '# Global rules\n');
  const inst = path.join(__dirname, '..', 'codex', 'install.js');
  for (let k = 0; k < 2; k++) assert.strictEqual(spawnSync(process.execPath, [inst, '--global'], { env: { ...process.env, CODEX_HOME: home } }).status, 0);
  const cfg = JSON.parse(fs.readFileSync(path.join(home, 'hooks.json'), 'utf8'));
  assert.strictEqual(cfg.hooks.Stop.length, 1);
  assert.strictEqual(cfg.hooks.SessionStart.length, 1);
  assert.match(JSON.stringify(cfg), /leanflow\/leanflow-hook\.js/);
  assert.ok(fs.existsSync(path.join(home, 'leanflow', 'leanflow-hook.js')));
  const agents = fs.readFileSync(path.join(home, 'AGENTS.md'), 'utf8');
  assert.match(agents, /# Global rules/);
  assert.strictEqual(agents.split('LEANFLOW:start').length - 1, 1);
  assert.ok(!fs.existsSync(path.join(home, '.agents')));
});

// Context-size checks (v4.3.1)
const transcript = tokens => {
  const p = path.join(tmp(), 't.jsonl');
  fs.writeFileSync(p, JSON.stringify({ type: 'user' }) + '\n' +
    JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10, cache_creation_input_tokens: 0 } } }) + '\n');
  return p;
};

test('small context: no nudge', () => {
  assert.strictEqual(run('prompt', { session_id: sid(), transcript_path: transcript(50000) }), null);
});

test('large context: compact nudge', () => {
  const o = run('prompt', { session_id: sid(), transcript_path: transcript(180000) });
  assert.match(o.hookSpecificOutput.additionalContext, /~180k tokens[\s\S]*Checkpoint now/);
});

test('blocking is on by default past the hard limit; LEANFLOW_STRICT=0 turns it off', () => {
  assert.strictEqual(run('prompt', { session_id: sid(), transcript_path: transcript(300000) }).decision, 'block');
  assert.ok(!run('prompt', { session_id: sid(), transcript_path: transcript(190000) }).decision);
  assert.ok(!run('prompt', { session_id: sid(), transcript_path: transcript(300000) }, { LEANFLOW_STRICT: '0' }).decision);
});

test('after compaction, old usage is ignored', () => {
  const id = sid(), t = transcript(300000);
  run('session-start', { session_id: id, cwd: tmp(), source: 'compact', transcript_path: t });
  assert.strictEqual(run('prompt', { session_id: id, transcript_path: t }, { LEANFLOW_STRICT: '1' }), null);
});

test('missing transcript never blocks', () => {
  assert.strictEqual(run('prompt', { session_id: sid(), transcript_path: '/nope.jsonl' }, { LEANFLOW_STRICT: '1' }), null);
});

// v4.3.2
test('claude code: Bash cat repeat is guarded via hooks.json entry', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hooks', 'hooks.json')));
  assert.ok(hooks.hooks.PreToolUse.some(h => h.matcher === 'Bash' && /pre-bash/.test(h.hooks[0].command)));
  const dir = tmp(), f = path.join(dir, 'a.txt'); fs.writeFileSync(f, 'hi');
  const id = sid(), inp = { session_id: id, cwd: dir, tool_name: 'Bash', tool_input: { command: 'cat a.txt' } };
  assert.strictEqual(run('pre-bash', inp), null);
  assert.strictEqual(run('pre-bash', inp).hookSpecificOutput.permissionDecision, 'deny');
});

test('brief over 6000 chars: warned, not silently cut', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'PROJECT_BRIEF.md'), 'y'.repeat(8000));
  const c = run('session-start', { session_id: sid(), cwd: dir }).hookSpecificOutput.additionalContext;
  assert.match(c, /8000 characters.*25% is cut off/);
  assert.match(c, /brief cut here/);
});

test('resumed big chat: suggest /compact; small resume: no note', () => {
  const big = run('session-start', { session_id: sid(), cwd: tmp(), source: 'resume', transcript_path: transcript(394000) });
  assert.match(big.hookSpecificOutput.additionalContext, /~394k tokens.*\/compact/);
  const small = run('session-start', { session_id: sid(), cwd: tmp(), source: 'resume', transcript_path: transcript(40000) });
  assert.doesNotMatch(small.hookSpecificOutput.additionalContext, /resumed chat/);
});

test('large command output is flagged, small is not', () => {
  const big = run('post-tool', { session_id: sid(), tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_response: { stdout: 'x'.repeat(9000), stderr: '' } });
  assert.match(big.hookSpecificOutput.additionalContext, /~9k characters/);
  assert.strictEqual(run('post-tool', { session_id: sid(), tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: { stdout: 'ok' } }), null);
});

test('subagent nudge is gone (replaced by team routing)', () => {
  const s0 = sid(), dir = tmp();
  run('prompt', { session_id: s0 });
  for (let i = 0; i < 4; i++) {
    const o = run('post-tool', { session_id: s0, cwd: dir, tool_name: 'Read', tool_input: { file_path: 'x' + i }, tool_response: 'ok' });
    assert.ok(!o || !/subagent/.test(JSON.stringify(o)));
  }
});

// ---------- v4.4: automatic size control ----------
const ctxOf = o => o && o.hookSpecificOutput && o.hookSpecificOutput.additionalContext;

test('checkpoint at ~120k, only once per chat', () => {
  const s0 = sid(), t = transcript(130000);
  assert.match(ctxOf(run('prompt', { session_id: s0, transcript_path: t })), /Checkpoint now: update PROJECT_BRIEF\.md/);
  assert.doesNotMatch(ctxOf(run('prompt', { session_id: s0, transcript_path: t })) || '', /Checkpoint/);
});

test('hard block: resend goes through, blocks again after +50k, /compact re-arms', () => {
  const s0 = sid();
  assert.strictEqual(run('prompt', { session_id: s0, transcript_path: transcript(210000) }).decision, 'block');
  assert.notStrictEqual((run('prompt', { session_id: s0, transcript_path: transcript(215000) }) || {}).decision, 'block');
  assert.strictEqual(run('prompt', { session_id: s0, transcript_path: transcript(265000) }).decision, 'block');
});

test('resume guard: big resumed chat blocks the first prompt once', () => {
  const s0 = sid(), t = transcript(180000);
  run('session-start', { session_id: s0, cwd: tmp(), source: 'resume', transcript_path: t });
  const d = run('prompt', { session_id: s0, transcript_path: t });
  assert.strictEqual(d.decision, 'block'); assert.match(d.reason, /resumed chat is ~180k/);
  assert.notStrictEqual((run('prompt', { session_id: s0, transcript_path: t }) || {}).decision, 'block');
});

test('session start logs the session for the benchmark', () => {
  const s0 = sid(); run('session-start', { session_id: s0, cwd: tmp() });
  assert.match(fs.readFileSync(path.join(process.env.LEANFLOW_HOME, 'sessions.log'), 'utf8'), new RegExp(s0));
});

test('hooks.json wires PreCompact to reset', () => {
  const h = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hooks', 'hooks.json'), 'utf8')).hooks;
  assert.match(JSON.stringify(h.PreCompact), /leanflow-hook\.js\\?" reset/);
});

// ---------- v4.4: opt-in output offload ----------
const bashOk = spawnSync('bash', ['-c', 'echo ok']).status === 0;

test('offload is off by default', () => {
  assert.strictEqual(run('pre-bash', { session_id: sid(), cwd: tmp(), tool_input: { command: 'npm test' } }), null);
});

test('offload wraps normal commands, never asks to auto-allow, skips dev servers and cd', () => {
  const dir = tmp(), env = { LEANFLOW_OFFLOAD: '1' };
  const o = run('pre-bash', { session_id: sid(), cwd: dir, tool_input: { command: 'npm test', description: 'x' } }, env);
  const h = o.hookSpecificOutput;
  assert.strictEqual(h.permissionDecision, undefined, 'normal permission prompt still applies');
  assert.match(h.updatedInput.command, /LEANFLOW_WRAP\n\{\nnpm test\n\}/);
  assert.strictEqual(h.updatedInput.description, 'x');
  for (const command of ['npm run dev', 'cd src', 'tail -f log.txt', 'node server.js &', 'echo hi > out.txt'])
    assert.strictEqual(run('pre-bash', { session_id: sid(), cwd: dir, tool_input: { command } }, env), null, command);
  assert.strictEqual(run('pre-bash', { session_id: sid(), cwd: dir, tool_input: { command: 'npm test', run_in_background: true } }, env), null);
});

test('offload end to end: big output saved + summary, small output passes through, exit code kept', { skip: !bashOk }, () => {
  const dir = tmp(), env = { LEANFLOW_OFFLOAD: '1' };
  const wrap = command => run('pre-bash', { session_id: sid(), cwd: dir, tool_input: { command } }, env).hookSpecificOutput.updatedInput.command;
  const big = spawnSync('bash', ['-c', wrap('for i in $(seq 1 400); do echo "line $i xxxxxxxxxxxxxxxxxxxx"; done; echo "ERROR: auth failed"; exit 3')], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(big.status, 3);
  assert.match(big.stdout, /LEANFLOW saved the full output \(402 lines/);
  assert.match(big.stdout, /ERROR: auth failed/);
  assert.ok(big.stdout.length < 3000);
  const saved = fs.readdirSync(path.join(dir, '.leanflow', 'out'));
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dir, '.leanflow', '.gitignore'), 'utf8'), '*\n');
  const small = spawnSync('bash', ['-c', wrap('echo hello # comment')], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(small.stdout, 'hello\n'); assert.strictEqual(small.status, 0);
  assert.strictEqual(fs.readdirSync(path.join(dir, '.leanflow', 'out')).length, 1, 'small output file removed');
});

// ---------- v4.4: team ----------
const T = require('../hooks/team.js');

test('classifier routes', () => {
  assert.strictEqual(T.classify('what does this function do?').route, 'solo');
  assert.strictEqual(T.classify('fix the typo in the header').route, 'solo');
  assert.strictEqual(T.classify('the login page is broken, TypeError on submit').route, 'bug');
  assert.strictEqual(T.classify('build a settings page with a responsive layout and tabs for each section').route, 'single');
  const full = T.classify('Build the Fandom Fest card in EUTOPIA style with stage-light animation and live chat over a socket API');
  assert.strictEqual(full.route, 'full'); assert.deepStrictEqual(full.areas.sort(), ['backend', 'design', 'motion']);
});

test('team off by default: no routing', () => {
  const o = run('prompt', { session_id: sid(), prompt: 'Build the landing page with hero animation and a signup API endpoint' });
  assert.ok(!o || !/team/.test(ctxOf(o) || ''));
});

test('/leanflow:team auto saves settings and writes the CLAUDE.md standing request; off removes it', () => {
  const md = process.env.LEANFLOW_CLAUDE_MD;
  fs.writeFileSync(md, '# My rules\n- be brief\n');
  assert.match(ctxOf(run('prompt', { session_id: sid(), prompt: '/leanflow:team auto' })), /mode auto, profile balanced/);
  const text = fs.readFileSync(md, 'utf8');
  assert.match(text, /# My rules\n- be brief/); assert.match(text, /standing request to use these subagents/);
  run('prompt', { session_id: sid(), prompt: '/leanflow:team auto' });
  assert.strictEqual(fs.readFileSync(md, 'utf8').match(/leanflow-team:start/g).length, 1, 'idempotent');
  const r = ctxOf(run('prompt', { session_id: sid(), prompt: 'Build the Fandom Fest card with stage-light animation and a live chat socket API' }));
  assert.match(r, /full route: lf-scout \(haiku\)/); assert.match(r, /lf-animator \(opus\)/); assert.match(r, /lf-layout \(sonnet\)/);
  assert.doesNotMatch(ctxOf(run('prompt', { session_id: sid(), prompt: 'why is the sky blue?' })) || '', /route/);
  run('prompt', { session_id: sid(), prompt: '[leanflow:team profile saver]' });
  assert.match(ctxOf(run('prompt', { session_id: sid(), prompt: 'Build the Fandom Fest card with stage-light animation and a live chat socket API' })), /lf-animator \(sonnet\)/);
  run('prompt', { session_id: sid(), prompt: '/leanflow:team off' });
  assert.strictEqual(fs.readFileSync(md, 'utf8'), '# My rules\n- be brief\n');
  run('prompt', { session_id: sid(), prompt: '/leanflow:team profile balanced' });
});

test('team: bad command explains usage; ask mode waits for go; budget guard', () => {
  assert.match(ctxOf(run('prompt', { session_id: sid(), prompt: '/leanflow:team banana' })), /use \/leanflow:team/);
  const set = { mode: 'ask', profile: 'balanced' };
  assert.match(T.route('the checkout API returns 500 errors when the cart is empty', set), /bug route[\s\S]*wait for the user to say go/);
  assert.match(T.route('Build the dashboard page with charts and an analytics API', set, { ctx: 160000 }), /Profile saver/);
  assert.strictEqual(T.route('Build the dashboard page with charts and an analytics API', set, { ctx: 210000 }), null);
});

test('agents: 11 files, pinned 5.5 models matching the balanced profile', () => {
  const dir = path.join(__dirname, '..', 'agents'), files = fs.readdirSync(dir);
  assert.strictEqual(files.length, 11);
  const ids = { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' };
  for (const f of files) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8'), name = f.replace('.md', '');
    assert.match(t, new RegExp(`^---\\nname: ${name}\\n`), f);
    assert.match(t, new RegExp(`\\nmodel: ${ids[T.MODELS.balanced[name]]}\\n`), f);
    assert.match(t, /STATUS: done \| partly \| blocked/, f + ' uses the report format');
  }
});

// ---------- v4.4: benchmark ----------
test('bench.js: on vs off and date splits from Claude Code logs', () => {
  const root = tmp(), proj = path.join(root, '-home-me-eutopia'); fs.mkdirSync(proj, { recursive: true });
  const log = (id, day, ctxs) => fs.writeFileSync(path.join(proj, id + '.jsonl'), ctxs.flatMap((c, i) => [
    { type: 'user', sessionId: id, timestamp: `2026-12-0${day}T10:0${i}:00Z`, message: { role: 'user', content: 'do it' } },
    { type: 'assistant', sessionId: id, timestamp: `2026-12-0${day}T10:0${i}:30Z`, message: { id: id + i, content: [], usage: { input_tokens: 10, cache_read_input_tokens: c - 10, output_tokens: 100 } } },
    { type: 'user', sessionId: id, timestamp: `2026-12-0${day}T10:0${i}:40Z`, message: { role: 'user', content: [{ type: 'tool_result', content: 'x' }] } }
  ]).map(JSON.stringify).join('\n'));
  log('off1', 1, [300000, 400000]); log('on1', 5, [50000, 70000]);
  const home = tmp(); fs.writeFileSync(path.join(home, 'sessions.log'), 'on1\t2026-12-05\tclaude\n');
  const bench = a => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'bench.js'), '--dir', root, ...a], { encoding: 'utf8', env: { ...process.env, LEANFLOW_HOME: home } });
  const j = JSON.parse(bench(['--json']).stdout);
  assert.strictEqual(j['LEANFLOW off'].avgContext, 350000); assert.strictEqual(j['LEANFLOW on'].avgContext, 60000);
  assert.strictEqual(j['LEANFLOW on'].messages, 2, 'tool results are not counted as messages');
  assert.strictEqual(j['LEANFLOW on'].tokensPerMessage, 60100);
  const s = JSON.parse(bench(['--json', '--split', '2026-12-03']).stdout);
  assert.deepStrictEqual(Object.keys(s).sort(), ['before', 'from 2026-12-03']);
  assert.match(bench([]).stdout, /Tokens per message: 350k → 60k \(-83%\)/);
});

test('team: plain /team only for our words; terminal fallback works', () => {
  assert.strictEqual(T.parseCommand('/team standup notes please'), null);
  assert.deepStrictEqual(T.parseCommand('/team ask'), { mode: 'ask' });
  const home = tmp();
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'hooks', 'team.js'), 'profile', 'quality'], { encoding: 'utf8', env: { ...process.env, LEANFLOW_HOME: home } });
  assert.match(r.stdout, /profile quality/);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')).profile, 'quality');
});
