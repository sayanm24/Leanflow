#!/usr/bin/env node
// Checks the plugin structure. Run: node scripts/validate.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let ok = true;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) ok = false; };
const json = p => { try { return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')); } catch { return null; } };

const plugin = json('.claude-plugin/plugin.json');
check(plugin, 'plugin.json is valid JSON');
check(plugin && /^[a-z0-9-]+$/.test(plugin.name), 'plugin name is kebab-case');
check(plugin && /^\d+\.\d+\.\d+$/.test(plugin.version), 'plugin version is semver');
const market = json('.claude-plugin/marketplace.json');
check(market && market.plugins && market.plugins.some(p => p.name === plugin.name), 'marketplace.json lists the plugin');
const hooks = json('hooks/hooks.json');
check(hooks && hooks.hooks, 'hooks.json is valid');
check(fs.existsSync(path.join(root, 'hooks/leanflow-hook.js')), 'hook script exists');

for (const d of fs.readdirSync(path.join(root, 'skills'))) {
  const f = path.join(root, 'skills', d, 'SKILL.md');
  const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : '';
  check(/^---\n[\s\S]*?name:\s*\S+[\s\S]*?description:\s*\S+[\s\S]*?\n---/.test(text), `skills/${d}/SKILL.md has name + description`);
}
const rootDir = path.join(__dirname, '..');
for (const a of fs.readdirSync(path.join(rootDir, 'agents'))) {
  const t = fs.readFileSync(path.join(rootDir, 'agents', a), 'utf8').replace(/\r\n/g, '\n');
  check(/^---\nname: \S+\ndescription: .+\ntools: .+\nmodel: claude-(opus|sonnet|haiku)-5-5\n---/.test(t), `agents/${a} has name, description, tools, pinned 5.5 model`);
}
for (const c of fs.readdirSync(path.join(rootDir, 'commands'))) {
  const t = fs.readFileSync(path.join(rootDir, 'commands', c), 'utf8');
  check(/^---\ndescription: .+/m.test(t), `commands/${c} has a description`);
}
check(fs.existsSync(path.join(rootDir, 'hooks', 'team.js')), 'hooks/team.js exists');
process.exit(ok ? 0 : 1);
