import assert from 'node:assert/strict';

export async function setup() {
  const memory = new Map(), actions = [], pages = new Map();
  let app, registered;
  globalThis.wx = {
    getStorageSync:key => memory.get(key) ?? '',
    setStorageSync:(key,value) => memory.set(key,value),
    removeStorageSync:key => memory.delete(key),
    getStorageInfoSync:() => ({currentSize:32, limitSize:10240}),
    arrayBufferToBase64:buf => Buffer.from(buf).toString('base64'),
    base64ToArrayBuffer:txt => Uint8Array.from(Buffer.from(txt,'base64')).buffer,
    showToast:opts => actions.push({toast:opts.title}),
    showModal:opts => actions.push({modal:opts}),
    navigateTo:opts => actions.push({url:opts.url}),
    redirectTo:opts => actions.push({url:opts.url}),
    reLaunch:opts => actions.push({url:opts.url}),
    navigateBack:opts => actions.push({back:opts}),
    onNetworkStatusChange:fn => {wx.network = fn;},
    stopPullDownRefresh(){},
  };
  globalThis.Page = page => { registered = page; };
  globalThis.App = def => { app = def; };
  globalThis.getApp = () => app;
  const { entryChannel } = await import('../app.js');
  app.onLaunch({});
  app.onShow({});
  const open = async (path,query={}) => {
    if (!pages.has(path)) {
      registered = undefined;
      await import('../' + path + '.js');
      assert(registered,path);
      pages.set(path,registered);
    }
    const page = pages.get(path);
    const host = { ...page, data:structuredClone(page.data),maxPatch:0,
      setData(values, cb) {
        const data = JSON.stringify(values);
        const bytes = Buffer.byteLength(data);
        assert.ok(bytes < 256 * 1024,'页面更新过大 ' + path + ' ' + bytes);
        this.maxPatch = Math.max(this.maxPatch,bytes);
        for (const [key,value] of Object.entries(JSON.parse(data))) {
          const parts = key.split('.');
          const last = parts.pop();
          const dest = parts.reduce((o,k) => o[k],this.data);
          dest[last] = value;
        }
        cb?.();
      },
    };
    host.onLoad?.(query);
    host.onShow?.();
    return host;
  };
  return {app, open, memory, actions, entryChannel};
}
export const tap = dataset => ({currentTarget:{dataset}});
