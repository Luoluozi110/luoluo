// 引擎搬运脚本
// 把 H5 工程的纯逻辑引擎搬进小程序，保持 ES Module 语法不变。
//
// 移除浏览器的版本参数，显式引入微信存储与编码模块，并编译内置配置。
// 用法：node scripts/build-engine.mjs
// 注意：本脚本对同一份源多次运行是幂等的。

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mpRoot, h5Root, publishText, MAIN_PKG } from './shared-source.mjs';

const srcEngine = join(h5Root, 'js', 'engine');
const outEngine = join(mpRoot, 'engine');

const EXCLUDE_FILES = ['content-test.js'];

function stripVersionQuery(code) {
  return code.replace(/(\.\.\.?\/|\.\/)?([A-Za-z0-9_.-]+)\.js\?v=[A-Za-z0-9_.-]+/g, (m, prefix, name) => {
    return `${prefix || './'}${name}.js`;
  });
}

// 构建时隔离宿主差异，避免依赖微信模块之间共享可写的全局变量。
function platformModule(name, source) {
  let code = stripVersionQuery(source);
  function swap(match, replacement) {
    const changed = code.replace(match, replacement);
    if (changed === code) throw new Error(name + ' 的平台适配位置已变化，请核对上游实现');
    code = changed;
  }
  if (['save.js', 'progress-store.js', 'album.js', 'reincarnate.js'].includes(name)) {
    code = "import { engineStorage as localStorage } from '../utils/storage.js';\n" + code;
  }
  if (name === 'save.js') swap('storage = globalThis[name]', "storage = name === 'localStorage' ? localStorage : null");
  if (name === 'album.js') {
    swap("export const REINCARNATE_KEY = 'feihua_reincarnate_v1';", "import { REINCARNATE_KEY } from './reincarnate.js';\nexport { REINCARNATE_KEY };");
    swap(/function toB64\(str\) \{[\s\S]*?\nfunction checksum\(/, 'function checksum(');
    code = "import { toB64, fromB64 } from '../utils/save-code.js';\n" + code;
  }
  if (name === 'config-contract.js') {
    swap('(function (root) {', 'const contractHost = {};\n(function (root) {');
    swap('})(globalThis);', '})(contractHost);\nexport default contractHost.FeihuaConfigContract;');
  }
  if (name === 'config.js') {
    swap(/\/\*\*[\s\S]*?\*\//, '// 小程序只加载包内配置。共享配置契约与数值逻辑由网页端生成。');
    swap("import './config-contract.js';", "import CONTRACT from './config-contract.js';");
    swap('const CONTRACT = globalThis.FeihuaConfigContract;', "import { RAW_CONFIG } from './embed-config.js';");
    swap(/export const configSource =[\s\S]*?export function applyProjectOverride/, [
      "export const configSource = {};",
      "export async function loadConfig() {",
      "  const cfg = JSON.parse(JSON.stringify(RAW_CONFIG));",
      "  normalizeNpcIds(cfg);",
      "  CONTRACT.assertConfig(cfg);",
      "  return normalizeConfig(cfg);",
      "}",
      "export async function loadCloudUrl() { return ''; }",
      "",
      "export function applyProjectOverride",
    ].join('\n'));
  }
  return code;
}

function copyEngine() {
  if (!existsSync(srcEngine)) {
    console.error(`找不到引擎源目录：${srcEngine}`);
    process.exit(1);
  }
  let count = 0;
  let stripped = 0;
  for (const name of readdirSync(srcEngine)) {
    if (!name.endsWith('.js') || EXCLUDE_FILES.includes(name)) continue;
    const code = readFileSync(join(srcEngine, name), 'utf8');
    const next = platformModule(name, code);
    if (next !== code) stripped++;
    publishText(join(outEngine, name), next);
    count++;
  }
  console.log(`引擎文件 ${count} 个 -> engine/（其中 ${stripped} 个经过平台适配）`);
}

function buildEmbedConfig() {
  const cfgDir = join(mpRoot, 'config');
  if (!existsSync(cfgDir)) {
    console.error('缺少 config/，请先运行 scripts/sync-config.mjs');
    process.exit(1);
  }
  const bag = {};
  for (const key of MAIN_PKG.slice().sort()) {
    bag[key] = JSON.parse(readFileSync(join(cfgDir, key + '.json'), 'utf8'));
  }
  if (!bag.album || !bag.sidequests) throw new Error('主包必须包含图鉴和支线配置');

  // 云函数自行从受信配置计算称号，不接收玩家提供的显示文本。
  const ranks = bag.grades.grades.map(({ name, min }) => ({name, min})).sort((a,b) => b.min - a.min);
  publishText(join(mpRoot, 'cloudfunctions/submitScore/grades.json'), JSON.stringify(ranks, null, 2) + '\n');

  const banner =
    '// 自动生成，请勿手改。\n' +
    '// 来源：feihuaqi-playable/config/*.json，经 scripts/sync-config.mjs 按包体拆分，\n' +
    '// 再由 scripts/build-engine.mjs 编译为 ES Module。\n' +
    '// 重新生成：node scripts/sync-config.mjs && node scripts/build-engine.mjs\n\n';
  const body = `export const RAW_CONFIG = ${JSON.stringify(bag)};\n\nexport default RAW_CONFIG;\n`;
  publishText(join(outEngine, 'embed-config.js'), banner + body);

  const kb = Buffer.byteLength(body, 'utf8') / 1024;
  console.log(`配置已编译 engine/embed-config.js（${Object.keys(bag).length} 个键，${kb.toFixed(1)}KB）`);
}

console.log('搬运引擎与配置：');
copyEngine();
buildEmbedConfig();
console.log('完成。');
