// 主菜单
// 入口顺序固定：开始游戏 / 继续游戏 / 入门卷 / 设置 / 说明
// 次级入口：传世名篇 · 图鉴阁 · 存档码 · 版本测试
import { hasSavedRun } from '../../utils/engine-runtime.js';
import { silent } from '../../utils/cloud.js';

const SUBPKG = {
  album: '/pkg-codex/pages/album/album',
  codex: '/pkg-codex/pages/codex/codex',
  tutorial: '/pkg-meta/pages/tutorial/tutorial',
  settings: '/pkg-meta/pages/settings/settings',
};

Page({
  data: {
    hasRun: false,
    greeting: '',
    cloudReady: false,
  },

  onLoad() {
    this.refresh();
    this.reportChannel();
  },

  onShow() {
    // 从对局返回时「继续游戏」的可用性会变化
    this.refresh();
  },

  refresh() {
    // 直接问引擎的存档模块，不再自己维护一套标记 —— 两边口径不一致就会出现
    // 「按钮亮着却读不到档」这类问题。
    const app = getApp();
    this.setData({
      hasRun: hasSavedRun(),
      greeting: this.buildGreeting(),
      cloudReady: !!(app && app.globalData.cloudReady),
    });
  },

  buildGreeting() {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了，走一盘清静棋局';
    if (hour < 11) return '早安，选个流派开一局吧';
    if (hour < 14) return '午间小憩，来走几步科场棋';
    if (hour < 18) return '午后闲暇，挑个流派试试手';
    return '晚风正好，来下一局文心棋';
  },

  startGame() {
    wx.navigateTo({ url: '/pages/school/school' });
  },

  continueGame() {
    if (!this.data.hasRun) {
      wx.showToast({ title: '暂无进行中的对局', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/game/game?mode=continue' });
  },

  openRank() {
    wx.navigateTo({ url: '/pages/rank/rank' });
  },

  openSub(e) {
    const key = e.currentTarget.dataset.key;
    const url = SUBPKG[key];
    if (!url) return;
    wx.navigateTo({
      url,
      fail: () => {
        // 分包未下载完成时兜底提示，不要静默失败
        wx.showToast({ title: '内容加载中，请稍候重试', icon: 'none' });
      },
    });
  },

  onShareAppMessage() {
    const app = getApp();
    const channel = (app && app.globalData.channel) || 'direct';
    return {
      title: '一局文心棋，看你能不能金榜题名',
      path: '/pages/index/index?ch=share_card',
      imageUrl: '',
    };
  },

  onShareTimeline() {
    return { title: '文心棋 · 科举题材的诗词棋局' };
  },

  // 首屏静默上报渠道，用于投放归因
  reportChannel() {
    const app = getApp();
    silent('trackChannel', { channel: app && app.globalData.channel });
  },
});
