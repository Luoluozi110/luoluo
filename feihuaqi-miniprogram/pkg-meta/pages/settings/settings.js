import storage from '../../../utils/storage.js';
import { hasSavedRun } from '../../../utils/engine-runtime.js';

Page({
  data: {
    sfxMuted: false,
    hasRun: false,
  },
  onLoad() {
    this.syncState();
  },
  onShow() {
    this.syncState();
  },
  syncState() {
    this.setData({
      sfxMuted: storage.getItem('sfxMuted') === '1',
      hasRun: hasSavedRun(),
    });
  },
  toggleSfx() {
    const next = !this.data.sfxMuted;
    storage.setItem('sfxMuted', next ? '1' : '0');
    this.setData({ sfxMuted: next });
  },
  back() {
    wx.navigateBack();
  },
});
