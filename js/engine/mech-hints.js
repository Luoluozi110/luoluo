/**
 * mech-hints.js —— 对手三机制（意图 / 招牌 / 破绽）的直白可读提示生成。
 *
 * 只把引擎产出的公开机制数据翻译为清晰的界面说明，不改动任何算分逻辑。
 * 严格遵守披露层级（styleDisclosed / mannerDisclosed），未公开信息绝不泄露。
 */

export function signatureBlocks(mech) {
  const sig = (mech && mech.signature) || {};
  if (sig && sig.main) return { main: sig.main, weak: sig.weak || null, flat: sig };
  return { main: sig, weak: null, flat: sig };
}

export function signatureName(mech) {
  const { main } = signatureBlocks(mech);
  if (main && main.name) return main.name;
  return '招牌';
}

export function weaknessList(mech) {
  const w = mech && mech.weakness;
  return Array.isArray(w) ? w : (w ? [w] : []);
}

export function weaknessName(mech) {
  const names = weaknessList(mech).map(w => w && w.name).filter(Boolean);
  return names.length ? names.join('·') : '破绽';
}

const INTENT_TEMPLATE_DISPLAY = {
  int_preferred_style: '常用文体',
  int_manner_theme: '偏重文风',
  int_steady: '稳扎稳打',
  int_dice_response: '紧盯追加骰',
  int_copycat: '模仿惯用体',
  int_palace_adapt: '逐场适应',
  int_zeitgeist: '顺应风潮',
  int_active_watch: '紧盯主动文心',
  int_pattern_hunt: '紧盯骰型',
  int_declared_stance: '公开战策'
};

const STANCE_NAMES = { attack: '强攻', steady: '稳守', turn: '转锋' };
const PATTERN_NAMES = {
  pair: '重复点数（重章）',
  sequence: '连续点数（连章）',
  high: '平均 5 点以上（高章）'
};

export function intentTemplateName(template) {
  return INTENT_TEMPLATE_DISPLAY[template] || '常用打法';
}

/** 只解释公开的招牌触发条件，不披露本场未公开的文体与文风。 */
export function signatureHint(mech, ctx = {}) {
  const { main, weak } = signatureBlocks(mech);
  const describe = s => {
    if (!s?.template) return '';
    const conditions = {
      sig_style_mastery: `对手出${ctx.styleNames?.[s.style] || '拿手文体'}时`,
      sig_repeat_read: '你继续用上一场同一种文体时（首战不触发）',
      sig_dice_response: '你花灵感追加至少 1 枚骰时',
      sig_copycat: '你用此前交手时最常用的文体时（首次交手不触发）',
      sig_debt_drain: '本场固定生效，战后额外扣灵感',
      sig_steady_pressure: '本场固定生效',
      sig_manner_theme: `对手采用${(s.manners || []).map(m => ctx.mannerNames?.[m] || m).join('或') || '指定文风'}时`,
      sig_palace_adapt: '本场固定生效，效果随适应层数增强',
      sig_zeitgeist_surf: '本局有风潮、且对手用上得势文风时',
      sig_active_talent_tax: '你在本场发动主动文心时',
      sig_dice_pattern_hunt: `你的最终骰子出现${PATTERN_NAMES[s.pattern] || '指定骰型'}时`,
      sig_declared_stance: '对手已亮出本场战策时'
    };
    return `「${s.name || '招牌'}」：${conditions[s.template] || '满足条件时'}触发加分。`;
  };
  return describe(main)
    + (weak ? `若主招牌未触发，则改判副招牌：${describe(weak)}` : '')
    + '按破绽条件出招即可削弱或封住它。';
}

/**
 * 遭遇/审题阶段的公开研判列表。
 * @returns {{tag:string, title:string, body:string}[]}
 */
export function intentHint(npc, intentLocked, ctx) {
  const mech = (npc && npc.mech) || {};
  if (!mech || !Object.keys(mech).length) return [];
  const styleNames = (ctx && ctx.styleNames) || {};
  const mannerNames = (ctx && ctx.mannerNames) || {};
  const sigName = signatureName(mech);
  const weaName = weaknessName(mech);
  const out = [];

  if (intentLocked) {
    const sN = styleNames[intentLocked.style];
    if (intentLocked.styleDisclosed && sN) {
      out.push({
        tag: '对手打算',
        title: `准备用「${sN}」应战`,
        body: intentLocked.mannerDisclosed && mannerNames[intentLocked.manner]
          ? `同时偏向「${mannerNames[intentLocked.manner]}」文风，可提前针对。`
          : '已看出对手本场文体方向，可按破绽针对。'
      });
    } else if (intentLocked.mannerDisclosed && mannerNames[intentLocked.manner]) {
      out.push({
        tag: '偏好文风',
        title: `偏向「${mannerNames[intentLocked.manner]}」文风`,
        body: '对手本场重在文风发挥，选文体与文风时可留意下方克制方法。'
      });
    }
    if (intentLocked.stance) {
      out.push({
        tag: '战策',
        title: `亮出「${STANCE_NAMES[intentLocked.stance] || '定策'}」战策`,
        body: '对手本场打法已公开，按下方克制条件操作即可削弱其招牌。'
      });
    }
    if (intentLocked.pattern) {
      out.push({
        tag: '审律',
        title: `紧盯${PATTERN_NAMES[intentLocked.pattern] || '特定骰型'}`,
        body: '你的最终骰子符合该条件时会触发对手招牌；追加骰子前先看清下方克制说明。'
      });
    }
    if (intentLocked.watchesActive) {
      out.push({
        tag: '封心',
        title: '紧盯主动文心',
        body: '本场一旦发动主动文心就会触发对手加成，使用前请先权衡收益。'
      });
    }
  }

  out.push({
    tag: '对手招牌',
    title: `招牌「${sigName}」`,
    body: signatureHint(mech, ctx)
  });
  out.push({
    tag: '怎么克制',
    title: `破绽「${weaName}」`,
    body: weaknessHint(mech, { ...ctx, intentLocked }) || '本场没有公开克制条件，选你属性最高的方向即可。'
  });

  return out;
}

/**
 * 选文体 / 选文风 / 掷骰阶段常驻的直白克制提示。
 */
export function weaknessHint(mech, ctx) {
  const list = weaknessList(mech);
  if (!list.length) return null;
  const styleNames = (ctx && ctx.styleNames) || {};
  const mannerNames = (ctx && ctx.mannerNames) || {};
  const sigName = signatureName(mech);
  const hints = list.map(w => weaknessHintOne(w, ctx, styleNames, mannerNames, sigName, mech)).filter(Boolean);
  return hints.length ? hints.join('；') : null;
}

function weaknessHintOne(w, ctx, styleNames, mannerNames, sigName, mech) {
  if (!w || !w.template) return null;
  const weaName = w.name || '破绽';
  switch (w.template) {
    case 'wea_use_other_style': {
      const full = Array.isArray(w.fullClose) && w.fullClose[0] !== '*'
        ? w.fullClose.map(s => styleNames[s]).filter(Boolean).join('或') : null;
      const npcS = w.npcStyle && styleNames[w.npcStyle];
      const pr = w.partialReduction;
      const reduced = pr?.style?.filter(key => styleNames[key]) || [];
      if (full) {
        return `${npcS ? `对手用${npcS}时，` : ''}克制「${weaName}」：选${full}可直接废掉「${sigName}」。${reduced.length ? `选${reduced.map(s => styleNames[s]).join('或')}可使「${sigName}」只剩 ${pctStr(pr.retention ?? 0.5)} 效果。` : ''}`;
      }
      if (reduced.length) {
        return `克制「${weaName}」：避开${npcS || '对手拿手'}体，改选${reduced.map(s => styleNames[s]).join('或')}可削弱「${sigName}」。`;
      }
      return `克制「${weaName}」：避开对手常用文体，换一种文体出战即可削弱「${sigName}」。`;
    }
    case 'wea_switch_style':
      return `克制「${weaName}」：换用跟上一场不同的文体，可直接关掉「${sigName}」（首战无上一场记录时不生效）。`;
    case 'wea_base_dice_only':
      return `克制「${weaName}」：本场不追加骰子，免费掷完首骰后直接点「收笔结算」，即可关掉「${sigName}」。`;
    case 'wea_style_manner_combo': {
      const sS = w.style && styleNames[w.style];
      const ms = (w.manners || []).map(m => mannerNames[m]).filter(Boolean).join('或');
      const raw = Number(w.retention ?? 0);
      const pct = Math.round(Math.max(0, Math.min(1, raw)) * 100);
      return `克制「${weaName}」：${!w.style || w.style === 'any' ? '文体不限，' : `选${sS || w.style}体，且`}文风选${ms || '指定文风'}，可使「${sigName}」只剩 ${pct}% 效果。`;
    }
    case 'wea_crushing_win':
      return `克制「${weaName}」：本场获胜且领先达到自身总分的 ${pctStr(w.threshold || 0)} 时，结算关闭「${sigName}」${w.refund ? `并返还 ${w.refund} 灵感` : ''}。`;
    case 'wea_harmonious_manner': {
      const ms = (w.manners || []).map(m => mannerNames[m]).filter(Boolean).join('或');
      return `克制「${weaName}」：文风选${ms || '指定文风'}，可使「${sigName}」只剩 ${pctStr(w.retention ?? 0)} 效果。`;
    }
    case 'wea_counter_intent':
      return `克制「${weaName}」：选到与对手本场一致的文体和文风时，「${sigName}」只剩 ${pctStr(w.retention ?? 0)} 效果。`;
    case 'wea_cross_battle_shift':
      return `克制「${weaName}」：比上一次交手换掉文体或文风任一项，可削减对手 ${Number(w.layerReduce) || 1} 层适应（首次交手不生效）。`;
    case 'wea_go_against_zeitgeist':
      return `克制「${weaName}」：不用当朝得势文风，且本题相性至少为 ${w.minAffinity ?? 0}，可使「${sigName}」只剩 ${pctStr(w.retention ?? 0)} 效果。`;
    case 'wea_hold_active_talent':
      return `克制「${weaName}」：本场全程不发动主动文心，可使「${sigName}」只剩 ${pctStr(w.retention ?? 0)} 效果。`;
    case 'wea_limited_extra_dice':
      return `克制「${weaName}」：本场追加骰不超过 ${Number(w.maxExtraDice) || 0} 枚（首枚免费骰不算），可使「${sigName}」只剩 ${pctStr(w.retention ?? 0)} 效果。`;
    case 'wea_stance_counter': {
      const stance = ctx?.intentLocked?.stance || mech?.intent?.stance;
      const need = w.counter && w.counter[stance];
      const action = need === 'base_dice' ? '不追加骰子、只用首枚免费骰收笔'
        : need === 'one_extra' ? '恰好追加 1 枚灵感骰'
          : need === 'change_style' ? '换用跟上一场不同的文体'
            : need === 'change_manner' ? '换用跟上次交手不同的文风'
              : need === 'no_active' ? '本场不发动主动文心'
                : need === 'different_dice' ? '至少掷出 2 枚骰且点数不全相同'
                  : need === 'low_and_high' ? '最终骰子里同时有 1～2 点和 5～6 点'
                    : '满足公开战策对应的反制条件';
      return `克制「${weaName}」：对手已亮出战策，${action}即可削弱「${sigName}」。`;
    }
    default:
      return `克制「${weaName}」：避开对手强项出招，即可削弱「${sigName}」。`;
  }
}

const pctStr = v => `${Math.round((Number(v) || 0) * 100)}%`;
const signed = v => (Number(v) >= 0 ? '+' : '') + Number(v);

/**
 * 战后结算机制明细行。
 */
export function settleLines(npc, mechOut) {
  if (!mechOut || !mechOut.tri || mechOut.tri.level === null) return [];
  const mech = (npc && npc.mech) || {};
  const tri = mechOut.tri || {};
  const wea = mechOut.wea || {};
  const mods = mechOut.mods || {};
  const sigName = tri.key || signatureName(mech) || '招牌';
  const weaName = weaknessName(mech);
  const lines = [];

  let retLabel = '';
  if (wea.hit) {
    if (wea.retention === 0) retLabel = `「${sigName}」已被完全封住（效果归零）`;
    else if (Number(wea.retention) < 1) retLabel = `「${sigName}」被削弱，只剩 ${pctStr(wea.retention)} 效果`;
    else retLabel = `「${sigName}」已受压制`;
  } else if (wea.hit === false && (tri.level === 'main' || tri.level === 'weak')) {
    retLabel = `未触发克制，「${sigName}」全额生效`;
  }

  if (retLabel) lines.push({ tone: tri.level === 'weak' ? 'sigWeak' : 'sig', label: signatureName(mech) || '招牌', body: retLabel });

  if (wea.hit) {
    const why = wea.reason || '';
    lines.push({
      tone: 'weaHit',
      label: weaName,
      body: `克制成功：${why || '压住了对手招牌'}`
        + (mods.refundInsp ? `，返还灵感 ${mods.refundInsp}` : '')
        + (mods.playerBonusPct ? `，我方作品 +${pctStr(mods.playerBonusPct)}` : '')
    });
  } else if (mods.infoBonus) {
    lines.push({ tone: 'weaMiss', label: weaName, body: '本场未满足克制条件，对手招牌照常生效。' });
  }

  const eff = [];
  for (const m of mods.pct || []) eff.push(`${m.label} ${pctStr(m.value)}`);
  for (const m of mods.flat || []) {
    const val = signed(m.value);
    eff.push(`${m.label} ${val} 分${m.source === 'npcWeak' ? '（破绽扣分）' : ''}`);
  }
  if (eff.length) {
    lines.push({ tone: 'score', label: '分数变化', body: eff.join('；') });
  }

  return lines;
}

export default { intentHint, weaknessHint, settleLines, signatureName, weaknessName };
