import { Game } from './game.js';

// 仅保留教学局的邀请状态。演练不经过 doBattle / settleBattle，不会记战绩或派奖。
export function practiceOpponent(game) {
  if (!game?.s?.tutorial || game.s.over) return null;
  for (const group of game.cfg.npcs || []) {
    const npc = (group.npcs || []).find(n => n.id === 'zhou_xiaoman');
    if (npc) return npc;
  }
  return null;
}

export function canInvitePractice(game) {
  const s = game?.s, t = s?.tutorialState;
  return !!(t && !t.practiceOffered && !t.firstBattleSeen && s.turn === 3 &&
    !(s.battle?.win || s.battle?.draw || s.battle?.loss) && practiceOpponent(game));
}

export function createPracticeSession(game) {
  const npc = practiceOpponent(game);
  if (!npc) return null;
  // 固定练习题便于比较文体。经锁定实验文风后，首骰 5，第二骰 1。
  let seed = 50;
  const next = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const copy = new Game(game.cfg, { floatInspiration() {}, floatAttrs() {}, toast() {} }, next);
  copy.s = typeof structuredClone === 'function' ? structuredClone(game.s) : JSON.parse(JSON.stringify(game.s));
  copy.s.inspiration = 12;
  copy.masteryLevel = game.masteryLevel;
  const session = copy.createSession({
    npc, label: '课间试笔', topic: '雨后初晴', theme: 'shanshui'
  });
  session.practice = true;
  return session;
}
