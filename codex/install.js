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
const codexDir = global ? target : path.join(target, '.codex');   // where older versions kept their hooks
const short = p => (global ? '~/.codex/' : '') + path.relative(target, p).replace(/\\/g, '/');
const log = m => console.log('  ' + m);
console.log(`Installing LEANFLOW for Codex ${global ? 'globally (' + target + ')' : 'into ' + target}`);

// 1. Clean up hooks from LEANFLOW 4.4.x and older (Codex now uses skills + AGENTS.md only)
const hooksFile = path.join(codexDir, 'hooks.json');
if (fs.existsSync(hooksFile)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
    let removed = 0;
    for (const ev of Object.keys(cfg.hooks || {})) {
      const kept = cfg.hooks[ev].filter(g => !JSON.stringify(g).includes('leanflow-hook.js'));
      removed += cfg.hooks[ev].length - kept.length;
      if (kept.length) cfg.hooks[ev] = kept; else delete cfg.hooks[ev];
    }
    if (removed) { fs.writeFileSync(hooksFile, JSON.stringify(cfg, null, 2) + '\n'); log('old hooks    -> removed from ' + short(hooksFile)); }
  } catch { log('note: could not read ' + short(hooksFile) + '; left unchanged'); }
}
fs.rmSync(path.join(codexDir, 'leanflow'), { recursive: true, force: true });

// 2. Skills, where Codex looks for them (project only; globally the LEANFLOW plugin provides them)
if (!global) for (const skill of fs.readdirSync(path.join(root, 'skills'))) {
  const dest = path.join(target, '.agents', 'skills', skill);
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(root, 'skills', skill, 'SKILL.md'), path.join(dest, 'SKILL.md'));
}
if (!global) log('skills       -> .agents/skills/leanflow*');

// 3. Always-on rules in AGENTS.md, between markers so re-installs update in place
const agents = path.join(target, 'AGENTS.md');
const rules = fs.readFileSync(path.join(root, 'templates', 'AGENTS.md'), 'utf8').split('\n').filter(l => !l.startsWith('Copy this')).join('\n').trim();
const block = `<!-- LEANFLOW:start -->\n${rules}\n<!-- LEANFLOW:end -->`;
let text = fs.existsSync(agents) ? fs.readFileSync(agents, 'utf8') : '';
text = /<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/.test(text)
  ? text.replace(/<!-- LEANFLOW:start -->[\s\S]*<!-- LEANFLOW:end -->/, block)
  : (text ? text.trimEnd() + '\n\n' : '') + block + '\n';
fs.writeFileSync(agents, text);
log('rules        -> ' + short(agents) + ' (LEANFLOW section)');

console.log(`\nDone. Start Codex${global ? '' : ' in this project'}: LEANFLOW loads from AGENTS.md automatically.`);
