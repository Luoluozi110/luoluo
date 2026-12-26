import { ATTR_NAMES } from './rules.js';

export function talentEffectText(t) {
  const e = t.effect || {};
  const S = { shi: '诗', ci: '词', lian: '联', any: '任意' };
  switch (e.type) {
    case 'on_win_bonus': return `${S[e.style] || e.style}战获胜，心得 +${e.value}`;
    case 'fixed_dice': return `本场灵感骰固定计 ${e.value} 分`;
    case 'planned_dice': return `掷移动骰前可指定走 1～${e.maxValue || 6} 格；首次耗 ${e.baseCost || 5} 灵感，之后每次多耗 ${e.costStep || 2} 点`;
    case 'dice_mult': return `本场普通灵感骰每点加成提高为 +${e.value}%`;
    case 'dice_plus': return `灵感骰点数 +${e.value}`;
    case 'extra_dice_pct': {
      const pct = `每追加 1 枚灵感骰，作品得分额外 +${Math.round((e.value || 0) * 100)}%`;
      const discount = Number(e.firstCostDiscount) || 0;
      return discount ? `首枚追加少花 ${discount} 灵感；${pct}` : pct;
    }
    case 'extra_dice_chain': return `首次花灵感追加时免费多送 1 枚骰；赠送骰点数不低于首枚追加骰时，得分 +${Math.round((e.value || 0) * 100)}%${e.refund ? `，并返还 ${e.refund} 灵感` : ''}`;
    case 'dice_transform':
      if (e.mode === 'first_floor') return `本场首枚灵感骰保底 ${e.floor || 4} 点，且本场不能追加骰${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
      if (e.mode === 'polarize') return `至少有 2 枚骰时，把最左最低骰变为 1 点、最右最高骰变为 6 点${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
      if (e.mode === 'lowest_to') return `把最低且不超过 ${e.maxPip || 3} 点的一枚骰变为 ${e.target || 6} 点`;
      return `把 ${e.count || 1} 枚不超过 ${e.threshold || 2} 点的最低骰提高 ${e.value || 1} 点`;
    case 'dice_pattern': {
      const pct = n => `${Math.round((Number(n) || 0) * 100)}%`;
      let s = e.pattern === 'six' ? `每有一枚 6 点骰，得分 +${pct(e.value)}`
        : e.pattern === 'distinct' ? `每多一种不同点数，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚追加少花 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'all_distinct' ? `${e.minDice || 3} 枚骰点数各不相同，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚追加少花 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'low_then_high' ? `首骰 ≤${e.lowMax || 2} 点且后续有 ≥${e.nextHighMin || 5} 点，得分 +${pct(e.value)}；首骰低点时首次追加少花 ${e.conditionalFirstCostDiscount || 0} 灵感`
        : e.pattern === 'ascending' ? `追加骰点数逐枚升高，每次 +${pct(e.perStepValue)}；满 ${e.fullDice || 3} 骰连升再 +${pct(e.fullValue)}`
        : e.pattern === 'first_last_equal' ? `至少两枚骰且首尾同点，得分 +${pct(e.value)}${e.firstCostDiscount ? `；首枚追加少花 ${e.firstCostDiscount} 灵感` : ''}`
        : e.pattern === 'low_and_high' ? `骰组同时有 ≤${e.lowMax || 2} 点与 ≥${e.highMin || 5} 点，得分 +${pct(e.value)}`
        : e.pattern === 'single' ? `只用 1 枚骰收笔结算，得分 +${pct(e.value)}`
        : e.pattern === 'all_high' ? `所有骰子均不低于 ${e.minPip || 4} 点，得分 +${pct(e.value)}`
        : e.pattern === 'pair' ? `骰组中有相同点数，得分 +${pct(e.value)}`
        : e.pattern === 'total' ? `骰组总点数不少于 ${e.threshold || 12} 点，得分 +${pct(e.value)}`
        : e.pattern === 'exact_total' ? `前 ${e.diceCount || 2} 枚骰合计恰好 ${e.total || 7} 点，得分 +${pct(e.value)}${e.firstExtraFree ? '；首次追加免费' : ''}`
        : e.pattern === 'total_multiple' ? `骰组总点数为 ${e.multiple || 7} 的倍数，得分 +${pct(e.value)}（不限枚数）`
        : e.pattern === 'total_tiers' ? (e.tiers || []).map(x => `总点数 ≥${x.threshold}：+${pct(x.value)}`).join('；')
        : `每枚 ≥${e.highMin || 5} 点骰 +${pct(e.highValue)}；每枚 ≤${e.lowMax || 2} 点骰 ${pct(e.lowValue)}`;
      if (e.reward && Number(e.reward.value) > 0) {
        const rn = { insight: '心得', fragment: '成稿进度', page: '稿页', inspiration: '灵感' }[e.reward.type] || e.reward.type;
        s += `；触发后 ${rn} +${e.reward.value}${e.reward.perMatch === false ? '（每场一次）' : '（按命中数计）'}`;
      }
      return s;
    }
    case 'syn_pct': return `论战得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'battle_history_pct': return e.condition === 'repeat_style'
      ? `继续使用上一场文体，得分 +${Math.round((e.value || 0) * 100)}%${e.previousWinBonus ? `；上场获胜再 +${Math.round(e.previousWinBonus * 100)}%` : ''}`
      : e.condition === 'switch_style'
        ? `换用跟上一场不同的文体，得分 +${Math.round((e.value || 0) * 100)}%${e.previousNonWinBonus ? `；上场未胜再 +${Math.round(e.previousNonWinBonus * 100)}%` : ''}`
        : `上一场打平或落败，本场得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'weakness_reward': return `首次命中对手公开破绽：${e.reward && e.reward.value ? `灵感 +${e.reward.value}` : ''}${e.value ? `；得分 +${Math.round(e.value * 100)}%` : ''}`;
    case 'seal_signature': return `花灵感直接封住对手本场招牌；我方得分 ${Math.round((e.penalty || 0) * 100)}%`;
    case 'dice_commitment': return e.condition === 'none_paid'
      ? `本场不花灵感追加骰，得分 +${Math.round((e.value || 0) * 100)}%`
      : `本场恰好花灵感追加 1 枚骰，得分 +${Math.round((e.value || 0) * 100)}%${e.firstCostDiscount ? `；首枚追加少花 ${e.firstCostDiscount} 灵感` : ''}`;
    case 'restraint_pct': return `本场未发动主动文心，得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'style_switch_pct': return `换用不同于上一场的文体：得分 +${Math.round((e.value || 0) * 100)}%，心得 +${e.insight || 0}`;
    case 'streak_pct': return `同文风连捷达到 ${e.minStreak || 2} 场，得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'manuscript_pct': return `每持有 ${e.step || 2} 张稿页，得分 +${Math.round((e.value || 0) * 100)}%（最多 +${Math.round((e.cap || 0) * 100)}%）`;
    case 'copy_affinity': {
      const r = e.ratio != null ? e.ratio : 0.6;
      const parts = [`复制对手本场文风相性的 ${Math.round(r * 100)}%`];
      if (e.revealIntent) parts.push('提前看清对手意图');
      if (e.synergyPct) parts.push(`同文风时得分 +${Math.round((e.synergyPct || 0) * 100)}%`);
      if (e.themeFlat) parts.push(`全题材得分 +${Math.round((e.themeFlat || 0) * 100)}%`);
      if (e.convertPct) parts.push('溢出相性转为得分加成');
      if (e.revealWeakness) parts.push('揭示对手破绽');
      return parts.join('；');
    }
    case 'borrow_signature': return `按对手本场招牌强度的 ${Math.round((e.fraction || 0) * 100)}% 为我方加分`;
    case 'crit': return `${Math.round((e.chance || 0) * 100)}% 概率触发神来之笔，本场总分 ×${e.mult}`;
    case 'attr_flat': return Object.entries(e.attrs || {}).map(([k, v]) => `${ATTR_NAMES[k]} +${v}`).join('　');
    case 'unlock_lian': return '未满 8 点联力也可选择联体出战';
    case 'palace_pct': {
      const entry = Number(e.startValue ?? e.startInspiration) || 0;
      return (entry > 0 ? '进入殿试，灵感 +' + entry + '。' : '') + '殿试作品得分 +' + Math.round((e.value || 0) * 100) + '%';
    }
    case 'insp_on_win': return `每场论战获胜，灵感 +${e.value || 0}`;
    case 'draw_bonus': return `平局时，心得 +${e.value || 0}`;
    case 'insp_on_talent': return `每获得 1 枚新文心，灵感 +${e.value || 0}`;
    case 'style_pct': return `用${S[e.style] || e.style}出战，得分 +${Math.round((e.value || 0) * 100)}%${e.singleDieBonus ? `；只用 1 枚骰再 +${Math.round(e.singleDieBonus * 100)}%` : ''}`;
    case 'theme_pct': return `指定题材出战，得分 +${Math.round((e.value || 0) * 100)}%${e.reward ? `；触发后获得 ${e.reward.value || 0} ${e.reward.type || ''}` : ''}`;
    case 'streak_mult': return `同文风连捷加成变为原来的 ${(1 + (e.value || 0)).toFixed(2)} 倍`;
    case 'insp_floor': return `每场论战结算后，灵感保底不少于 ${e.value || 0} 点`;
    case 'lucky_six': return `任意灵感骰掷出 6 点，本场总分 ×${e.mult || 0}`;
    case 'comeback': return `灵感 ≤${e.threshold || 0} 点时，本场得分 +${Math.round((e.value || 0) * 100)}%`;
    case 'armory_pct': return `每持有 ${e.step || 0} 枚文心，六维算分属性 +${Math.round((e.value || 0) * 100)}%${e.cap ? `（最多 +${Math.round(e.cap * 100)}%）` : ''}`;
    case 'study_bonus': return `落败或平局时，心得 +${e.value || 0}${e.nextBattlePct ? `，且下一场得分 +${Math.round(e.nextBattlePct * 100)}%` : ''}`;
    case 'palace_insp': {
      const entry = Number(e.startValue ?? e.startInspiration) || 0;
      const parts = [];
      if (entry > 0) parts.push('进入殿试，灵感 +' + entry);
      if (Number(e.value) > 0) parts.push('殿试开场，灵感 +' + e.value);
      if (Number(e.scorePct) > 0) parts.push('殿试作品得分 +' + Math.round(e.scorePct * 100) + '%');
      return parts.join('。') || '殿试灵感 +0';
    }
    case 'start_insp': return `获得时，立即恢复灵感 +${e.value || 0}`;
    case 'insp_turn_regen': return `每回合开始恢复灵感 +${e.value || 0}${e.thresholdRatio ? `（灵感低于上限 ${Math.round(e.thresholdRatio * 100)}% 时生效）` : ''}${e.onTalent ? `；新得文心时再 +${e.onTalent}` : ''}`;
    case 'insp_on_quiz': return `答对考题或完成创作抉择额外 +${e.value || 0} 灵感（每局最多 ${e.maxTriggers || 0} 次）`;
    case 'insp_battle_recover': return `战后灵感 ≤${e.threshold || 0} 点时恢复 ${e.value || 0} 点（每局最多 ${e.maxTriggers || 0} 次）`;
    case 'insp_max': return `获得时，本局灵感上限永久 +${e.value || 0}${e.fillRatio ? `，并立即恢复扩容量的 ${Math.round(e.fillRatio * 100)}%` : ''}（扩容类文心每局只生效一枚）`;
    case 'reincarnate': return `${e.startInspiration ? `获得时灵感 +${e.startInspiration}；` : ''}殿试结算时若剩余灵感 ≥ ${Number(e.inspThreshold) || 0} 点，下一正式局可继承本局属性的 ${Math.round((Number(e.attrRatio) || 0) * 100)}%，并保留此文心与当前等级`;
    default: return t.desc || '效果按配置生效';
  }
}
