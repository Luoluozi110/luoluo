import { ATTR_NAMES } from './rules.js';

export function talentEffectText(t) {
  const e = t.effect || {};
  const S = { shi: '诗', ci: '词', lian: '联', any: '任意' };
  switch (e.type) {
    case 'on_win_bonus': return `${S[e.style] || e.style}战获胜，心得 +${e.value}`;
    case 'fixed_dice': return `本场灵感骰固定为 ${e.value} 分，不受运气左右`;
    case 'planned_dice': return `回合掷移动骰前可指定 1—${e.maxValue || 6} 格；本局每次使用消耗递增（首用 ${e.baseCost || 5}，每次 +${e.costStep || 2}）`;
    case 'dice_mult': return `本场普通灵感骰每点乘区 +${e.value}%（高风险高回报）`;
    case 'dice_plus': return `灵感骰点数 +${e.value}`;
    case 'extra_dice_pct': {
      const pct = `每追加 1 枚灵感骰，作品乘区额外 +${Math.round((e.value || 0) * 100)}%`;
      const discount = Number(e.firstCostDiscount) || 0;
      return discount ? `首枚追加少耗 ${discount} 灵感；${pct}` : pct;
    }
    case 'extra_dice_chain': return `支付首枚续掷后自动续得第二枚骰；若自动骰不低于首枚续骰，得分 +${Math.round((e.value || 0) * 100)}%${e.refund ? `，并返还 ${e.refund} 灵感` : ''}`;
    case 'dice_transform':
      if (e.mode === 'first_floor') return `本场首枚灵感骰最低视为 ${e.floor || 4} 点，并禁止追加骰${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
      if (e.mode === 'polarize') return `至少两枚骰时，将最左最低骰化为 1、最右最高骰化为 6${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
      if (e.mode === 'lowest_to') return `将最低且不高于 ${e.maxPip || 3} 点的一骰化为 ${e.target || 6} 点`;
      return `将 ${e.count || 1} 枚不高于 ${e.threshold || 2} 点的最低骰抬高 ${e.value || 1} 点`;
    case 'dice_pattern': {
      const pct = n => `${Math.round((Number(n) || 0) * 100)}%`;
      let s = e.pattern === 'six' ? `每枚最终六点骰，得分 +${pct(e.value)}`
        : e.pattern === 'distinct' ? `每多一种不同点数，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚追加少耗 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'all_distinct' ? `${e.minDice || 3} 枚骰点各不相同，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚续掷少耗 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'low_then_high' ? `首骰 ≤${e.lowMax || 2} 后续骰 ≥${e.nextHighMin || 5}，得分 +${pct(e.value)}；低开时首枚续掷少耗 ${e.conditionalFirstCostDiscount || 0} 灵感`
        : e.pattern === 'ascending' ? `续骰逐枚递升，每次 +${pct(e.perStepValue)}；${e.fullDice || 3} 骰连升另 +${pct(e.fullValue)}`
        : e.pattern === 'first_last_equal' ? `至少两枚骰且首尾同点，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚追加少耗 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'low_and_high' ? `骰组同时有 ≤${e.lowMax || 2} 与 ≥${e.highMin || 5} 点，得分 +${pct(e.value)}`
        : e.pattern === 'single' ? `仅以一枚骰结算，得分 +${pct(e.value)}`
        : e.pattern === 'all_high' ? `全部骰不低于 ${e.minPip || 4} 点，得分 +${pct(e.value)}`
        : e.pattern === 'pair' ? `骰组出现同点，得分 +${pct(e.value)}`
        : e.pattern === 'total' ? `骰组总点不少于 ${e.threshold || 12}，得分 +${pct(e.value)}`
        : e.pattern === 'exact_total' ? `前 ${e.diceCount || 2} 骰合计恰为 ${e.total || 7} 点，得分 +${pct(e.value)}${e.firstExtraFree ? '；首枚续掷免费' : ''}`
        : e.pattern === 'total_multiple' ? `骰组总点数为 ${e.multiple || 7} 的倍数，得分 +${pct(e.value)}（不限制骰子枚数）`
        : e.pattern === 'total_tiers' ? (e.tiers || []).map(x => `总点 ≥${x.threshold}：+${pct(x.value)}`).join('；')
        : `每枚 ≥${e.highMin || 5} 点骰 +${pct(e.highValue)}；每枚 ≤${e.lowMax || 2} 点骰 ${pct(e.lowValue)}`;
      if (e.reward && Number(e.reward.value) > 0) {
        const rn = { insight: '心得', fragment: '成稿进度', page: '稿页', inspiration: '灵感' }[e.reward.type] || e.reward.type;
        s += `；触发后 ${rn} +${e.reward.value}${e.reward.perMatch === false ? '（每场一次）' : '（按命中数）'}`;
      }
      return s;
    }
    case 'syn_pct': return `论战得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'battle_history_pct': return e.condition === 'repeat_style' ? `沿用上一场文体，得分 +${Math.round((e.value || 0) * 100)}%${e.previousWinBonus ? `；上场获胜再 +${Math.round(e.previousWinBonus * 100)}%` : ''}` : e.condition === 'switch_style' ? `换用上一场不同文体，得分 +${Math.round((e.value || 0) * 100)}%${e.previousNonWinBonus ? `；上场未胜再 +${Math.round(e.previousNonWinBonus * 100)}%` : ''}` : `上一场平或负，得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'weakness_reward': return `首次命中对手公开破绽：${e.reward && e.reward.value ? `灵感 +${e.reward.value}` : ''}${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
    case 'seal_signature': return `支付灵感封住对手本场招牌；自身得分 ${Math.round((e.penalty || 0) * 100)}%`;
    case 'dice_commitment': return e.condition === 'none_paid' ? `本场不购买追加骰，得分 +${Math.round((e.value || 0) * 100)}%` : `本场恰购买一枚追加骰，得分 +${Math.round((e.value || 0) * 100)}%${e.firstCostDiscount ? `；首枚追加少耗 ${e.firstCostDiscount} 灵感` : ''}`;
    case 'restraint_pct': return `本场未发动主动文心，得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'style_switch_pct': return `换用不同于上一场的文体：得分 +${Math.round((e.value || 0) * 100)}%，心得 +${e.insight || 0}`;
    case 'streak_pct': return `同文风连捷达到 ${e.minStreak || 2} 场，得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'manuscript_pct': return `每持有 ${e.step || 2} 页稿本，得分 +${Math.round((e.value || 0) * 100)}%（上限 ${Math.round((e.cap || 0) * 100)}%）`;
    case 'copy_affinity': {
      const r = e.ratio != null ? e.ratio : 0.6;
      const parts = [`复制对手本场风格相性（${Math.round(r * 100)}%）`];
      if (e.revealIntent) parts.push('揭示对手意图');
      if (e.synergyPct) parts.push(`文风相合 +${Math.round((e.synergyPct || 0) * 100)}%`);
      if (e.themeFlat) parts.push(`通晓题材 +${Math.round((e.themeFlat || 0) * 100)}%`);
      if (e.convertPct) parts.push('相性化境');
      if (e.revealWeakness) parts.push('揭示破绽');
      return parts.join('；');
    }
    case 'borrow_signature': return `本场借对手招牌之强（${Math.round((e.fraction || 0) * 100)}%），敌愈强此招愈利`;
    case 'crit': return `${Math.round((e.chance || 0) * 100)}% 概率神来之笔，得分 ×${e.mult}`;
    case 'attr_flat': return Object.entries(e.attrs || {}).map(([k, v]) => `${ATTR_NAMES[k]} +${v}`).join('　');
    case 'unlock_lian': return '解除联力 8 点门槛';
    case 'palace_pct': {
      const entry = Number(e.startValue ?? e.startInspiration) || 0;
      return (entry > 0 ? '进入殿试，灵感 +' + entry + '。' : '') + '殿试作品得分 +' + Math.round((e.value || 0) * 100) + '%';
    }
    case 'insp_on_win': return `每场论战取胜，灵感 +${e.value || 0}`;
    case 'draw_bonus': return `平局时，心得 +${e.value || 0}`;
    case 'insp_on_talent': return `每获得一枚新文心，灵感 +${e.value || 0}`;
    case 'style_pct': return `以${S[e.style] || e.style}出战，得分 +${Math.round((e.value || 0) * 100)}%${e.singleDieBonus ? `；仅用一骰再 +${Math.round(e.singleDieBonus * 100)}%` : ''}`;
    case 'theme_pct': return `指定题材出战，得分 +${Math.round((e.value || 0) * 100)}%${e.reward ? `；触发后获得 ${e.reward.value || 0} ${e.reward.type || ''}` : ''}`;
    case 'streak_mult': return `气势连捷收益 ×${(1 + (e.value || 0)).toFixed(2)}`;
    case 'insp_floor': return `每场结算后灵感至少为 ${e.value || 0}`;
    case 'lucky_six': return `任一灵感骰掷出六点，本场得分 ×${e.mult || 0}`;
    case 'comeback': return `灵感 ≤${e.threshold || 0} 时，本场得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'armory_pct': return `每拥有 ${e.step || 0} 枚文心，六维算分属性 +${Math.round((e.value || 0) * 100)}%${e.cap ? `（上限 ${Math.round(e.cap * 100)}%）` : ''}`;
    case 'study_bonus': return `败北或平局时，心得 +${e.value || 0}${e.nextBattlePct ? `；下一场得分 +${Math.round(e.nextBattlePct * 100)}%` : ''}`;
    case 'palace_insp': {
      const entry = Number(e.startValue ?? e.startInspiration) || 0;
      const parts = [];
      if (entry > 0) parts.push('进入殿试，灵感 +' + entry);
      if (Number(e.value) > 0) parts.push('殿试开场，灵感 +' + e.value);
      if (Number(e.scorePct) > 0) parts.push('殿试作品得分 +' + Math.round(e.scorePct * 100) + '%');
      return parts.join('。') || '殿试灵感 +0';
    }
    case 'start_insp': return `获得时，灵感一次性 +${e.value || 0}`;
    case 'insp_turn_regen': return `持有时，每回合开始恢复灵感 +${e.value || 0}${e.thresholdRatio ? `（低于上限 ${Math.round(e.thresholdRatio * 100)}% 时）` : ''}${e.onTalent ? `；新得文心时 +${e.onTalent}` : ''}`;
    case 'insp_on_quiz': return `答对/完成抉择额外 +${e.value || 0} 灵感（每局最多 ${e.maxTriggers || 0} 次）`;
    case 'insp_battle_recover': return `战后灵感 ≤${e.threshold || 0} 时恢复 ${e.value || 0}（每局最多 ${e.maxTriggers || 0} 次）`;
    case 'insp_max': return `获得时，本局灵感上限永久 +${e.value || 0}${e.fillRatio ? `，并立即补充扩容量的 ${Math.round(e.fillRatio * 100)}%` : ''}（同类扩容互斥）`;
    case 'reincarnate': return `${e.startInspiration ? `获得时灵感 +${e.startInspiration}；` : ''}殿试结算时若剩余灵感 ≥ ${Number(e.inspThreshold) || 0}，下一局继承本局属性的 ${Math.round((Number(e.attrRatio) || 0) * 100)}%，并保留此文心与当前等级`;
    default: return t.desc || '效果由配置定义';
  }
}
