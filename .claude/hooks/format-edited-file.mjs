import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const FORMATTED = /\.(ts|tsx|js|mjs|cjs|json|css|html|ya?ml)$/;
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

function editedFile(input) {
  const parsed = JSON.parse(input);
  const path = parsed?.tool_input?.file_path;
  return typeof path === 'string' ? resolve(root, path) : '';
}

const file = editedFile(readFileSync(0, 'utf8'));
const inside = file !== '' && !relative(root, file).startsWith('..');
if (inside && FORMATTED.test(file) && existsSync(file) && !file.includes('/node_modules/')) {
  spawnSync('npx', ['vp', 'fmt', file], { cwd: root, stdio: 'ignore' });
}
