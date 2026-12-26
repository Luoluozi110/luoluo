import { loadCodex, FOE_SEP, FOE_LEVEL_NAMES } from '../../../engine/codex.js';
import { buildConfig } from '../../../utils/engine-runtime.js';
import { talentEffectText } from '../../../engine/talent-text.js';

const TABS = { talents:'文心', synergies:'羁绊', foes:'对手', sky:'天象' };

export function collections(cfg, book) {
  const entry = (id, name, desc, seen) => ({id,name:seen ? name : '尚未发现', desc:seen ? desc : '',seen});
  const talents = cfg.talents.map(t => {
    const level = book.talentLevels[t.id] || 1;
    const upgraded = cfg.talentUpgradeById.get(t.id)?.levels?.[level-1];
    return entry(t.id, t.name + ' · ' + level + ' 级', talentEffectText({...t,...upgraded}), book.talents.includes(t.id));
  });
  const synergies = cfg.synergies.map(s => {
    const members = s.members.map(id => cfg.talentById.get(id)?.name || '未识文心');
    return entry(s.id, s.name, members.join('、') + '。' + s.desc, book.synergies.includes(s.id));
  });
  const sky = cfg.sky.map(s => entry(s.id,s.name,s.text,book.sky.includes(s.id)));
  const foes = book.foes.map(key => {
    const [id,name] = key.split(FOE_SEP);
    const stats = book.foeStats[key] || {};
    const info = book.foeCognition[id];
    return entry(key, name || id, [FOE_LEVEL_NAMES[info?.level || 1], '胜 ' + (stats.w||0),
      '平 ' + (stats.d||0), '负 ' + (stats.l||0), '破招 ' + (info?.weaknessHits||0)].join(' · '), true);
  });
  return {talents,synergies,foes,sky};
}

Page({
  data:{tabs:[],key:'talents',entries:[],missing:0},
  onShow() {
    this.library = collections(buildConfig(), loadCodex());
    const tabs = Object.keys(TABS).map(key => ({
      key, name:TABS[key], count:this.library[key].filter(e => e.seen).length,
    }));
    this.setData({tabs});
    this.showBook(this.data.key);
  },
  select(e) { this.showBook(e.currentTarget.dataset.key); },
  showBook(key) {
    const book = this.library[key];
    if (!Array.isArray(book)) return;
    const entries = book.filter(e => e.seen);
    this.setData({key,entries,missing:book.length - entries.length});
  },
});
