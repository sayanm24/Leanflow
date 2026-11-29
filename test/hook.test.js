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

// ---------- Cursor ----------
const runK = (mode, input) => run(mode, input, {}, 'cursor');

test('cursor: session start returns additional_context', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'PROJECT_BRIEF.md'), '# Cur — Brief\n');
  const o = runK('session-start', { conversation_id: sid(), session_id: 'x', workspace_roots: [dir] });
  assert.match(o.additional_context, /Cur — Brief/);
});

test('cursor: permission hooks always answer with JSON (empty output would block)', () => {
  const dir = tmp(), s = sid(); fs.writeFileSync(path.join(dir, 'r.txt'), 'x');
  const input = { conversation_id: s, workspace_roots: [dir], file_path: 'r.txt' };
  assert.deepStrictEqual(runK('pre-read', input), { permission: 'allow' });
  const d = runK('pre-read', input);
  assert.strictEqual(d.permission, 'deny'); assert.match(d.agent_message, /already read/);
  assert.deepStrictEqual(runK('pre-read', input), { permission: 'allow' });     // escape hatch
  assert.deepStrictEqual(runK('pre-read', '{bad'), { permission: 'allow' });
  assert.deepStrictEqual(runK('pre-bash', { conversation_id: s, cwd: dir, command: 'npm test' }), { permission: 'allow' });
});

test('cursor: shell read guard and compaction reset', () => {
  const dir = tmp(), s = sid(); fs.writeFileSync(path.join(dir, 'm.py'), 'x');
  const input = { conversation_id: s, cwd: dir, command: 'cat m.py' };
  runK('pre-bash', input);
  assert.strictEqual(runK('pre-bash', input).permission, 'deny');
  runK('pre-bash', input); runK('reset', { conversation_id: s });
  assert.deepStrictEqual(runK('pre-bash', input), { permission: 'allow' });
});

test('cursor: prompt continues and nudges the user at the limit', () => {
  const s = sid(); let o;
  for (let i = 0; i < 5; i++) o = run('prompt', { conversation_id: s }, { LEANFLOW_MSG_LIMIT: '5' }, 'cursor');
  assert.strictEqual(o.continue, true); assert.match(o.user_message, /reached 5 messages/);
});

test('cursor: installer is idempotent and keeps user hooks', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.cursor'));
  fs.writeFileSync(path.join(dir, '.cursor', 'hooks.json'), JSON.stringify({ version: 1, hooks: { afterFileEdit: [{ command: 'echo mine' }], beforeReadFile: [{ command: 'echo guard' }] } }));
  const inst = path.join(__dirname, '..', 'cursor', 'install.js');
  for (let k = 0; k < 2; k++) assert.strictEqual(spawnSync(process.execPath, [inst, dir]).status, 0);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, '.cursor', 'hooks.json'), 'utf8'));
  assert.strictEqual(cfg.version, 1);
  assert.strictEqual(cfg.hooks.afterFileEdit.length, 1);
  assert.strictEqual(cfg.hooks.beforeReadFile.length, 2);
  assert.match(fs.readFileSync(path.join(dir, '.cursor', 'rules', 'leanflow.mdc'), 'utf8'), /alwaysApply: true/);
});
