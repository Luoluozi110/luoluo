import { loadConfig } from '../engine/config.js';

// 页面头部和 app 入口导入同一模块。配置请求与其余界面脚本并行，验证及归一化只执行一次。
export const initialConfig = loadConfig();
// 网络失败可能先于界面入口执行。入口仍 await 原 Promise 并显示具体错误。
initialConfig.catch(() => {});
