import { cardPicker } from '../../utils/card-picker.js';
import { getSchool } from '../../utils/engine-runtime.js';
import { loadRun, RUN_SAVE_KEY } from '../../engine/save.js';
import { confirmAction, decodeParam, go, home } from '../../utils/navigation.js';
import storage from '../../utils/storage.js';

Page({
  ...cardPicker,
  data: { schoolName:'', schoolId:'', cards:[], playerName:'', expandedId:'', showLocked:false },
  onLoad(query) {
    const school = getSchool(decodeParam(query?.schoolId));
    if (!school) return home();
    this.setData({ schoolId:school.id, schoolName:school.name, playerName:storage.getItem('playerName') || '' });
  },
  onShow() { this.navigating = false; this.refresh(); },
  toggleLocked() { this.setData({showLocked:!this.data.showLocked}); },
  onNameInput(e) { this.setData({playerName:e.detail.value}); },
  back() { wx.navigateBack(); },
  start() {
    if (!this.data.schoolId || this.navigating) return;
    const begin = () => {
      const name = String(this.data.playerName || '').trim().slice(0,12).replace(/[\uD800-\uDBFF]$/, '');
      storage.setItem('playerName',name);
      go(this, '/pages/game/game?schoolId=' + encodeURIComponent(this.data.schoolId) + '&name=' + encodeURIComponent(name), true);
    };
    if (loadRun(RUN_SAVE_KEY)) {
      confirmAction('替换自动存档？', '新局将替换上一次自动保存的进度。手动存档和入门卷不受影响。', '开始新局', begin);
    } else begin();
  },
});
