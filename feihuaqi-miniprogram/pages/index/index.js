import { listRuns, RUN_SAVE_KEY, RUN_SAVE_MANUAL_KEY } from '../../engine/save.js';
import { loadStore } from '../../engine/album.js';
import { getSchool } from '../../utils/engine-runtime.js';
import { go } from '../../utils/navigation.js';

const SECTIONS = {
  album:'/pkg-codex/pages/album/album',
  codex:'/pkg-codex/pages/codex/codex',
  tutorial:'/pkg-meta/pages/tutorial/tutorial',
  settings:'/pkg-meta/pages/settings/settings',
  sidequest:'/pkg-side/pages/sidequest/sidequest',
  rank:'/pages/rank/rank',
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了，走一盘清静棋局';
  if (hour < 11) return '早安，选个流派开一局吧';
  if (hour < 14) return '午间小憩，来走几步科场棋';
  if (hour < 18) return '午后闲暇，挑个流派试试手';
  return '晚风正好，来下一局文心棋';
}

Page({
  data: { slots: [], greeting:'', games:0, best:0, cloudText:'', updateReady:false },
  onShow() {
    this.navigating = false;
    const app = getApp();
    const slots = listRuns().filter(r => !r.over && !r.tutorial).map(r => ({
      manual: r.manual, turn: r.turn, school: getSchool(r.schoolId)?.name || '旧卷',
      savedAt: r.savedAt,
    })).sort((a,b) => b.savedAt - a.savedAt);
    const { stats } = loadStore();
    this.setData({ slots, greeting:greeting(), games:stats.games, best:stats.maxTotal });
    this.unsubscribe = app.watchStatus(status => this.setData(status));
  },
  onHide() { this.unsubscribe?.(); },
  onUnload() { this.unsubscribe?.(); },
  update() { getApp().applyUpdate(); },
  startGame() { go(this, '/pages/school/school'); },
  continueGame(e) {
    const row = this.data.slots[Number(e.currentTarget.dataset.index)];
    if (!row) return;
    const slot = row.manual ? RUN_SAVE_MANUAL_KEY : RUN_SAVE_KEY;
    go(this, '/pages/game/game?mode=continue&slot=' + slot);
  },
  openSub(e) {
    const url = SECTIONS[e.currentTarget.dataset.key];
    if (url) go(this, url);
  },
  onShareAppMessage() {
    return { title:'一局文心棋，赴一场诗词殿试', path:'/pages/index/index?ch=share_card' };
  },
  onShareTimeline() { return { title:'文心棋 · 一路行棋，一卷成诗', query:'ch=timeline' }; },
});
