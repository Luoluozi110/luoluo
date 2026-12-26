// 小程序的所有本机记录都在独立命名空间中。写失败由调用方回读并决定是否降级。
const keyOf = key => 'fhq_' + String(key);

const storage = {
  getItem(key) {
    try {
      const value = wx.getStorageSync(keyOf(key));
      return value == null || value === '' ? null : String(value);
    } catch (_) { return null; }
  },
  setItem(key, value) {
    try {
      wx.setStorageSync(keyOf(key), String(value));
      return true;
    } catch (_) { return false; }
  },
  removeItem(key) {
    try {
      wx.removeStorageSync(keyOf(key));
      return true;
    } catch (_) { return false; }
  },
  usage() {
    try {
      const { currentSize, limitSize } = wx.getStorageInfoSync();
      return { currentSize, limitSize };
    } catch (_) { return null; }
  },
};

// 生成的引擎显式导入，微信逻辑层无需把全局对象的属性解析成自由变量。
// 无头测试允许在加载模块之后注入或替换自己的存储。
function backend() {
  if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') return storage;
  return typeof globalThis !== 'undefined' && globalThis.localStorage || storage;
}
export const engineStorage = {
  getItem(key) { return backend().getItem(key); },
  setItem(key, value) { return backend().setItem(key, value); },
  removeItem(key) { return backend().removeItem(key); },
};

export default storage;
