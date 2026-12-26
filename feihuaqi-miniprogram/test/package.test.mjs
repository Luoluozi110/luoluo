import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('小程序入口、各页面及绑定的事件处理器能在离线宿主内加载', async t => {
  const registered = [];
  let application;
  const data = new Map();
  const old = new Map(['App', 'Page', 'localStorage', 'wx'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  t.after(() => {
    for (const [key, desc] of old) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  delete globalThis.localStorage;
  globalThis.wx = {
    getStorageSync: key => data.get(key),
    setStorageSync: (key, value) => data.set(key, value),
    removeStorageSync: key => data.delete(key),
  };
  globalThis.App = app => { application = app; };
  globalThis.Page = page => registered.push(page);
  await import('../app.js');
  assert.equal(typeof application.onLaunch, 'function');
  const { call, silent, ensureEnv } = await import('../utils/cloud.js');
  assert.equal(typeof call, 'function');
  assert.equal(typeof silent, 'function');
  assert.equal(ensureEnv(), false);
  const {engineStorage:localStorage} = await import('../utils/storage.js');
  localStorage.setItem('entry_test', 'ready');
  assert.equal(data.get('fhq_entry_test'), 'ready');
  assert.equal(localStorage.getItem('entry_test'), 'ready');
  localStorage.removeItem('entry_test');
  assert.equal(localStorage.getItem('entry_test'), null);

  const config = JSON.parse(file('app.json'));
  const pages = config.pages.concat(...config.subpackages.map(pkg => pkg.pages.map(name => pkg.root + '/' + name)));
  for (const name of pages) {
    const before = registered.length;
    JSON.parse(file(name + '.json'));
    await import('../' + name + '.js');
    assert.equal(registered.length, before + 1, name);
    const view = file(name + '.wxml');
    for (const [, handler] of view.matchAll(/\b(?:bind|catch):?\w+="(\w+)"/g)) {
      assert.equal(typeof registered.at(-1)[handler], 'function', name + ' → ' + handler);
    }
  }
});
