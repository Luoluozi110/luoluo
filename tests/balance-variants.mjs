// 对照实验专用。只修改调用者传入的原始副本，不写回游戏配置。
export const swapCells = [
  [3,'ping','event'], [10,'ze','quiz'], [12,'ping','quiz'], [16,'ze','event'],
  [24,'ping','event'], [29,'ping','quiz'], [32,'ze','quiz'], [35,'ze','event'],
  [39,'ping','event'], [48,'ze','quiz'], [50,'ping','quiz'], [67,'ze','event']
];

export function setCellMix(board, interactive, selected = null) {
  const outer=board.rings.find(r=>r.id==='outer');
  for (const [id,before,after] of swapCells) {
    for (const list of [outer.cells,board.mainRing]) {
      const cell=list.find(c=>c.id===id);
      if (!cell || cell.phaseGate || cell.effect || ![before,after].includes(cell.type)) {
        throw Error('外圈待比较的格子已变更，索引 '+id);
      }
      cell.type=interactive && (!selected || selected.includes(id)) ? after : before;
    }
  }
  return board;
}

export function palaceVariant(raw) {
  const talent=raw.talents.find(item=>item.id==='T028');
  const values=[[4,3],[5,3],[6,4],[7,4],[8,5]];
  const set=(e,[entry,each])=>{e.startValue=entry+3*each;e.value=0;};
  talent.text='殿试策问，临轩而试。试验方案把旧版三场回复合并，入殿恢复 13 灵感。';
  set(talent.effect,values[0]);
  raw['talent-upgrade'].T028.levels.forEach(({effect},i)=>set(effect,values[i]));
  for (const [id,entry,each] of [['S16',5,4],['S47',3,2]]) {
    const syn=raw.synergies.find(s=>s.id===id);
    syn.desc=id==='S16'?'入殿恢复 17 灵感。殿试作品得分 +8%。':'入殿恢复 9 灵感。';
    set(syn.effects.find(e=>e.type==='palace_insp'),[entry,each]);
  }
  return raw;
}

export function poetryVariant(raw) {
  const poetry=raw.synergies.find(x=>x.id==='S24');
  poetry.desc='殿试以诗出战时得分 +24%。';
  poetry.effects=poetry.effects.filter(e=>e.type!=='on_win_bonus');
  poetry.effects.find(e=>e.type==='palace_pct').value=2400;
  return raw;
}

export function variantProject(raw,variant) {
  if (variant==='current') return raw;
  if (variant==='original' || variant==='interactive') {
    setCellMix(raw.board,variant==='interactive');
    return raw;
  }
  if (variant==='early-four') {
    setCellMix(raw.board,true,[3,12,29,35]);
    return raw;
  }
  if (variant==='qishi-test') {
    raw.schools.find(s=>s.id==='qishi').schoolMechanics.inspirationBonusRate=0;
    return raw;
  }
  if (variant==='extra-four') {
    raw.inspiration.extraDiceCost=4;
    return raw;
  }
  if (variant==='palace') return palaceVariant(raw);
  if (variant==='poetry') return poetryVariant(raw);
  throw Error('未知实验 '+variant);
}
