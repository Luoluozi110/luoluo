// 显式列出进入主包的内容。所有源 JSON 先验证，再写变更文件。
// node scripts/sync-config.mjs [--check]，不删除其他本地文件。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mpRoot, h5Root, publishText, MAIN_PKG } from './shared-source.mjs';

const files = MAIN_PKG.map(name => {
  const file = name + '.json';
  const raw = readFileSync(join(h5Root, 'config', file), 'utf8');
  JSON.parse(raw);
  return {file, raw};
});
for (const {file,raw} of files) publishText(join(mpRoot, 'config', file), raw);
console.log('核对小程序主包配置 ' + files.length + ' 项');
