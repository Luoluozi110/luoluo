import storage from '../../../utils/storage.js';
import { exportCode, importCode } from '../../../engine/album.js';
import { confirmAction, home } from '../../../utils/navigation.js';
import { hasSavedRun } from '../../../utils/engine-runtime.js';
import { enableRanking } from '../../../utils/ranking.js';

Page({
  data: { hasRun:false, sound:true, online:false, usage:'', mode:'', code:'', error:'' },
  onShow() {
    this.refresh();
    this.unsubscribe = getApp().watchStatus(status => this.setData(status));
  },
  onHide() { this.unsubscribe?.(); },
  onUnload() { this.unsubscribe?.(); this.importText = ''; },
  back:home,
  refresh() {
    const usage = storage.usage();
    this.setData({
      hasRun:hasSavedRun(),
      sound:storage.getItem('sfxMuted') !== '1',
      usage:usage ? '已用 ' + usage.currentSize + ' / ' + usage.limitSize + ' KB' : '暂时无法查询空间',
    });
  },
  toggleSound(e) {
    if (!storage.setItem('sfxMuted', e.detail.value ? '0' : '1')) wx.showToast({title:'设置保存失败',icon:'none'});
    this.refresh();
  },
  toggleOnline() {
    if (this.data.online) getApp().setOnline(false);
    else enableRanking();
  },
  retry() { getApp().connect(); },
  update() { getApp().applyUpdate(); },
  close() {
    this.importText = '';
    this.setData({mode:'', code:'', error:''});
  },
  exportProgress() {
    this.close();
    try {
      const code = exportCode();
      if (code.length > 512 * 1024) throw new Error('存档码过长，请缩减存档后再导出');
      this.setData({mode:'export',code});
    } catch (err) { this.setData({error:err.message || '导出失败'}); }
  },
  copyProgress() {
    if (this.data.mode !== 'export' || !this.data.code) return;
    const fail = () => this.setData({error:'复制未完成，请长按存档码手动全选复制。'});
    if (typeof wx.setClipboardData !== 'function') return fail();
    wx.setClipboardData({data:this.data.code, fail, success:() => this.setData({error:''})});
  },
  importProgress() { this.close(); this.setData({mode:'import'}); },
  inputCode(e) { this.importText = e.detail.value; },
  replaceProgress() {
    const code = (this.importText || '').trim();
    if (!code) return this.setData({error:'请先粘贴完整的存档码'});
    confirmAction('用存档码替换本机进度？',
      '新版存档码会替换正式自动档、手动档、名篇、图鉴和传承。建议先导出当前进度。入门卷保留。', '确认导入', () => {
        try {
          const result = importCode(code);
          this.close();
          this.refresh();
          wx.showToast({title:result.legacy ? '已导入旧版名篇进度' : '进度已导入',icon:'none'});
        } catch (err) { this.setData({error:err.message || '请检查存档码'}); }
      });
  },
});
