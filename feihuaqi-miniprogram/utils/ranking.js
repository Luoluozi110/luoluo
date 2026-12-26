import { call } from './cloud.js';
import storage from './storage.js';

export function enableRanking(done) {
  wx.showModal({
    title:'开启联网文榜？',
    content:'使用微信身份标识区分玩家，记录访问渠道并自动提交后续正式局的编号、分数、称号、回合与时长。文榜匿名展示，存档留在本机。可在设置中关闭。',
    confirmText:'开启文榜', cancelText:'保持单机',
    success:r => { if (r.confirm) getApp().setOnline(true).then(() => done?.()); },
  });
}

const PENDING = 'pendingBest';

export function resultPayload(summary, channel, now = Date.now()) {
  if (!summary || summary.tutorialRun || summary.alreadySettled || summary.state?.tutorial) return null;
  const { runId, turn } = summary.state || {};
  // 引擎生成的局号首段是开局时间，自动档与手动档都保留该值。
  if (!/^[a-z0-9]+-[a-z0-9]+-\d+$/.test(runId || '')) return null;
  const duration = now - parseInt(runId.split('-')[0], 36);
  if (!(duration >= 30000) || !Number.isSafeInteger(summary.total) || summary.total < 0) return null;
  return { runId, duration, score:summary.total, rounds:turn,
    grade:summary.grade?.name || '', channel:channel || 'direct' };
}

// 仅保留同一微信身份未提交的最佳一局，不缓存姓名和棋局详情。
export function pendingBest(openid) {
  try {
    const row = JSON.parse(storage.getItem(PENDING) || 'null');
    return openid && row?.owner === openid && row.score?.runId ? row.score : null;
  } catch (_) { return null; }
}

export function forgetPending() {
  return storage.removeItem(PENDING) || storage.setItem(PENDING, '');
}

export async function sendBest(openid, incoming, stillEnabled) {
  if (!openid || !stillEnabled()) return 'offline';
  const pending = pendingBest(openid);
  const best = !incoming || pending?.score >= incoming.score ? pending : incoming;
  if (!best) return 'empty';
  const held = storage.setItem(PENDING, JSON.stringify({ owner:openid, score:best }));
  const remove = () => {
    if (pendingBest(openid)?.runId === best.runId) forgetPending();
  };
  try {
    await call('submitScore', best);
    remove();
    return 'sent';
  } catch (err) {
    if (err.code === 400 || err.code === 401) { remove(); return 'rejected'; }
    return held && stillEnabled() ? 'pending' : 'offline';
  }
}
