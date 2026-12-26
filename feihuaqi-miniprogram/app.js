import storage from './utils/storage.js';
import { silent } from './utils/cloud.js';
import { sendBest, forgetPending } from './utils/ranking.js';

export function entryChannel(options) {
  const ch = options?.query?.ch;
  if (typeof ch === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(ch)) return ch;
  const scene = Number(options?.scene);
  if ([1007,1008,1044].includes(scene)) return 'share';
  if ([1047,1048,1049].includes(scene)) return 'qr';
  return Number.isInteger(scene) && scene >= 1000 && scene < 10000 && scene !== 1001 ? 'scene_' + scene : 'direct';
}

App({
  globalData: { channel:'direct', openid:'', online:false, cloudReady:false, updateReady:false },
  onLaunch(options) {
    this.listeners = new Set();
    this.generation = 0;
    this.globalData.channel = entryChannel(options);
    this.globalData.online = storage.getItem('onlineRank') === '1';
    // 旧版缓存不能证明本次登录成功。
    storage.removeItem('openid');
    this.manager = wx.getUpdateManager?.();
    this.manager?.onUpdateReady(() => {
      this.globalData.updateReady = true;
      this.notify();
    });
    this.manager?.onUpdateFailed(() => {
      this.globalData.updateReady = false;
      this.notify();
    });
    wx.onNetworkStatusChange?.(({isConnected}) => {
      this.offline = !isConnected;
      if (!isConnected) {
        this.globalData.cloudReady = false;
        this.notify();
      } else if (this.visible) this.connect();
    });
  },
  onShow(options) {
    this.visible = true;
    if (options?.scene || options?.query) this.globalData.channel = entryChannel(options);
    this.connect();
  },
  onHide() { this.visible = false; },
  watchStatus(fn) {
    this.listeners.add(fn);
    fn(this.status());
    return () => this.listeners.delete(fn);
  },
  status() {
    const {online,cloudReady,updateReady} = this.globalData;
    const cloudText = !online ? '本机存档 · 单机模式' : cloudReady ? '本机存档 · 文榜已连接'
      : this.loginTask ? '正在连接文榜…' : '文榜离线 · 可单机游玩';
    return {online,cloudReady,cloudText,updateReady};
  },
  notify() { for (const fn of this.listeners) fn(this.status()); },
  setOnline(enabled) {
    // 从单机切入时不能补交上一次授权留下的记录。存储异常时默认维持单机。
    if (enabled && !this.globalData.online && (!forgetPending() || !storage.setItem('onlineRank', '1'))) {
      wx.showToast({title:'无法保存联网设置，已保持单机',icon:'none'});
      return Promise.resolve(false);
    }
    this.generation++;
    this.loginTask = null;
    this.globalData.online = enabled;
    this.globalData.cloudReady = false;
    this.globalData.openid = '';
    if (!enabled) {
      // 存储空间不足时，直接删除开关也能确保下一次启动默认为单机。
      const disabled = storage.removeItem('onlineRank') || storage.setItem('onlineRank', '0');
      const cleared = forgetPending();
      if (!disabled || !cleared) wx.showModal({
        title:'本次已切回单机',
        content:'本机存储异常，联网设置或待交记录未能清理。重启可能沿用旧设置，请检查存储空间后重试。',
        confirmText:'重新清理', cancelText:'稍后处理',
        success:r => { if (r.confirm && !this.globalData.online) this.setOnline(false); },
      });
    }
    this.notify();
    return this.connect();
  },
  connect() {
    const g = this.globalData;
    if (!g.online || this.offline) return Promise.resolve(false);
    if (this.loginTask) return this.loginTask;
    const epoch = this.generation;
    const channel = g.channel;
    this.loginTask = silent('authLogin', {channel}).then(async res => {
      if (epoch !== this.generation || this.offline) return false;
      g.cloudReady = !!res?.openid;
      if (!g.cloudReady) return false;
      g.openid = res.openid;
      if (this.reported !== channel) {
        this.reported = channel;
        silent('trackChannel', {channel});
      }
      await this.submitBest();
      return epoch === this.generation && g.cloudReady;
    }).finally(() => {
      if (epoch === this.generation) {
        this.loginTask = null;
        this.notify();
      }
    });
    this.notify();
    return this.loginTask;
  },
  submitBest(score) {
    const {openid} = this.globalData;
    const epoch = this.generation;
    return sendBest(openid, score, () => this.globalData.online && epoch === this.generation);
  },
  applyUpdate() {
    if (!this.globalData.updateReady || !this.manager) return;
    wx.showModal({title:'重启更新文心棋？',content:'将重新打开小程序，保留已保存的进度。',
      confirmText:'重启更新',success:r => { if (r.confirm) this.manager.applyUpdate(); }});
  },
});
