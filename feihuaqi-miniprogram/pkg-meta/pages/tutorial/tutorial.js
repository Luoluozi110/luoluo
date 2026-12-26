import { hasSavedRun, schoolChoices } from '../../../utils/engine-runtime.js';
import { loadRun, RUN_SAVE_TUTORIAL_KEY } from '../../../engine/save.js';
import { confirmAction, go, home } from '../../../utils/navigation.js';

Page({
  data:{ schools:[], school:'bowen', resume:false },
  onShow() {
    this.navigating = false;
    this.setData({ schools:schoolChoices(true), resume:hasSavedRun(true) });
  },
  back:home,
  startGame() { go(this, '/pages/school/school', true); },
  pick(e) {
    const school = e.currentTarget.dataset.id;
    if (this.data.schools.some(s => s.id === school)) this.setData({school});
  },
  start() {
    const begin = () => go(this, '/pages/game/game?tutorial=1&schoolId=' + encodeURIComponent(this.data.school), true);
    if (loadRun(RUN_SAVE_TUTORIAL_KEY)) {
      confirmAction('重开入门卷？','只替换教学进度。正式对局和手动存档都会保留。','重新试笔',begin);
    } else begin();
  },
  resume() { go(this, '/pages/game/game?tutorial=1&mode=continue', true); },
});
