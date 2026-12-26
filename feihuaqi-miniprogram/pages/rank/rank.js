import { call } from '../../utils/cloud.js';
import { loadStore } from '../../engine/album.js';
import { enableRanking } from '../../utils/ranking.js';
import { home } from '../../utils/navigation.js';

Page({
  data:{ list:[], me:null, page:0, loading:false, finished:false,
    online:false, errorText:'', myLocalBest:0 },
  onShow() {
    this.closed = false;
    this.setData({myLocalBest:loadStore().stats.maxTotal, online:getApp().globalData.online});
    if (this.data.online) this.load(1);
  },
  onHide() { this.closed = true; this.requestId = (this.requestId || 0) + 1; },
  onUnload() { this.closed = true; },
  enable() {
    enableRanking(() => {
      if (this.closed) return;
      this.setData({online:getApp().globalData.online});
      if (this.data.online) this.load(1);
    });
  },
  onPullDownRefresh() {
    return this.load(1).finally(() => wx.stopPullDownRefresh());
  },
  onReachBottom() {
    if (!this.data.finished && !this.data.loading && !this.data.errorText) this.load(this.data.page + 1);
  },
  async load(page) {
    const app = getApp();
    if (!app.globalData.online || this.closed) return;
    const id = this.requestId = (this.requestId || 0) + 1;
    this.setData({loading:true,errorText:''});
    try {
      if (!app.globalData.cloudReady && !await app.connect()) throw new Error('offline');
      if (this.closed || id !== this.requestId) return;
      const res = await call('getRank',{page});
      if (this.closed || id !== this.requestId) return;
      if (!Array.isArray(res.list)) throw new Error('invalid rank response');
      const list = page === 1 ? res.list : this.data.list.concat(res.list);
      this.setData({list,me:res.me || null,page,loading:false,finished:res.list.length < 20});
    } catch (_) {
      if (this.closed || id !== this.requestId) return;
      this.setData({loading:false,errorText:'未能读取文榜，已保留本机战绩'});
    }
  },
  retry() { this.load(1); },
  back:home,
});
