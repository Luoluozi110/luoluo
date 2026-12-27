// 名胜、普通掉落、羁绊补位均从同一个合格集合抽取。组合补位只改变权重。
function phaseMatches(required, layout, phase) {
  if (!required) return true;
  // 存量编辑器仍导出 lap2。三圈从中圈的举人试开始，旧双圈保留原阶段值。
  if (required === 'lap2' && layout === 'concentric_spiral') {
    return phase === 'juren' || phase === 'jinshi';
  }
  return phase === required;
}

export function eligibleTalents(cfg, state, kind, excludeIds = []) {
  const owned = new Set([...state.passive, ...state.active].map(t => t.id));
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : []);
  return cfg.talents.filter(t => {
    if (!t || !t.id || owned.has(t.id) || excluded.has(t.id)) return false;
    if (kind && t.kind !== kind) return false;
    if (t.source === 'album' || t.source === 'sidequest' || t.effect?.type === 'reincarnate') return false;
    const a = t.acquire || {};
    if (a.minTurn != null && state.turn < Number(a.minTurn)) return false;
    if (a.maxInspiration != null && state.inspiration > Number(a.maxInspiration)) return false;
    if (a.minTalents != null && owned.size < Number(a.minTalents)) return false;
    if (a.minWins != null && (state.battle?.win || 0) < Number(a.minWins)) return false;
    if (!phaseMatches(a.phase, cfg.board?.layout, state.phase)) return false;
    if (a.excludeFlag && state.talentState?.flags?.[a.excludeFlag]) return false;
    excluded.add(t.id);
    return true;
  });
}

export function synergyCandidates(cfg, state, offers) {
  const owned = new Set([...state.passive, ...state.active].map(t => t.id));
  const oneAway = new Set();
  for (const sy of cfg.synergies || []) {
    const missing = (sy.members || []).filter(id => !owned.has(id));
    if (missing.length === 1) oneAway.add(missing[0]);
  }
  return eligibleTalents(cfg, state, undefined, offers.map(t => t.id))
    .filter(t => oneAway.has(t.id));
}

// 统一候选下标契约。null、空串和 false 都不能被数值转换成第一枚。
export function talentIndex(value, list) {
  return Number.isInteger(value) && value >= 0 && value < list.length ? value : -1;
}
