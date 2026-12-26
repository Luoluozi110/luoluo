// 全量语法核验
// 工程统一使用 ES Module，node --check 对 .js 按 CommonJS 解析会误报，
// 因此先生成 .mjs 镜像（只换扩展名，不改内容），再逐个校验语法。
//
// 用法：node test/check-syntax.mjs

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const tmp = join(here, '.check');

const SCAN_DIRS = ['pages', 'utils', 'engine', 'pkg-codex', 'pkg-meta', 'pkg-side', 'cloudfunctions'];
const ROOT_FILES = ['app.js'];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = [];
for (const d of SCAN_DIRS) walk(join(root, d), files);
for (const f of ROOT_FILES) {
  const p = join(root, f);
  if (existsSync(p)) files.push(p);
}

if (!existsSync(tmp)) mkdirSync(tmp, { recursive: true });

let failed = 0;
let checked = 0;
for (const file of files) {
  const rel = relative(root, file).replace(/\\/g, '/');
  const mirror = join(tmp, rel.replace(/\//g, '__').replace(/\.js$/, '.mjs'));
  const code = readFileSync(file, 'utf8');
  writeFileSync(mirror, code, 'utf8');
  const r = spawnSync(process.execPath, ['--check', mirror], { encoding: 'utf8' });
  checked++;
  if (r.status !== 0) {
    failed++;
    console.error(`✗ ${rel}\n  ${(r.stderr || '').split('\n').slice(0, 4).join('\n  ')}`);
  }
}

console.log(`语法核验：${checked - failed}/${checked} 通过`);
if (failed) {
  console.error(`${failed} 个文件存在语法错误`);
  process.exit(1);
}
