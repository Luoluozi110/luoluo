// 只投影公开路径。既不读取随机数，也不抽题、抽事件或提前选择对手。
const EXAMS = {xiucai:'秀才试',juren:'举人试',jinshi:'进士试'};
const LABELS = {
  start:['始','起点'], ping:['平','平韵格 · 回复灵感'], ze:['仄','仄韵格 · 提升基本功'],
  sky:['天','天象格 · 触发持续数回合的场地效果'], quiz:['题','考题格 · 答题或创作选择，赢属性与灵感'],
  event:['遇','奇遇格 · 落地触发随机事件'], mingjing:['胜','名胜格 · 可花灵感三选一挑文心，或开启支线'],
  landmark:['胜','名胜格 · 可花灵感三选一挑文心，或开启支线'], battle:['战','论战格 · 与对手比拼诗词联（应战扣灵感）'],
  gate:['试','晋阶试'], palace:['殿','进入殿试'], next:['转','进入下一圈后揭晓']
};

function describe(cell, steps, cellId, gate, state) {
  const type = cell.phaseGate ? 'gate' : cell.type;
  const [symbol, description] = LABELS[type] || ['·','落格后揭晓'];
  const remaining = gate ? steps - gate.steps : 0;
  const before = remaining > 0 ? '先过' + gate.exam + '，再走 ' + remaining + ' 步。' : '';
  const title = type === 'battle' && state.sideQuest?.stage === 'climax'
    ? '支线决战，替代本次普通论战' : description;
  return {steps,cellId,type,symbol,name:cell.name || title,
    hint:before + (type === 'gate' ? gate?.exam + '，路过必考' : title)};
}

export function routePreview(board, state) {
  if (!board || !state || state.over || state.phase === 'palace' ||
      state.ringId === (board.hiddenFinalRing?.id || 'secret')) return null;
  const spiral = board.layout === 'concentric_spiral';
  const route = spiral ? board.routeCells || board.mainRing || [] : board.mainRing || [];
  const branch = !spiral && state.track === 'branch' && board.branches?.[state.branchId];
  if (!spiral && state.track === 'branch' && !branch?.cells?.length) return null;
  if (!route.length && !branch) return null;
  const current = Number(spiral ? state.routeIndex ?? state.pos : state.pos) || 0;
  const ring = route[current]?.ring || state.ringId;
  let next = null;
  if (spiral) {
    const at = route.findIndex((c,i) => i > current && c.phaseGate && !state.phaseGateSeen?.[c.phaseGate.phase]);
    next = at === -1
      ? {steps:route.length-current, exam:'殿试', name:'殿试'}
      : {steps:at-current, exam:EXAMS[route[at].phaseGate.phase] || '晋阶试', name:route[at].name};
  }
  const planned = state.plannedMoveDice == null ? null : Math.min(6,Math.max(1,Number(state.plannedMoveDice)||6));
  const choices = [];
  for (let steps=1; steps<=6; steps++) {
    if (planned !== null && steps !== planned) continue;
    if (branch) {
      const index = Math.min((Number(state.branchIndex)||0)+steps,branch.cells.length-1);
      const id = branch.cells[index], cell = board.cellById?.get(id);
      if (cell) choices.push(describe(cell,steps,id,null,state));
      continue;
    }
    const index = current + steps;
    const gate = next && next.steps <= steps && next.exam !== '殿试' ? next : null;
    if (spiral ? index >= route.length : (state.lap || 1) + Math.floor(index/route.length) > (board.laps || 1)) {
      choices.push(describe({type:'palace',name:'殿试'},steps,null,gate,state));
      continue;
    }
    const at = index % route.length, cell = route[at];
    if (spiral && cell.ring !== ring && !cell.phaseGate) {
      choices.push(describe({type:'next',name:'入圈后揭晓'},steps,null,gate,state));
      continue;
    }
    const id = spiral ? board.route?.[at]?.cellId ?? at : cell.id;
    choices.push(describe(cell,steps,id,gate,state));
  }
  return choices.length ? {next,planned,choices,turn:Number(state.turn)||0} : null;
}
