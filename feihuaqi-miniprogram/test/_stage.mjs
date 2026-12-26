// Node 测试的公用装置
// 小程序工程里的文件都是 ES Module，但扩展名是 .js，Node 默认按 CommonJS 解析。
// 解法是生成一份镜像：目录结构保持不变，只把 .js 换成 .mjs 并同步 import 路径，
// 这样测试跑的就是将要进包的同一份代码，而不是另写一份实现。

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const mpRoot = resolve(here, '..');
export const tmpRoot = join(here, '.tmp');

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function convert(name, code) {
  // './x.js' / '../x.js' -> './x.mjs' / '../x.mjs'
  return code.replace(/(['"])(\.{1,2}\/[A-Za-z0-9_./-]+)\.js\1/g, '$1$2.mjs$1');
}

function copyDirAsMjs(fromDir, toDir, label) {
  ensureDir(toDir);
  let n = 0;
  for (const name of readdirSync(fromDir)) {
    if (!name.endsWith('.js')) continue;
    const code = readFileSync(join(fromDir, name), 'utf8');
    writeFileSync(join(toDir, name.replace(/\.js$/, '.mjs')), convert(name, code), 'utf8');
    n++;
  }
  console.log(`镜像 ${label}：${n} 个文件`);
  return n;
}

/** 生成镜像；返回加载器 */
export async function stage() {
  ensureDir(tmpRoot);
  copyDirAsMjs(join(mpRoot, 'engine'), join(tmpRoot, 'engine'), 'engine/');
  copyDirAsMjs(join(mpRoot, 'utils'), join(tmpRoot, 'utils'), 'utils/');

  return {
    load(relPath) {
      const target = join(tmpRoot, relPath.replace(/\.js$/, '.mjs'));
      return import(pathToFileURL(target).href);
    },
  };
}
