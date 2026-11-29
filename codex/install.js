#!/usr/bin/env node
// Installs LEANFLOW for Codex CLI into a project.
// Usage: node codex/install.js [project-dir]      (default: current directory)
// Safe to run again: it updates its own files and never overwrites yours.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const target = path.resolve(process.argv[2] || process.cwd());
if (!fs.existsSync(target)) { console.error('Folder not found: ' + target); process.exit(1); }
const log = m => console.log('  ' + m);
console.log(`Installing LEANFLOW for Codex into ${target}`);

// 1. Hook script, kept inside the project's .codex folder
const hookDir = path.join(target, '.codex', 'leanflow');
fs.mkdirSync(hookDir, { recursive: true });
const hookPath = path.join(hookDir, 'leanflow-hook.js');
fs.copyFileSync(path.join(root, 'hooks', 'leanflow-hook.js'), hookPath);
log('hook script  -> .codex/leanflow/leanflow-hook.js');

// 2. Merge hooks into .codex/hooks.json (replaces only earlier LEANFLOW entries)
const hooksFile = path.join(target, '.codex', 'hooks.json');
let cfg = { hooks: {} };
if (fs.existsSync(hooksFile)) {
  try { cfg = JSON.parse(fs.readFileSync(hooksFile, 'utf8')); } catch { console.error('Could not parse existing .codex/hooks.json; fix it and re-run.'); process.exit(1); }
  cfg.hooks = cfg.hooks || {};
}
const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.template.json'), 'utf8')
  .replace(/__HOOK__/g, hookPath.replace(/\\/g, '/')));
for (const [event, groups] of Object.entries(tpl.hooks)) {
  const kept = (cfg.hooks[event] || []).filter(g => !JSON.stringify(g).includes('leanflow-hook.js'));
  cfg.hooks[event] = [...kept, ...groups];
}
fs.writeFileSync(hooksFile, JSON.stringify(cfg, null, 2) + '\n');
log('hooks        -> .codex/hooks.json');

// 3. Skills, where Codex looks for them
for (const skill of fs.readdirSync(path.join(root, 'skills'))) {
  const dest = path.join(target, '.agents', 'skills', skill);
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(root, 'skills', skill, 'SKILL.md'), path.join(dest, 'SKILL.md'));
}
log('skills       -> .agents/skills/leanflow*');

// 4. Always-on rules in AGENTS.md, between markers so re-installs update in place
const agents = path.join(target, 'AGENTS.md');
const rules = fs.readFileSync(path.join(root, 'templates', 'AGENTS.md'), 'utf8').split('\n').filter(l => !l.startsWith('Copy this')).join('\n').trim();
const block = `<!-- LEANFLOW:start -->\n${rules}\n<!-- LEANFLOW:end -->`;
let text = fs.existsSync(agents) ? fs.readFileSync(agents, 'utf8') : '';
text = /<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/.test(text)
  ? text.replace(/<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/, block)
  : (text ? text.trimEnd() + '\n\n' : '') + block + '\n';
fs.writeFileSync(agents, text);
log('rules        -> AGENTS.md (LEANFLOW section)');

console.log('\nDone. Next: start Codex in this project, run /hooks, and trust the LEANFLOW hooks.');
