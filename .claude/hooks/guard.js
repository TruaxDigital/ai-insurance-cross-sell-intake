#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
let input = {};
try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { process.exit(0); }
const tool = input.tool_name || '';
const ti = input.tool_input || {};
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const block = (msg) => { process.stderr.write(msg + '\n'); process.exit(2); };

if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
  const target = path.resolve(root, ti.file_path || ti.notebook_path || '');
  let list = [];
  try {
    list = fs.readFileSync(path.join(root, '.claude', 'protected-files.txt'), 'utf8')
      .split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  } catch {}
  for (const rel of list) {
    if (target === path.resolve(root, rel)) {
      block(rel + ' is protected. Propose the change in chat and let the owner edit it.');
    }
  }
  if (/\.env(\.|$)/.test(path.basename(target)) && !target.endsWith('.env.example')) {
    block('Writing .env files is blocked. Secrets live in Vercel environment variables.');
  }
}

if (tool === 'Bash') {
  const cmd = String(ti.command || '');
  if (/git\s+push\b.*(--force|\s-f\b)/.test(cmd)) block('Force push is blocked. Ask the owner.');
  if (/git\s+push\b.*\b(main|master)\b/.test(cmd)) block('Pushing to main is blocked. Push a branch and open a pull request.');
  if (/git\s+commit\b/.test(cmd)) {
    try {
      const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: root }).toString().trim();
      if (branch === 'main' || branch === 'master') block('Committing to main is blocked. Create a branch first.');
    } catch {}
  }
}
process.exit(0);
