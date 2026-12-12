#!/usr/bin/env node
// Installs LEANFLOW for Codex CLI into a project.
// Usage: node codex/install.js [project-dir]   one project (default: current directory)
//        node codex/install.js --global        every Codex chat (~/.codex, or $CODEX_HOME)
// Safe to run again: it updates its own files and never overwrites yours.
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..');
const global = process.argv.includes('--global');
const arg = process.argv.slice(2).find(a => !a.startsWith('--'));
const target = global ? path.resolve(process.env.CODEX_HOME || path.join(os.homedir(), '.codex')) : path.resolve(arg || process.cwd());
if (global) fs.mkdirSync(target, { recursive: true });
if (!fs.existsSync(target)) { console.error('Folder not found: ' + target); process.exit(1); }
const codexDir = global ? target : path.join(target, '.codex');   // where hooks.json and the hook script live
const short = p => (global ? '~/.codex/' : '') + path.relative(target, p).replace(/\\/g, '/');
const log = m => console.log('  ' + m);
console.log(`Installing LEANFLOW for Codex ${global ? 'globally (' + target + ')' : 'into ' + target}`);

// 1. Hook script, kept inside the project's .codex folder
const hookDir = path.join(codexDir, 'leanflow');
fs.mkdirSync(hookDir, { recursive: true });
const hookPath = path.join(hookDir, 'leanflow-hook.js');
fs.copyFileSync(path.join(root, 'hooks', 'leanflow-hook.js'), hookPath);
for (const m of ['team.js', 'commands.js', 'bench.js', 'statusline.js']) fs.copyFileSync(path.join(root, 'hooks', m), path.join(hookDir, m)); // required by the hook
log('hook script  -> ' + short(hookPath));

// 2. Merge hooks into .codex/hooks.json (replaces only earlier LEANFLOW entries)
const hooksFile = path.join(codexDir, 'hooks.json');
let cfg = { hooks: {} };
if (fs.existsSync(hooksFile)) {
  try { cfg = JSON.parse(fs.readFileSync(hooksFile, 'utf8')); } catch { console.error('Could not parse existing ' + hooksFile + '; fix it and re-run.'); process.exit(1); }
  cfg.hooks = cfg.hooks || {};
}
const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.template.json'), 'utf8')
  .replace(/__HOOK__/g, hookPath.replace(/\\/g, '/')));
for (const [event, groups] of Object.entries(tpl.hooks)) {
  const kept = (cfg.hooks[event] || []).filter(g => !JSON.stringify(g).includes('leanflow-hook.js'));
  cfg.hooks[event] = [...kept, ...groups];
}
fs.writeFileSync(hooksFile, JSON.stringify(cfg, null, 2) + '\n');
log('hooks        -> ' + short(hooksFile));

// 3. Skills, where Codex looks for them (project only; globally the LEANFLOW plugin provides them)
if (!global) for (const skill of fs.readdirSync(path.join(root, 'skills'))) {
  const dest = path.join(target, '.agents', 'skills', skill);
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(root, 'skills', skill, 'SKILL.md'), path.join(dest, 'SKILL.md'));
}
if (!global) log('skills       -> .agents/skills/leanflow*');

// 4. Always-on rules in AGENTS.md, between markers so re-installs update in place
const agents = path.join(target, 'AGENTS.md');
const rules = fs.readFileSync(path.join(root, 'templates', 'AGENTS.md'), 'utf8').split('\n').filter(l => !l.startsWith('Copy this')).join('\n').trim();
const block = `<!-- LEANFLOW:start -->\n${rules}\n<!-- LEANFLOW:end -->`;
let text = fs.existsSync(agents) ? fs.readFileSync(agents, 'utf8') : '';
text = /<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/.test(text)
  ? text.replace(/<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/, block)
  : (text ? text.trimEnd() + '\n\n' : '') + block + '\n';
fs.writeFileSync(agents, text);
log('rules        -> ' + short(agents) + ' (LEANFLOW section)');

console.log(`\nDone. Next: start Codex${global ? '' : ' in this project'}, run /hooks, and trust the LEANFLOW hooks.`);
