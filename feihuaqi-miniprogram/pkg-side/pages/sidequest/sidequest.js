import { RAW_CONFIG } from '../../../engine/embed-config.js';

Page({
  data:{ routes:[], journal:null },
  onLoad() {
    const routes = RAW_CONFIG.sidequests.routes.map(r => ({
      id:r.id, name:r.name, intro:r.intro, axes:r.axis.join(' · '),
      acts:r.acts.map(a => a.title).join(' → '), battle:r.battleLabel, final:r.finalLabel,
    }));
    this.setData({routes});
    this.getOpenerEventChannel?.()?.on?.('journal', journal => this.setData({journal}));
  },
});
