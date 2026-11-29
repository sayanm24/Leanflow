#!/usr/bin/env node
// Installs LEANFLOW for Cursor into a project.
// Usage: node cursor/install.js [project-dir]      (default: current directory)
// Safe to run again: it updates its own files and never overwrites yours.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const target = path.resolve(process.argv[2] || process.cwd());
if (!fs.existsSync(target)) { console.error('Folder not found: ' + target); process.exit(1); }
const log = m => console.log('  ' + m);
console.log(`Installing LEANFLOW for Cursor into ${target}`);

// 1. Hook script inside .cursor (project hooks run from the project root, so paths stay relative)
const hookDir = path.join(target, '.cursor', 'leanflow');
fs.mkdirSync(hookDir, { recursive: true });
fs.copyFileSync(path.join(root, 'hooks', 'leanflow-hook.js'), path.join(hookDir, 'leanflow-hook.js'));
log('hook script  -> .cursor/leanflow/leanflow-hook.js');

// 2. Merge hooks into .cursor/hooks.json (replaces only earlier LEANFLOW entries)
const hooksFile = path.join(target, '.cursor', 'hooks.json');
let cfg = { version: 1, hooks: {} };
if (fs.existsSync(hooksFile)) {
  try { cfg = JSON.parse(fs.readFileSync(hooksFile, 'utf8')); } catch { console.error('Could not parse existing .cursor/hooks.json; fix it and re-run.'); process.exit(1); }
  cfg.version = cfg.version || 1; cfg.hooks = cfg.hooks || {};
}
const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.template.json'), 'utf8'));
for (const [event, list] of Object.entries(tpl.hooks)) {
  const kept = (cfg.hooks[event] || []).filter(h => !String(h.command || '').includes('leanflow-hook.js'));
  cfg.hooks[event] = [...kept, ...list];
}
fs.writeFileSync(hooksFile, JSON.stringify(cfg, null, 2) + '\n');
log('hooks        -> .cursor/hooks.json');

// 3. Always-on rules as a Cursor project rule (LEANFLOW owns this file)
const rules = fs.readFileSync(path.join(root, 'templates', 'AGENTS.md'), 'utf8').split('\n').filter(l => !l.startsWith('Copy this')).join('\n').trim();
fs.mkdirSync(path.join(target, '.cursor', 'rules'), { recursive: true });
fs.writeFileSync(path.join(target, '.cursor', 'rules', 'leanflow.mdc'),
  `---\ndescription: LEANFLOW token-saving rules\nalwaysApply: true\n---\n${rules}\n`);
log('rules        -> .cursor/rules/leanflow.mdc');

console.log('\nDone. Restart Cursor (or reload the window) so it picks up the hooks; check them in Settings > Hooks.');
