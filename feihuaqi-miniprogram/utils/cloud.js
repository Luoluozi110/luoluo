// 留空使用当前 AppID 默认环境。配置多个环境时可显式填写对应的环境 ID。
const ENV = '';
let initialized = false;

export function ensureEnv() {
  if (initialized) return true;
  try {
    if (!wx.cloud?.init || !wx.cloud.callFunction) return false;
    wx.cloud.init(ENV ? { env: ENV } : {});
    initialized = true;
    return true;
  } catch (_) { return false; }
}

export async function call(name, data = {}, { timeout = 10000 } = {}) {
  if (!ensureEnv()) throw { code:'NO_CLOUD_ENV' };
  let timer;
  try {
    const res = await Promise.race([
      wx.cloud.callFunction({ name, data }),
      new Promise((_, reject) => { timer = setTimeout(() => reject({code:'TIMEOUT'}), timeout); }),
    ]);
    if (!res?.result || res.result.code !== 0) throw res?.result || { code:'INVALID_RESPONSE' };
    return res.result;
  } finally { clearTimeout(timer); }
}

export async function silent(name, data) {
  try { return await call(name, data); }
  catch (_) { return null; }
}
