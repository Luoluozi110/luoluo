const STAGE = { decision:'待抉择', climax:'待决战', complete:'行卷已成', completed:'行卷已成' };
const RESULTS = { win:'胜', draw:'平', lose:'负' };

export function journalView(journal) {
  const { route, state, choices, talentOffer } = journal || {};
  if (!route || !state) return null;
  const lines = (choices || []).map(choice => {
    const act = route.acts.find(a => a.id === choice.actId);
    const option = act?.options.find(o => o.id === choice.optionId);
    return act && option ? act.title + ' · ' + option.label : '';
  }).filter(Boolean);
  if (state.climaxResult) lines.push(route.battleLabel + ' · ' + (RESULTS[state.climaxResult] || '已完成'));
  if (state.talentClaimedId) {
    const talent = talentOffer?.find(t => t.id === state.talentClaimedId);
    lines.push('行路凝心 · ' + (talent?.name || '已领取'));
  } else if (state.talentOfferExpired) lines.push('行路凝心 · 已错过');
  else if (talentOffer?.length) lines.push('待凝心 · ' + talentOffer.map(t => t.name).join('、'));
  if (state.finalChoice) lines.push(state.finalChoice === 'carry' ? '携道赴问' : '放下此道');
  return { id: route.id, title: route.name, stage: STAGE[state.stage] || '行路中', lines };
}
