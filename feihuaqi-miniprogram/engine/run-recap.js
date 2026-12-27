import { conversionLines } from './school-conversion.js';
import { STYLE_NAMES } from './rules.js';

function count(value) {
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value,999) : 0;
}

export function normalizeRecap(raw) {
  const play = raw?.play;
  return {
    singleWins: count(raw?.singleWins), added: count(raw?.added),
    play: play && typeof play.line === 'string' && typeof play.explanation === 'string'
      ? { weight:count(play.weight), line:play.line.slice(0,110), explanation:play.explanation.slice(0,180) }
      : null
  };
}

// 只采纳已结算战斗的收据。保存一个代表回合和两个计数，快进、读档都无需重算。
export function rememberBattle(state, session, outcome) {
  const r = outcome.receipt;
  if (!r?.raw?.length || !r.explanation || !STYLE_NAMES[outcome.style]) return;
  const recap = state.recap = normalizeRecap(state.recap);
  const single = r.raw.length === 1;
  if (single && outcome.result === 'win') recap.singleWins++;
  if (!single) recap.added++;
  const countered = outcome.mech?.wea?.hit === true;
  const weight = (countered ? 8 : 0) + (outcome.upset ? 4 : 0) + (single ? 0 : 2) + (outcome.result === 'win' ? 1 : 0);
  if (recap.play && recap.play.weight >= weight) return;
  const foe = session.npc.fullName || session.npc.name || '对手';
  const style = STYLE_NAMES[outcome.style];
  const action = single ? '单骰收笔' : `追加耗费 ${r.spent} 灵感`;
  const result = ({win:'胜',draw:'平',lose:'负'})[outcome.result] || '';
  recap.play = {weight, line:`第 ${state.turn} 回合 · 对阵${foe} · ${style} · ${action} · ${r.self} 比 ${r.opponent} ${result}`,
    explanation:r.explanation};
}

export function runRecap(state) {
  const {singleWins,added,play} = normalizeRecap(state.recap);
  let suggestion = '';
  if (singleWins >= 2 && added === 0) {
    suggestion = `本局有 ${singleWins} 场单骰取胜。下局试试词，首骰偏低时看看追加要花多少灵感。`;
  } else if (added >= 2) {
    suggestion = `本局有 ${added} 场追加过骰子。下局试试诗，首骰较高时直接收笔，保住「一气」。`;
  }
  const inquiries=conversionLines(state);
  return inquiries.length ? {play, suggestion, inquiries} : {play, suggestion};
}
