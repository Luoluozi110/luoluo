import { schoolChoices } from '../../utils/engine-runtime.js';
import { go, home } from '../../utils/navigation.js';

Page({
  data: { schools:[] },
  onShow() {
    this.navigating = false;
    this.setData({ schools:schoolChoices() });
  },
  choose(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.schools.some(s => s.id === id)) go(this, '/pages/loadout/loadout?schoolId=' + encodeURIComponent(id));
  },
  back: home,
});
