// 验证实际可交付文件。可选 --stage <全新目录>，避免把本机私有配置、历史配置或测试镜像交给开发者工具。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = name => readFileSync(join(root,name),'utf8');
const json = name => JSON.parse(read(name));
const project = json('project.config.json');
const app = json('app.json');
const files = [];
const packages = app.subpackages.map(p => p.root);
const ignored = path => project.packOptions.ignore.some(({type,value}) =>
  path === value || (type === 'folder' && path.startsWith(value + '/')));

function walk(folder) {
  for (const entry of readdirSync(join(root,folder),{withFileTypes:true})) {
    const path = folder + '/' + entry.name;
    if (ignored(path)) continue;
    if (entry.isDirectory()) walk(path);
    else {
      assert(entry.isFile() && /\.(js|json|wxss|wxml|webp|wav)$/.test(path), '意外的文件 ' + path);
      files.push(path);
    }
  }
}
assert.equal(project.compileType,'miniprogram');
assert.match(project.appid,/^wx[0-9a-f]{16}$/);
assert.equal(project.setting.urlCheck,true);
assert.equal(project.cloudfunctionRoot,'cloudfunctions/');
for (const dir of ['engine','assets','utils','pages',...packages]) walk(dir);
files.push('app.js','app.json','app.wxss',app.sitemapLocation);
const pages = app.pages.concat(...app.subpackages.map(pkg => pkg.pages.map(p => pkg.root + '/' + p)));
assert.equal(new Set(pages).size,pages.length);
for (const path of pages) {
  for (const ext of ['js','json','wxml','wxss']) assert(files.includes(path + '.' + ext),path + '.' + ext);
}
const size = {main:0};
const pkg = file => packages.find(key => file.startsWith(key + '/')) || 'main';
for (const path of files) {
  const key = pkg(path);
  size[key] = (size[key] || 0) + statSync(join(root,path)).size;
  if (path.endsWith('.json')) json(path);
  if (!path.endsWith('.js')) continue;
  const source = read(path);
  assert(!/\bfetch\s*\(|\bdocument\.|\bwindow\.|\.js\?v=|supabaseAnonKey/.test(source),'发现网页依赖 ' + path);
  for (const [,relative] of source.matchAll(/(?:from\s*|import\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
    const target = posix.join(posix.dirname(path),relative);
    assert(files.includes(target),path + ' 引用了缺失模块 ' + target);
    assert(pkg(target) === 'main' || pkg(target) === key,path + ' 跨分包引用 ' + target);
  }
}
for (const [key,bytes] of Object.entries(size)) {
  assert(bytes < 2*1024*1024,key + ' 超出本项目的 2 MiB 源文件预算');
  console.log(key + ' · ' + bytes + ' B');
}
const cloud = ['authLogin','submitScore','getRank','trackChannel'];
const delivery = [...files, 'project.config.json','IMPORT.md','CLOUD-SETUP.md','ARCHITECTURE.md',
  'cloudfunctions/submitScore/grades.json'];
for (const fn of cloud) {
  const prefix = 'cloudfunctions/' + fn + '/';
  const desc = json(prefix + 'package.json');
  assert(desc.dependencies['wx-server-sdk']);
  delivery.push(prefix + desc.main, prefix + 'package.json');
}
for (const name of delivery) assert(statSync(join(root,name)).size > 0,name);
console.log('共 ' + pages.length + ' 页，' + files.length + ' 个客户端文件，' + cloud.length + ' 个云函数。包大小按源文件统计。');
if (process.argv.includes('--stage')) {
  const target = process.argv[process.argv.indexOf('--stage') + 1];
  assert(target,'缺少交付目录');
  const dest = resolve(target);
  assert(!existsSync(dest),'请指定全新的目录，避免覆盖已有工程');
  for (const name of delivery) {
    mkdirSync(dirname(join(dest,name)),{recursive:true});
    copyFileSync(join(root,name),join(dest,name));
  }
  console.log('可导入目录 ' + dest);
}
