// Run: node --test test/hook.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

const HOOK = path.join(__dirname, '..', 'hooks', 'leanflow-hook.js');
const run = (mode, input, env = {}) => {
  const r = spawnSync(process.execPath, [HOOK, mode], { input: typeof input === 'string' ? input : JSON.stringify(input), env: { ...process.env, ...env } });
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
