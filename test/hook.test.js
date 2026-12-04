// Run: node --test test/hook.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

const HOOK = path.join(__dirname, '..', 'hooks', 'leanflow-hook.js');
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
  assert.match(o.hookSpecificOutput.additionalContext, /~180k tokens.*subagent/);
});

test('strict mode blocks only past the hard limit', () => {
  const o = run('prompt', { session_id: sid(), transcript_path: transcript(300000) }, { LEANFLOW_STRICT: '1' });
  assert.strictEqual(o.decision, 'block');
  const soft = run('prompt', { session_id: sid(), transcript_path: transcript(200000) }, { LEANFLOW_STRICT: '1' });
  assert.ok(!soft.decision);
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

test('3rd file read in one turn nudges a subagent, once; resets next turn; skipped inside subagents', () => {
  const id = sid(), rd = { session_id: id, tool_name: 'Read', tool_input: { file_path: '/x' } };
  run('prompt', { session_id: id });
  assert.strictEqual(run('post-tool', rd), null);
  assert.strictEqual(run('post-tool', rd), null);
  assert.match(run('post-tool', rd).hookSpecificOutput.additionalContext, /subagent/);
  assert.strictEqual(run('post-tool', rd), null);
  run('prompt', { session_id: id });
  assert.strictEqual(run('post-tool', rd), null);
  const sub = sid(); run('prompt', { session_id: sub });
  for (let i = 0; i < 4; i++) assert.strictEqual(run('post-tool', { ...rd, session_id: sub, agent_id: 'a1' }), null);
});
