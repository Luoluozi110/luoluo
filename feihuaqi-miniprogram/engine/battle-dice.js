import * as R from './rules.js';

export function transformDice(dice, battleTalents) {
  const rawDicePips = (Array.isArray(dice) ? dice.slice() : [Number(dice) || 1])
    .map(v => Math.max(1, Math.min(6, Number(v) || 1)));
  const dicePips = rawDicePips.slice();
  const diceTransformNotes = [];
  for (const t of battleTalents) {
    const ef = t.effect || {};
    if (ef.type !== 'dice_transform') continue;
    if (ef.mode === 'low_lift') {
      const threshold = Math.max(1, Math.min(6, Number(ef.threshold) || 2));
      const count = Math.max(1, Number(ef.count) || 1);
      const lift = Math.max(1, Number(ef.value) || 1);
      const targets = dicePips.map((pip, i) => ({ pip, i })).filter(x => x.pip <= threshold)
        .sort((a, b) => a.pip - b.pip || a.i - b.i).slice(0, count);
      for (const x of targets) {
        const before = dicePips[x.i];
        dicePips[x.i] = Math.min(6, before + lift);
        diceTransformNotes.push(`文心·${t.name} ${before}→${dicePips[x.i]}`);
      }
    } else if (ef.mode === 'first_floor') {
      const floor = Math.max(1, Math.min(6, Number(ef.floor) || 4));
      if (dicePips[0] < floor) {
        const before = dicePips[0];
        dicePips[0] = floor;
        diceTransformNotes.push(`文心·${t.name} 首骰 ${before}→${floor}`);
      }
    } else if (ef.mode === 'lowest_to') {
      const maxPip = Math.max(1, Math.min(6, Number(ef.maxPip) || 3));
      const target = Math.max(1, Math.min(6, Number(ef.target) || 6));
      let index = 0;
      for (let i = 1; i < dicePips.length; i++) if (dicePips[i] < dicePips[index]) index = i;
      if (dicePips[index] <= maxPip && dicePips[index] < target) {
        const before = dicePips[index];
        dicePips[index] = target;
        diceTransformNotes.push(`文心·${t.name} ${before}→${target}`);
      }
    } else if (ef.mode === 'polarize' && dicePips.length >= Math.max(2, Number(ef.minDice) || 2)) {
      let low = 0, high = 0;
      for (let i = 1; i < dicePips.length; i++) {
        if (dicePips[i] < dicePips[low]) low = i;
        if (dicePips[i] >= dicePips[high]) high = i;
      }
      if (low !== high) {
        const beforeLow = dicePips[low], beforeHigh = dicePips[high];
        dicePips[low] = 1; dicePips[high] = 6;
        diceTransformNotes.push(`文心·${t.name} ${beforeLow}→1，${beforeHigh}→6`);
      }
    }
  }
  return { rawDicePips, dicePips, diceTransformNotes };
}

// 玩家已知的骰面、文心与门派修正。预览和收笔共用，不接触对手，也不掷骰。
export function diceProfile(game, session, style, raw) {
  const passives = session.passiveTalents || game.s.passive || [];
  const active = session.usedActive || [];
  const talents = [...passives, ...active];
  const changed = transformDice(raw, talents);
  const { dicePips, diceTransformNotes } = changed;
  let dicePlus = 0, diceMult = R.BATTLE_COEF.diceMult, diceFixed = null;
  for (const t of talents) {
    const ef = t.effect || {};
    if (ef.type === 'dice_plus') dicePlus += Number(ef.value) || 0;
    if (ef.type === 'dice_mult') diceMult = Number(ef.value) || R.BATTLE_COEF.diceMult;
    if (ef.type === 'fixed_dice' && active.includes(t)) diceFixed = Number(ef.value) || 0;
  }
  const ctx = { style, lastStyle: session.lastStyle, theme: session.theme,
    phase: session.isPalace ? 'palace' : game.s.phase, usedTalents: active };
  for (const sy of game.synergySet()) for (const ef of (sy.effects || [])) {
    if (ef.type === 'dice_plus' && game.synergyWhenMatches(ef, ctx)) dicePlus += Number(ef.value) || 0;
  }
  const mech = game.schoolMechanics();
  if (diceFixed == null && mech.type === 'cizong_bi') {
    dicePlus += Math.min(Number(mech.creativeDicePlus) || 0, Number(mech.freeDiceCap) || 5);
  }
  const dicePct = Number(game.cfg.inspiration?.dicePct) || R.BATTLE_COEF.dicePct;
  const profile = diceFixed == null
    ? R.styleDiceScore(style, dicePips, session.styleSystem || game.styleConfig(), diceMult, dicePlus, dicePct)
    : { score: diceFixed, pct: null, pctDetail: `固定发挥 ${diceFixed} 分` };
  if (diceTransformNotes.length && diceFixed == null) {
    const note = '；' + diceTransformNotes.join('，');
    profile.detail += note;
    profile.pctDetail += note;
  }
  return { ...changed, dicePlus, diceMult, diceFixed, profile };
}

const pct = value => Math.round(value * 100);
const isPolarize = t => t.effect?.type === 'dice_transform' && t.effect.mode === 'polarize';

function reasonFor(session, out, summary) {
  const wea = out.mech?.wea;
  const sig = session.npc?.mech?.signature;
  const name = (sig?.main || sig)?.name;
  if (wea?.hit && name && out.mech?.tri?.level === 'main') {
    if (wea.retention === 0) return `你用${R.STYLE_NAMES[out.style]}体克制对手，「${name}」未生效。`;
    if (wea.retention > 0 && wea.retention < 1) return `你命中了对手破绽，「${name}」只剩 ${pct(wea.retention)}% 效果。`;
  }
  if (wea?.hit) return `你用${R.STYLE_NAMES[out.style]}体命中了对手破绽。`;
  if (summary.fixed != null) return `本场使用固定骰，灵感骰直接计 ${summary.fixed} 分。`;
  if (summary.raw.length > 1) return `追加花费 ${summary.spent} 灵感，骰面 +${summary.pct}%，追加另使作品 +${summary.extraPct}%。`;
  return `你只用 1 枚骰收笔，${out.style === 'shi' ? '触发诗体「一气」，' : ''}骰面 +${summary.pct}%，省下了追加灵感。`;
}

// 每个会话只有一个指令入口。revision 是呈现此按钮时的版本，旧按钮不能再扣费。
export function createBattleDice(game, session) {
  const cap = game.cfg.inspiration?.maxExtraDice;
  const max = Number.isSafeInteger(cap) && cap >= 0 ? cap : 2;
  const raw = [], history = [];
  let style, manner, revision = 0, closed = false, busy = false, outcome;
  const run = game.s, turn = run.turn, seq = run.schoolState?.battleSeq;
  const live = () => game.s === run && !run.over && turn === run.turn && seq === run.schoolState?.battleSeq;
  const ready = rev => live() && !closed && !busy && rev === revision && !!style;
  const talents = () => session.activeTalents.filter(t => !session.usedActive.some(u => u.id === t.id));

  function view() {
    const count = Math.max(0, raw.length - 1);
    const cost = style ? session.extraDiceCost(style, Math.max(1, raw.length), raw) : 0;
    const left = session.inspiration;
    const effects = session.usedActive.map(t => t.effect || {});
    const fixed = effects.some(ef => ef.type === 'fixed_dice');
    const blocked = effects.some(ef => ef.type === 'dice_transform' && ef.mode === 'first_floor');
    const reason = fixed ? '本场固定骰，不可追加' : blocked ? '文心限制本场不能追加' : count >= max ? '已达本场追加上限'
      : left < cost ? `灵感不足（需 ${cost} 点）` : '';
    const pred = raw.length ? diceProfile(game, session, style, raw) : null;
    const mod = n => fixed ? 0 : pct(session.extraDicePct(n));
    const t = talents().find(isPolarize);
    const polarize = t && !fixed && raw.length >= Math.max(2, Number(t.effect.minDice) || 2)
      && left >= session.activeCost(t.id) ? { id: t.id, name: t.name, cost: session.activeCost(t.id) } : null;
    const chain = count === 0 && max >= 2 && effects.some(ef => ef.type === 'extra_dice_chain');
    const canExtra = !closed && raw.length > 0 && !reason;
    const nextPct = mod(count + (chain ? 2 : 1));
    const detail = pred?.profile.pctDetail || '';
    const advice = !canExtra ? reason : [
      style === 'shi' && count === 0 ? '追加后会失去诗体单骰「一气」加成' : '',
      chain ? '文心会免费多送 1 枚骰' : '',
      `追加后作品额外 +${nextPct}%，新骰点数随机`
    ].filter(Boolean).join('；');
    return {
      revision, raw: raw.slice(), pips: pred?.dicePips || [], count, max, left, cost,
      after: canExtra ? left - cost : null, canExtra, reason, polarize, advice,
      fixed: pred?.diceFixed ?? null, pct: pred?.profile.pct == null ? null : pct(pred.profile.pct),
      detail, extraPct: mod(count), nextPct, spent: history.reduce((n, h) => n + (h.type === 'extra' ? h.cost : 0), 0),
      history: history.map(h => ({...h, rolls: h.rolls.slice()}))
    };
  }

  function commit(type, cost, action) {
    busy = true;
    const before = session.inspiration, start = raw.length;
    try {
      if (!action()) return null;
      history.push({ type, cost, before, after: session.inspiration, rolls: raw.slice(start) });
      revision++;
      return view();
    } finally { busy = false; }
  }

  return {
    view,
    begin(st, mn) {
      if (style || !live() || !R.CREATIVE_KEYS.includes(st) || !session.canUseStyle(st) || !session.manners.includes(mn)) return null;
      style = st;
      manner = mn;
      return view();
    },
    first(rev) {
      if (!ready(rev) || raw.length) return null;
      return commit('first', 0, () => {
        raw.push(session.plannedDice != null ? Math.max(1, Math.min(6, Number(session.plannedDice) || 6)) : game.d6());
        session.plannedDice = null;
        return true;
      });
    },
    append(rev) {
      if (!ready(rev)) return null;
      const quote = view();
      if (!quote.canExtra) return null;
      return commit('extra', quote.cost, () => {
        if (!session.spendExtraDice(quote.cost)) return false;
        raw.push(game.d6());
        if (raw.length === 2 && max >= 2 && session.useExtraDiceChain()) raw.push(game.d6());
        return true;
      });
    },
    polarize(rev) {
      if (!ready(rev)) return null;
      const t = view().polarize;
      return t ? commit('polarize', t.cost, () => session.useActive(t.id)) : null;
    },
    finish(rev) {
      if (closed && rev === revision) return outcome || null;
      if (!ready(rev) || !raw.length) return null;
      const summary = view();
      closed = true;
      outcome = session.resolve(style, manner, raw.slice());
      outcome.receipt = {
        battleId: session.battleId, style, manner, moves: summary.history,
        spent: summary.spent, left: summary.left, raw: summary.raw, pips: summary.pips,
        pct: summary.pct, extraPct: summary.extraPct, fixed: summary.fixed,
        actives: session.usedActive.map(t => ({id:t.id, cost:session.activeCost(t.id)})),
        self: outcome.selfCalc.total, opponent: outcome.oppCalc.total,
        explanation: reasonFor(session, outcome, summary)
      };
      return outcome;
    }
  };
}
