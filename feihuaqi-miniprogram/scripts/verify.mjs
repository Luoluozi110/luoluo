import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const cwd = dirname(dirname(fileURLToPath(import.meta.url)));
function run(...args) {
  const result = spawnSync(process.execPath,args,{cwd,stdio:'inherit',windowsHide:true});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
const tests = readdirSync(new URL('../test/',import.meta.url)).filter(f => f.endsWith('.test.mjs')).sort();
run('--test',...tests.map(f => 'test/'+f));
for (const file of ['check-syntax','check-config','smoke-run','smoke-runtime','smoke-interactive','smoke-album','smoke-save','smoke-cloud']) {
  run('test/'+file+'.mjs');
}
run('scripts/release.mjs');
if (process.argv.includes('--wechat')) run('test/compile-wechat.mjs');
