import { engineStorage as localStorage } from '../utils/storage.js';
// 对局以外的进度同样可能遇到隐私模式、空间不足和宿主静默写入失败。
// 保留当前会话的最新副本，恢复写入后再释放。
export function progressStore(key, normalize) {
  let temporary = null;
  const discard = () => { temporary = null; };
  return {
    read() {
      if (temporary !== null) return normalize(temporary);
      try { return normalize(JSON.parse(localStorage.getItem(key) || 'null')); }
      catch (_) { return normalize(null); }
    },
    write(value) {
      const obj = normalize(value);
      const raw = JSON.stringify(obj);
      temporary = obj;
      try {
        localStorage.setItem(key, raw);
        if (localStorage.getItem(key) === raw) discard();
      } catch (_) {}
      return obj;
    },
    discard,
    temporary: () => temporary !== null
  };
}

// 每个进度库只保留最近 128 局的最大已结算战斗序号和终局标志。
// 重新加载旧手动档可以继续体验，已记过的名篇、战绩和造诣不再重复发放。
const LIMIT = 128;
export function normalizeReceipts(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(-LIMIT).filter(item => item && typeof item.id === 'string' && item.id.length <= 96)
    .map(({id,battles,finished}) => ({
      id, battles: Number.isSafeInteger(battles) && battles >= 0 ? battles : 0, finished: finished === true
    }));
}

export function claimProgress(store, id, battle = null) {
  if (!id) return true;
  const receipts = store.receipts || (store.receipts = []);
  const index = receipts.findIndex(r => r.id === id);
  const entry = index >= 0 ? receipts[index] : {id,battles:0,finished:false};
  if (entry.finished || (battle != null && battle <= entry.battles)) return false;
  if (battle == null) entry.finished = true;
  else entry.battles = battle;
  if (index >= 0) receipts.splice(index,1);
  receipts.push(entry);
  if (receipts.length > LIMIT) receipts.shift();
  return true;
}

// 所有替换先准备完，再写入并回读。失败时恢复被覆盖的原串，内存与会话槽保持原样。
export function replaceProgress(entries) {
  const prior = entries.map(([key]) => [key, localStorage.getItem(key)]);
  const put = (key, text) => {
    if (text == null) localStorage.removeItem(key);
    else localStorage.setItem(key,text);
    if (localStorage.getItem(key) !== text) throw new Error('写入后校验失败');
  };
  let i = 0;
  try {
    for (; i < entries.length; i++) put(...entries[i]);
  } catch (_) {
    let restored = true;
    for (; i >= 0; i--) {
      try {
        if (localStorage.getItem(prior[i][0]) !== prior[i][1]) put(...prior[i]);
      } catch (_) { restored = false; }
    }
    throw new Error(restored ? '本机存储不可用，已保留导入前的进度' : '部分写入无法恢复，请保留原存档码并检查存储空间');
  }
}
