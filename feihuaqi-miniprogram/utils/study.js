import { ATTR_NAMES, CREATIVE_KEYS, BASIC_KEYS } from '../engine/rules.js';

// 页面只保存报价与可选项；扣费、阶段限制和随机数仍由引擎决定。
export function studyView(game) {
  const a = game.s.abilityState;
  const plans = game.strategyPlans();
  const offer = game.talentConversionStatus();
  const names = { polish:'润色', publish:'刊行', volume:'定卷' };
  return {
    insight: a.insight, insightCap:game.insightCap(),
    slots: game.studySlots(),
    focusCount: a.study.nextFocus.length,
    rows: CREATIVE_KEYS.concat(BASIC_KEYS).map(key => ({
      key, name: ATTR_NAMES[key], value: game.s.attrs[key], cost: game.insightCost(key),
      focus: a.study.nextFocus.includes(key), progress: a.study.progress[key] || 0,
    })),
    need: game.abilityConfig().study?.progressNeed || 75,
    planName: plans[a.strategy.plan]?.name || '',
    strategy: a.strategy.charges, cap: game.strategyCap(),
    plans: Object.keys(plans).map(key => ({
      key, name: plans[key].name, desc: plans[key].desc, chosen: key === a.strategy.nextPlan,
    })),
    pages: a.manuscript.pages, pageCap:game.manuscriptCap(), volumes: a.manuscript.volumes, polish: a.manuscript.polish,
    fragments: a.manuscript.fragments, fragmentNeed: game.manuscriptProgressNeed(),
    actions: Object.keys(names).map(key => {
      const q = game.manuscriptQuote(key);
      const effect = {polish:'下场论战加成', publish:'恢复 ' + q.recovery + ' 灵感', volume:'计入终局总评'};
      return { key, name: names[key], cost: q.cost, ok: q.ok, desc: q.reason || effect[key] };
    }),
    conversion: offer.enabled ? {
      label:offer.rule.label, cost:offer.cost, amount:offer.amount, resource:offer.resourceName,
      available:offer.available, reason:offer.reason, chance:Math.round(offer.chance * 100),
    } : null,
  };
}

export function studyAction(game, type, key) {
  if (type === 'focus') {
    return game.toggleStudyFocus(key) ? '' : '至少保留一项，满位时请先取消一项';
  }
  if (type === 'plan') return game.setNextStrategyPlan(key) ? '' : '构思不可用';
  if (type === 'insight') {
    const result = game.spendInsight(key);
    return result.ok ? ATTR_NAMES[key] + ' +' + result.gained : result.reason;
  }
  if (type === 'manuscript') {
    const result = game.spendManuscript(key);
    return result.ok ? '已使用 ' + result.cost + ' 稿页' : result.reason;
  }
  return '操作不可用';
}
