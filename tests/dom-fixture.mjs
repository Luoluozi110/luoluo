// 首选项目依赖（npm install --prefix tests）。离线工作区可复用已有的测试运行时。
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {join} from 'node:path';

const require = createRequire(import.meta.url);
const sources = [process.env.JSDOM_PATH, 'jsdom',
  join(homedir(), '.workbuddy','binaries','node','workspace','node_modules','jsdom')];
function resolveDom() {
  for (const source of sources.filter(Boolean)) {
    try { return require.resolve(source); }
    catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('缺少 jsdom，请在网页目录运行 npm install --prefix tests');
}
export const { JSDOM } = require(resolveDom());
