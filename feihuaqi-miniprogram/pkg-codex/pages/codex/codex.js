import { cardPicker } from '../../../utils/card-picker.js';
import { loadStore, MASTERY_THRESHOLDS, masteryLevelName } from '../../../engine/album.js';
import { listSchools } from '../../../utils/engine-runtime.js';

Page({
  ...cardPicker,
  data:{ cards:[], expandedId:'', mastery:[], showLocked:true },
  onShow() {
    this.refresh();
    const { mastery, stats } = loadStore();
    this.setData({ stats, mastery:listSchools().map(s => {
      const m = mastery[s.id] || {level:1, xp:0};
      return { id:s.id, name:s.name, title:masteryLevelName(m.level),
        level:m.level, xp:m.xp, next:MASTERY_THRESHOLDS[m.level] || 0 };
    }) });
  },
});
