/** battle.js —— 「挥毫论道」全屏对决台，六步流程 + 五项逐条弹出累加 */
import { ATTR_NAMES, STYLE_NAMES, ATTR_KEYS, BATTLE_COEF } from '../engine/rules.js?v=20260831firstrun1';
import { talentEffectText, goldBurst, signed, DEFAULT_SECONDS, mentorAidCardHTML } from './modals.js';
import { createCountdown } from './timer.js';
import { play } from './audio.js';
import { intentHint, weaknessHint, settleLines } from './mechHints.js?v=20260831firstrun1';
import { SCHOLAR_PORTRAIT } from './svg.js';
import { interpolateSideQuestCopy } from '../engine/sidequest-presentation.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

export class BattleStage {
  /** @param {HTMLElement} el @param {object} cfg - 全量配置，用于文案取值 */
  constructor(el, cfg) {
    this.el = el;
    this.cfg = cfg || {};
    this.seconds = DEFAULT_SECONDS;
  }

  attrsRow(a) {
    return ATTR_KEYS.map(k => `<span>${ATTR_NAMES[k]}<b> ${a[k] || 0}</b></span>`).join('');
  }

  /** 入门卷降噪梯度：'first' | 'second' | 'thirdPlus' | null（null=非入门卷或已关闭/晋阶试） */
  onboardingGrade(session) {
    const obCtx = session && session.onboardingContext;
    if (!obCtx || obCtx.isGate) return null;   // 晋阶试沿用受控对手池，不单独降噪
    const n = Number(obCtx.battleCount) || 0;
    if (n === 0) return 'first';
    if (n === 1) return 'second';
    return 'thirdPlus';
  }

  /** 选文体推荐：只用公开信息（玩家属性底盘），不锁定选项、不保证胜利 */
  recommendStyle(session) {
    const canUse = s => (typeof session.canUseStyle === 'function') ? session.canUseStyle(s) : true;
    const usable = ['shi', 'ci', 'lian'].filter(s => canUse(s));
    if (!usable.length) return null;
    let best = usable[0];
    for (const s of usable) if ((session.playerAttrs[s] || 0) > (session.playerAttrs[best] || 0)) best = s;
    let reason = `你当前${ATTR_NAMES[best]}最高`;
    const npc = session.npc;
    if (npc && npc.mech && npc.mech.weakness) reason += '；对手有公开破绽，也可对照下方克制条件选文体';
    return { name: STYLE_NAMES[best], reason };
  }

  /** 选文风推荐：只用公开信息（题材相性） */
  recommendManner(session) {
    const ms = session.manners || [];
    if (!ms.length) return null;
    const aff = m => (typeof session.affinityOf === 'function') ? session.affinityOf(m) : 0;
    let best = ms[0];
    for (const m of ms) if (aff(m) > aff(best)) best = m;
    const name = session.mannerNames[best] || best;
    return { name, reason: `当前与「${name}」相性最高` };
  }

  /** 推荐标签 HTML：首/二场自动展开；第三场起折叠为「为什么推荐？」 */
  onboardingRecommendHTML(session, kind) {
    const grade = this.onboardingGrade(session);
    if (!grade) return '';
    const rec = kind === 'style' ? this.recommendStyle(session) : this.recommendManner(session);
    if (!rec) return '';
    const text = `推荐：${rec.name}　理由：${rec.reason}`;
    if (grade === 'thirdPlus') {
      return `<details class="ob-recommend ob-collapsed" data-kind="${kind}">
        <summary class="ob-why">为什么推荐？</summary>
        <div class="ob-rec-body">${esc(text)}</div>
      </details>`;
    }
    return `<div class="ob-recommend" data-kind="${kind}">
      <span class="ob-rec-tag">推荐</span>
      <span class="ob-rec-body">${esc(text)}</span>
    </div>`;
  }

  /** 驱动一场战斗；session 由 engine 提供。返回 resolve 结果 */
  async run(session) {
    const audio = document.getElementById('soundToggle');
    const origin = document.createComment('sound-toggle');
    if (audio) audio.replaceWith(origin);
    try {
      return await this.duel(session,audio);
    } finally {
      if (audio) origin.replaceWith(audio);
      this.el.classList.remove('on');
      this.el.innerHTML = '';
      delete this.el.dataset.phase;
    }
  }

  async duel(session,audio) {
    const el = this.el;
    const copy = session.copy || {};
    const copyText = (key, fallback, values = {}) => interpolateSideQuestCopy(copy[key] || fallback, values);
    const step = index => (Array.isArray(session.stepLabels) && session.stepLabels[index]) || ['遭遇', '审题', '选文体', '选风格', '掷灵感骰', '算分对决'][index];
    const focusKey = session.npc && (session.npc.focusAttr || (!STYLE_NAMES[session.npc.style] && session.npc.style));
    const opponentFocus = focusKey ? `重${ATTR_NAMES[focusKey] || focusKey}` : `偏${STYLE_NAMES[session.npc.style] || ''}`;
    el.classList.add('on');
    el.innerHTML = `
      <div class="bt-banner">
        <div class="sm">${esc(copy.kind || session.label)}</div>
        <div class="bg2" id="btTopic">—</div>
        <div class="th" id="btTheme"></div>
      </div>
      <div class="bt-countdown" id="btTimerSlot"></div>
      <div class="bt-arena">
        <div class="fighter self">
          <div class="fighter-head"><div class="fighter-portrait" aria-hidden="true">${SCHOLAR_PORTRAIT.self}</div><div class="fighter-meta">
            <div class="fname"><span class="seal">${esc(copy.selfRole || '應試')}</span><span>${esc(session.playerName) || '在下'}</span></div>
            <div class="fsub" id="selfPick">${esc(copy.waiting || '待审题')}</div>
            <div class="fattrs">${this.attrsRow(session.playerAttrs)}</div>
          </div></div>
          <div class="score-lines" id="selfLines"></div>
          <div class="score-total" id="selfTotal"><span>${esc(copy.scoreLabel || '作品得分')}</span><b>—</b></div>
        </div>
        <div class="vs-badge">對</div>
        <div class="fighter opp">
          <div class="fighter-head"><div class="fighter-portrait" aria-hidden="true">${SCHOLAR_PORTRAIT.opponent}</div><div class="fighter-meta">
            <div class="fname"><span class="seal">${esc(copy.opponentRole || '對手')}</span><span>${esc(session.npc.fullName || session.npc.name)}</span>${session.npc.style ? `<span class="opp-style">${esc(opponentFocus)}</span>` : ''}</div>
            <div class="fsub">${esc(session.npc.title || '')}</div>
            <div class="fattrs">${this.attrsRow(session.npc.attrs)}</div>
          </div></div>
          <div class="score-lines" id="oppLines"></div>
          <div class="score-total" id="oppTotal"><span>${esc(copy.scoreLabel || '作品得分')}</span><b>—</b></div>
        </div>
      </div>
      <div class="bt-panel" id="btPanel"><div class="ph">① ${esc(step(0))}</div></div>`;

    if (audio) el.querySelector('.bt-banner').appendChild(audio);
    const panel = el.querySelector('#btPanel');

    this.untimed = !!session.practice;
    const zg = session.zeitgeist;
    let info = '';
    if (zg) {
      const hot = (session.themeNames && session.themeNames[zg.theme]) || zg.theme;
      const fash = (session.mannerNames && session.mannerNames[zg.manner]) || zg.manner;
      const cur = (session.themeName === hot) ? '（本题命中！）' : '';
      info += `<div style="margin-top:6px;font-size:12.5px;color:var(--mo-2)">本局风潮：热点题材「<b>${esc(hot)}</b>${cur}」 · 得势文风「<b>${esc(fash)}</b>」</div>`;
    }
    if (session.schoolHomeName && session.homeBonus > 0) {
      info += `<div style="margin-top:4px;font-size:12.5px;color:var(--mo-2)">本门加成：选「${esc(session.schoolHomeName)}」文风额外 +${Math.round(session.homeBonus * 100)}%</div>`;
    }
    const syn = session.synergies || [];
    if (syn.length) {
      info += `<div style="margin-top:4px;font-size:12.5px;color:var(--jin)">已激活羁绊：${syn.map(sy => esc(sy.name)).join('、')}</div>`;
    }
    const topicLead = copyText('topicLead', '题目「{topic}」，题材为「{theme}」。', { topic: session.topic, theme: session.themeName });
    const first = session.tutorialFirstBattle && !session.practice;
    const npc = session.npc;
    const art = ['zhou_xiaoman','chen_yanqiu','wang_shilang'].includes(npc.id)
      && document.documentElement.dataset.quality !== 'low'
      ? 'assets/portraits/' + npc.id.replaceAll('_','-') : null;
    const ctx = { styleNames: STYLE_NAMES, mannerNames: session.mannerNames || {}, intentLocked: session.intentLocked };
    const publicHints = session._mechValid ? intentHint(npc,session.intentLocked,ctx) : [];
    const disclosed = publicHints.find(h => ['对手打算', '偏好文风', '战策', '行藏', '立意'].includes(h.tag));
    const weakness = publicHints.find(h => h.tag === '怎么克制' || h.tag === '所短');
    const sig = (npc.mech?.signature?.main || npc.mech?.signature);
    const brief = document.createElement('section');
    brief.className = 'bt-brief';
    brief.innerHTML = `<div class="bt-brief-text">
      <span class="bt-rank">${esc(npc.title || '同场较量')}</span>
      <strong>${esc(npc.name || npc.fullName)}</strong>
      <div class="bt-intent">${esc(disclosed?.title || (npc.style ? opponentFocus : '等待出题'))}</div>
      ${sig && session._mechValid ? `<span class="bt-signature">${esc(sig.name)}</span>` : ''}
      <div class="bt-selected"></div>
    </div><div class="bt-figure" aria-hidden="true">${SCHOLAR_PORTRAIT.opponent}</div>`;
    el.insertBefore(brief, el.querySelector('.bt-arena'));
    const figure = brief.querySelector('.bt-figure');
    const portrait = state => {
      if (!art) return;
      const img = document.createElement('img');
      img.alt = '';
      img.width = img.height = 512;
      img.onerror = () => { if (img.parentElement === figure) figure.innerHTML = SCHOLAR_PORTRAIT.opponent; };
      img.src = art + '-' + state + '.webp';
      figure.replaceChildren(img);
    };
    portrait('ready');
    const phase = name => {
      el.dataset.phase = name;
      el.scrollTop = 0;
    };
    phase('meet');
    el.querySelector('#btTopic').textContent = session.topic;
    el.querySelector('#btTheme').textContent = `${copy.themePrefix || '题材'} · ${session.themeName}`;
    const process = session.practice ? '练习不限时，不扣棋盘上的灵感。练习骰点固定，正式论战为随机掷骰。' :
      '先看下方克制提示，再依次选文体、选文风；首枚灵感骰免费，掷出后再决定直接收笔还是花灵感追加。';
    const lead = weakness?.body || `${npc.fullName || npc.name}没有特殊招牌，直接选你属性最高的文体应战即可。`;
    const judgement = publicHints.filter(h => h !== weakness && h !== disclosed);
    const attrs = `<div>我方　${this.attrsRow(session.playerAttrs)}</div><div>对手　${this.attrsRow(npc.attrs)}</div>`;
    panel.innerHTML = `<div class="ph">① ${esc(step(0))}　② ${esc(step(1))}</div>
      <div class="bt-advice">${esc(lead)}</div>
      ${info}
      ${first || session.practice ? `<p class="bt-help">${esc(process)}</p>` : ''}
      <details class="bt-info"><summary>查看双方六维与招牌详情</summary>
        ${judgement.map(h => `<p>${esc(h.title)} · ${esc(h.body)}</p>`).join('')}
        <p>${esc(topicLead)}</p><div class="bt-stat">${attrs}</div>
        ${session.tutorialFirstBattleText && first ? `<p>${esc(session.tutorialFirstBattleText)}</p>` : ''}
      </details>
      <button class="pick meet-confirm">${esc(copy.encounterButton || '看清了，选文体 →')}</button>`;
    await new Promise(resolve => {
      const button = panel.querySelector('button');
      button.onclick = () => { button.disabled = true; resolve(); };
    });
    phase('style');
    /* ③ 选文体（联力 <8 禁选联） */
    session._stepStyleLabel = step(2);
    session._stepMannerLabel = step(3);
    session._stepDiceLabel = step(4);
    const style = await this.pickStyle(panel, session);
    el.querySelector('#selfPick').textContent = `文体：${STYLE_NAMES[style]}`;

    /* ④ 选风格 */
    phase('manner');
    brief.querySelector('.bt-selected').textContent = '我方 · ' + STYLE_NAMES[style];
    const manner = await this.pickManner(panel, session);
    el.querySelector('#selfPick').textContent =
      `文体：${STYLE_NAMES[style]}　风格：${session.mannerNames[manner]}`;

    /* ⑤ 掷灵感骰 */
    phase('dice');
    brief.querySelector('.bt-selected').textContent += ' · ' + session.mannerNames[manner];
    const out = await this.rollDice(panel, session, style, manner);

    /* ⑥ 算分对决（决策已毕，撤去倒计时） */
    const slot = el.querySelector('#btTimerSlot');
    if (slot) slot.innerHTML = '';
    phase('score');
    const countered = !!out.mech?.wea?.hit;
    if (countered) {
      portrait('countered');
      const badge = brief.querySelector('.bt-signature');
      if (badge && out.mech.tri && out.mech.wea.retention === 0) badge.classList.add('closed');
    }
    const resultPhrase = `对手以「${STYLE_NAMES[out.npcStyle]}·${out.npcMannerName}」应战，掷出 ${out.npcDice} 点`;
    const role = brief.querySelector('.bt-intent');
    role.textContent = `${STYLE_NAMES[out.npcStyle]} · ${out.npcMannerName} · ${out.npcDice} 点`;
    panel.innerHTML = `<div class="ph">⑥ ${esc(step(5))}</div>
      <p id="btNarrate">${esc(resultPhrase)}</p>
      <button class="pick" id="btFast">跳过逐项计分</button>`;
    this.skipReveal = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    panel.querySelector('#btFast').onclick = () => {
      this.skipReveal = true;
      this.endPause?.();
    };
    await this.pause(410);
    await this.revealScores(out, session);
    await this.revealMech(out, session);
    await this.revealInsight(session);
    if (countered) play('counter');
    const lines = [...panel.querySelectorAll('.mech-result')];
    phase('verdict');
    panel.innerHTML = `<div class="bt-duel"><span>我方 <b>${out.selfCalc.total}</b></span><span>对手 <b>${out.oppCalc.total}</b></span></div>`;
    this.extraLines = lines;
    await this.showVerdict(out, session);
    this.extraLines = [];

    return out;
  }

  /**
   * 30 秒倒计时条：挂在战斗台顶部（审题栏下方），最后 5 秒转红预警。
   * 超时触发 onTimeout（由本层自动代打）；返回停止函数。
   */
  startTimer(panel, onTimeout, total) {
    const slot = this.el.querySelector('#btTimerSlot');
    if (this.untimed) return () => {};
    const cd = createCountdown(total ?? this.seconds, onTimeout);
    if (slot) { slot.innerHTML = ''; slot.appendChild(cd.el); }
    return () => cd.stop();
  }

  pickStyle(panel, session) {
    return new Promise(resolve => {
      let done = false, stop = () => {};
      const finish = s => { if (done) return; done = true; stop(); resolve(s); };
      const cards = ['shi', 'ci', 'lian'].map(s => {
        const can = session.canUseStyle(s);
        const hint = session.styleHint(s);
        return `<button class="pick" data-s="${s}" ${can ? '' : 'disabled'}>
          <div class="pn">${STYLE_NAMES[s]}</div>
          <div class="pv">${ATTR_NAMES[s]} ${session.playerAttrs[s] || 0}　格律分 ${typeof session.styleScore === 'function' ? session.styleScore(s) : (session.playerAttrs[s] || 0) * BATTLE_COEF.styleMult}</div>
          ${hint ? `<div class="pv">${hint}</div>` : ''}
        </button>`;
      }).join('');
      panel.innerHTML = `<div class="ph">③ ${esc(session._stepStyleLabel || '选文体')}　<span style="font-size:12px;color:var(--mo-3)">${this.untimed ? "练习不限时" : "限时 " + this.seconds + " 秒"}</span></div>
        <div style="font-size:12px;line-height:1.7;color:var(--mo-3);margin:4px 2px 7px">格律分由三体平均分＋当前文体专精组成；下方若有克制提示可优先参考。</div>
        <div class="pick-row">${cards}</div>${this.weaknessTip(session)}${this.activeRow(session)}${this.onboardingRecommendHTML(session, 'style')}`;
      this.bindActive(panel, session);
      panel.querySelectorAll('[data-s]').forEach(b =>
        b.addEventListener('click', () => finish(b.dataset.s)));
      stop = this.startTimer(panel, () => {
        const usable = ['shi', 'ci', 'lian'].filter(s => session.canUseStyle(s));
        const fallback = usable.includes(session.lastStyle) ? session.lastStyle : usable[0];
        this.flash(`时间到，已按「${STYLE_NAMES[fallback]}」体出战`);
        finish(fallback);
      });
    });
  }

  pickManner(panel, session) {
    return new Promise(resolve => {
      let done = false, stop = () => {};
      const finish = m => { if (done) return; done = true; stop(); resolve(m); };
      const cards = session.manners.map(m => {
        const isHome = session.homeResolved && m === session.homeResolved;
        const isExperimental = m === session.experimentalManner;
        const affinity = Math.round(session.affinityOf(m)*100);
        const mom = session.momentumPre(m);
        const momTxt = mom > 0 ? `<div class="mom">气势连捷 +${Math.round(mom * 100)}%</div>` : '';
        const homeTxt = isHome && session.homeBonus > 0 ? `<div class="home">本门 +${Math.round(session.homeBonus * 100)}%</div>` : '';
        const experimentPct = Math.round((Number(session.experimentalMannerPct) || 0) * 100);
        const experimentTxt = isExperimental ? `<div class="home">本场实验 ${experimentPct >= 0 ? '+' : ''}${experimentPct}%</div>` : '';
        return `<button class="pick" data-m="${m}">
          <div class="pn">${session.mannerNames[m]}</div>
          <div class="bt-affinity">${session.tierOf(m)} ${affinity > 0 ? '+' : ''}${affinity}%</div>
          ${experimentTxt}${homeTxt}${momTxt}
        </button>`;
      }).join('');
      panel.innerHTML = `<div class="ph">④ ${esc(session._stepMannerLabel || '选风格')}　<span style="font-size:12px;color:var(--mo-3)">${this.untimed ? "练习不限时" : "限时 " + this.seconds + " 秒"}</span></div>
        <div class="pick-row">${cards}</div>
        <div style="font-size:12px;color:var(--mo-3);margin:6px 2px 0">百分比越高加分越多（已含本门与风潮加成）；连续用同一文风获胜另有连捷加分。</div>
        ${this.weaknessTip(session)}
        ${this.activeRow(session)}${this.onboardingRecommendHTML(session, 'manner')}`;
      this.bindActive(panel, session);
      panel.querySelectorAll('[data-m]').forEach(b =>
        b.addEventListener('click', () => finish(b.dataset.m)));
      stop = this.startTimer(panel, () => {
        let best = session.manners[0];
        for (const m of session.manners) if (session.affinityOf(m) > session.affinityOf(best)) best = m;
        this.flash(`时间到，已自动选「${session.mannerNames[best]}」文风`);
        finish(best);
      });
    });
  }

  rollDice(panel, session, style, manner) {
    const dice = session.dice;
    const start = dice.begin(style, manner);
    if (!start) throw new Error('当前论战已结束或选择无效');
    return new Promise(resolve => {
      let done = false, lastExtra = 0, stop = () => {};
      const arm = action => {
        stop();
        stop = this.startTimer(panel, action, this.seconds);
      };
      const finish = rev => {
        if (done) return;
        const result = dice.finish(rev);
        if (!result) return;
        done = true;
        stop();
        play('finish');
        resolve(result);
      };
      const render = state => {
        if (!state || done) return;
        const { raw, pips, count, max, revision, polarize, cost, after, left } = state;
        const changed = pips.some((n, i) => n !== raw[i]);
        const summary = state.fixed == null ? `骰面 +${state.pct}%` : `固定发挥 ${state.fixed} 分`;
        const extra = state.extraPct ? ` · 追加使作品 +${state.extraPct}%` : '';
        const chain = state.history.find(h => h.rolls.length > 1);
        const circles = pips.map(n => `<span class="dice-pip">${'①②③④⑤⑥'[n - 1]}</span>`).join('');
        panel.innerHTML = `<div class="ph">⑤ ${esc(session._stepDiceLabel || '灵感骰')}　<span class="dice-summary">灵感 ${left} · 已追加 ${count}/${max}</span></div>
          <div class="dice-pips" role="status">${circles}<b>${summary}${extra}</b></div>
          <div class="dice-help">${changed ? '原骰 ' + raw.join('、') + ' · ' : ''}${esc(state.detail)}
            ${chain ? ' · 文心连掷 ' + chain.rolls.join('、') + ' 点' : ''}</div>
          <div class="pick-row dice-actions">
            <button class="pick" id="btConfirm" data-sfx="none"><div class="pn">收笔结算</div><div class="pv">不花灵感 · 留存 ${left} 点</div></button>
            <button class="pick" id="btExtra" data-sfx="none" ${state.canExtra ? '' : 'disabled'}><div class="pn">追加一骰</div>
              <div class="pv">${state.canExtra ? `花 ${cost} 灵感（余 ${after}）· 作品 +${state.nextPct}%` : esc(state.reason)}</div></button>
            ${polarize ? `<button class="pick" id="btPolarize"><div class="pn">${esc(polarize.name)}</div><div class="pv">花 ${polarize.cost} 灵感，最低与最高骰变为 1 和 6</div></button>` : ''}
          </div>
          <div class="dice-help">${state.canExtra ? esc(state.advice) + '。' : ''}${session.practice ? '练习不限时。' : '倒计时结束会自动收笔。'}</div>
          ${this.weaknessTip(session)}`;
        panel.querySelector('#btConfirm').onclick = () => finish(revision);
        panel.querySelector('#btExtra').onclick = event => {
          if (done || event.detail > 1 || Date.now() - lastExtra < 320) return;
          const next = dice.append(revision);
          if (!next) return;
          lastExtra = Date.now();
          const last = next.history[next.history.length - 1];
          if (last.cost) play('spend', { amount: last.cost });
          last.rolls.forEach((value,i) => play('dice', {value, delay: (i + 1) * .09}));
          render(next);
        };
        if (polarize) panel.querySelector('#btPolarize').onclick = () => {
          const next = dice.polarize(revision);
          if (next) { play('talent'); render(next); }
        };
        arm(() => finish(revision));
      };
      const first = auto => {
        const state = dice.first(start.revision);
        if (!state) return;
        stop();
        play('dice', {value: state.raw[0]});
        render(state);
        if (auto) this.flash('时间到，已自动掷出首骰');
      };
      panel.innerHTML = `<div class="ph">⑤ ${esc(session._stepDiceLabel || '掷灵感骰')}　<span class="dice-summary">当前灵感 ${start.left} · 最多追加 ${start.max} 枚</span></div>
        <div class="pick-row"><button class="pick battle-roll" id="btRoll" data-sfx="none"><div class="pn">免费掷首骰</div>
        <div class="pv">首枚免费，掷出点数后再决定直接收笔还是花灵感追加</div></button></div>
        <div class="dice-help">骰面加成与追加奖励分开计算；点收笔后即开始算分。</div>
        ${this.weaknessTip(session)}`;
      panel.querySelector('#btRoll').onclick = () => first(false);
      arm(() => first(true));
    });
  }

  activeRow(session) {
    if (!session.activeTalents.length) return '';
    const btns = session.activeTalents.filter(t => (t.effect || {}).type !== 'planned_dice' && !((t.effect || {}).type === 'dice_transform' && (t.effect || {}).mode === 'polarize')).map(t => {
      const used = session.usedActive.some(x => x.id === t.id);
      const repeatable = (t.effect || {}).type === 'planned_dice';
      const cost = typeof session.activeCost === 'function' ? session.activeCost(t.id) : (t.cost || 1);
      const afford = session.inspiration >= cost;
      const choice = repeatable ? `<select class="planned-dice-choice" data-planned-for="${t.id}" ${used || !afford ? 'disabled' : ''} aria-label="${esc(t.name)}指定骰点">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}点</option>`).join('')}</select>` : '';
      return `${choice}<button class="at-btn ${used ? 'used' : ''}" data-t="${t.id}" ${used || !afford ? 'disabled' : ''}
        title="${esc(talentEffectText(t))}">${esc(t.name)}<span class="cost">灵感 -${cost}${repeatable ? '（递增）' : ''}</span></button>`;
    }).join('');
    return `<div class="active-talents"><span class="lb">主动文心</span>${btns}</div><div class="dice-help">点击立即生效并扣灵感（需在选定文体或文风前使用；若破绽要求不用主动文心则别点）。</div>`;
  }

  bindActive(panel, session) {
    panel.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      const t = session.activeTalents.find(x => x.id === b.dataset.t);
      const repeatable = (t && t.effect || {}).type === 'planned_dice';
      const selector = repeatable ? panel.querySelector(`[data-planned-for="${b.dataset.t}"]`) : null;
      const plannedValue = selector ? Number(selector.value) : 6;
      if (session.useActive(b.dataset.t, plannedValue)) {
        play('talent');
        b.classList.add('used'); b.disabled = true;
        if (selector) selector.disabled = true;
        this.flash(`文心「${t.name}」已发动${repeatable ? `，下次掷骰定为 ${plannedValue} 点` : ''}`);
      }
    }));
  }

  flash(text) {
    const d = document.createElement('div');
    d.className = 'toast';
    Object.assign(d.style, { position: 'absolute', left: '50%', top: '12px', transform: 'translateX(-50%)', zIndex: 90 });
    d.textContent = text;
    this.el.appendChild(d);
    setTimeout(() => d.remove(), 1700);
  }

  /** 定策期破绽提示（阶段 B）：机制 NPC 在选文体/选风格时给出方向性反制提示 */
  weaknessTip(session) {
    const mech = session.npc && session.npc.mech;
    if (!mech || !mech.weakness) return '';
    if (!session._mechValid) return '';
    const tip = weaknessHint(mech, { styleNames: STYLE_NAMES, mannerNames: session.mannerNames || {}, intentLocked: session.intentLocked });
    if (!tip) return '';
    return `<div class="jt-tip" style="margin:4px 2px 0"><span class="jt-tag">克制</span>${esc(tip)}</div>`;
  }

  pause(ms) {
    if (this.skipReveal) return Promise.resolve();
    return new Promise(resolve => {
      const done = () => { clearTimeout(timer); this.endPause = null; resolve(); };
      const timer = setTimeout(done, ms);
      this.endPause = done;
    });
  }

  /** 五项逐条弹出累加——玩家要能看懂为什么赢 */
  async revealScores(out, session = {}) {
    const selfBox = this.el.querySelector('#selfLines');
    const oppBox = this.el.querySelector('#oppLines');
    const selfT = this.el.querySelector('#selfTotal');
    const oppT = this.el.querySelector('#oppTotal');
    let sAcc = 0, oAcc = 0;

    for (let i = 0; i < out.selfCalc.items.length; i++) {
      const si = out.selfCalc.items[i];
      const oi = out.oppCalc.items[i];
      sAcc += si.value; oAcc += oi.value;
      selfBox.appendChild(lineEl(si));
      oppBox.appendChild(lineEl(oi));
      selfT.innerHTML = `<span>累计</span><b>${sAcc}</b>`;
      oppT.innerHTML = `<span>累计</span><b>${oAcc}</b>`;
      if (!this.skipReveal) play('score', { index: i, lead: Math.sign(sAcc - oAcc) });
      await this.pause(620);
    }
    if (out.selfCalc.breakdown.critMult !== 1) {
      selfBox.appendChild(lineEl({ key: 'mods', label: '神来之笔', value: out.selfCalc.total - sAcc, detail: `全场得分 ×${out.selfCalc.breakdown.critMult}` }));
      if (!this.skipReveal) goldBurst(this.el, 26);
      await this.pause(620);
    }
    const scoreLabel = esc((session.copy || {}).scoreLabel || '作品得分');
    selfT.innerHTML = `<span>${scoreLabel}</span><b>${out.selfCalc.total}</b>`;
    oppT.innerHTML = `<span>${scoreLabel}</span><b>${out.oppCalc.total}</b>`;
    // 平局时不加类；classList.add('') 会抛 DOMTokenList 异常
    const selfCls = out.result === 'win' ? 'win' : out.result === 'lose' ? 'lose' : '';
    const oppCls = out.result === 'lose' ? 'win' : out.result === 'win' ? 'lose' : '';
    if (selfCls) selfT.classList.add(selfCls);
    if (oppCls) oppT.classList.add(oppCls);
    await this.pause(420);
  }

  /** 结算明细·机制段（阶段 B）：招牌被压制与否 / 破绽本场状态 / 修正生效逐条解释 */
  async revealMech(out, session) {
    if (!out.mech || !session.npc || !session.npc.mech) return;
    const lines = settleLines(session.npc, out.mech, { styleNames: STYLE_NAMES, mannerNames: session.mannerNames || {} });
    if (!lines.length) return;
    const box = document.createElement('div');
    box.className = 'mech-result scroll-frame';
    box.innerHTML = `<div class="ph">机制结算　<span style="font-size:11px;color:var(--mo-3)">招牌 · 破绽 · 修正</span></div>` +
      lines.map(l => `<div class="mech-line tone-${l.tone}">
        <span class="lb">${esc(l.label)}</span><span class="bd">${esc(l.body)}</span></div>`).join('');
    this.el.querySelector('#btPanel').appendChild(box);
    await this.pause(700);
  }

  /** 知人论世揭示：把结算时写入 session._revealLines 的洞察逐条呈现 */
  async revealInsight(session) {
    const lines = (session && session._revealLines) || [];
    if (!lines.length) return;
    const box = document.createElement('div');
    box.className = 'mech-result scroll-frame';
    box.innerHTML = `<div class="ph">知人论世　<span style="font-size:11px;color:var(--mo-3)">洞察</span></div>` +
      lines.map(l => `<div class="mech-line tone-info"><span class="lb">洞察</span><span class="bd">${esc(l)}</span></div>`).join('');
    const panel = this.el.querySelector('#btPanel');
    if (panel) panel.appendChild(box);
    await this.pause(700);
  }

  /** 殿试场间评语（阶段 B）：机制主考官王侍郎的「跨场适应」叙事化 */
  palaceVerdict(out, session) {
    if (!session.isPalace || !session.npc || !session.npc.mech) return null;
    const name = session.npc.name || '主考官';
    const layers = Number(session.palaceLayers) || 0;
    const won = out.result === 'win';
    // 跨场适应招牌存在时才出评语
    const sig = session.npc.mech.signature || {};
    const main = sig.main || sig;
    if (main.template !== 'sig_palace_adapt') return null;
    if (!won && out.result !== 'draw') return `「${name}」在卷边记下一笔：「你常用的路数我已经看清了，下回不妨换个写法。」`;
    if (layers >= 2) return `「${name}」点头道：「连换两回章法，确实懂得随机应变。」`;
    return `「${name}」合上考卷，已经记下了你这一场所用的文体与文风。`;
  }

  async showVerdict(out, session) {
    const txt = { win: '勝', lose: '負', draw: '平' }[out.result];
    // 败北灵感惩罚与结算逻辑一致（含会试/殿试 Late 档与「科场风起」翻倍），由引擎预填到 session.projLoseInsp
    const loseInsp = typeof session.projLoseInspFor === 'function' ? session.projLoseInspFor(out.style)
      : session.projLoseInsp != null ? session.projLoseInsp
      : ((this.cfg.inspiration || {}).battleLoseExtra ?? -3);
    const drawPct = Math.round(BATTLE_COEF.drawRatio * 100);
    const defaultSub = {
      win: out.upset ? '以弱胜强，漂亮拿下一场！' : '顺利取胜。',
      lose: `本场落败，灵感 ${signed(loseInsp)}。已得的属性与修习进度仍会保留。`,
      draw: `双方仅差 ${Math.abs(out.selfCalc.total - out.oppCalc.total)} 分（差距 ≤${drawPct}%），判为平局。`
    }[out.result];
    const copy = session.copy || {};
    const sub = session.practice ? "练习结束，棋盘资源与战绩保持原样。" : ({ win: copy.verdictWin, lose: copy.verdictLose, draw: copy.verdictDraw }[out.result]) || defaultSub;

    const d = document.createElement('div');
    d.className = 'bt-result ' + out.result;
    const receipt = out.receipt;
    const why = receipt?.explanation || sub;
    d.innerHTML = `${txt}<div class="bt-reason" style="font-size:16px;letter-spacing:.04em;line-height:1.6;margin-top:6px;color:#fff1d3">${esc(why)}</div>`;
    this.el.appendChild(d);
    if (receipt) {
      const review = document.createElement('details');
      review.className = 'bt-review';
      const costs = receipt.actives.reduce((total,t) => total + t.cost, 0);
      review.innerHTML = `<summary>算分明细 · 追加耗 ${receipt.spent} · 文心耗 ${costs} · 收笔余 ${receipt.left}</summary>
        <p>${esc(sub)}</p>
        <p>原骰 ${receipt.raw.join('、')}　计分骰 ${receipt.pips.join('、')}　${receipt.fixed != null ? '固定发挥 ' + receipt.fixed + ' 分' : '骰面 +' + receipt.pct + '% · 追加使作品 +' + receipt.extraPct + '%'}</p>
        ${[out.selfCalc,out.oppCalc].map((calc, i) => `<h4>${i ? '对手' : '我方'} · ${calc.total} 分</h4>${calc.items.map(item => `<div>${esc(item.label)} ${item.value} 分 · ${esc(item.detail)}</div>`).join('')}`).join('')}`;
      review.append(...(this.extraLines || []));
      this.el.appendChild(review);
    }

    // 殿试场间评语（阶段 B）：机制主考官王侍郎每场后据战况出语，层数越高越显「察变」
    const palaceR = this.palaceVerdict(out, session);
    if (palaceR) {
      const p = document.createElement('div');
      p.className = 'palace-remark';
      p.textContent = palaceR;
      this.el.appendChild(p);
    }

    if (!out.mech?.wea?.hit) play(out.result === 'win' ? 'win' : out.result === 'lose' ? 'lose' : 'choice');
    if (!this.skipReveal && out.result === 'win') goldBurst(this.el, 34);

    // 入门卷·师友点拨复盘卡：仅首败且本阶段尚未点拨时展示（资格由引擎预计算到 session._aidEligibleForLoss）。
    if (out.result === 'lose' && session._aidEligibleForLoss) {
      const cardHtml = mentorAidCardHTML(out);
      const wrap = document.createElement('div');
      wrap.innerHTML = cardHtml;
      if (wrap.firstElementChild) this.el.appendChild(wrap.firstElementChild);
    }

    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.style.marginTop = '12px';
    btn.textContent = (out.result === 'lose' && session._aidEligibleForLoss)
      ? '记下了，继续走棋'
      : (copy.closeButton || (session.isHiddenFinal ? '查看终卷' : session.isPalace ? '继续殿试' : '返回棋盘'));
    if (session.practice) btn.textContent = "回到棋盘";
    btn.id = "btClose";
    this.el.appendChild(btn);
    await new Promise(r => btn.addEventListener('click', r));
  }
}

function lineEl(item) {
  const d = document.createElement('div');
  d.className = `score-line k-${item.key}`;
  d.innerHTML = `<span class="lb">${item.label}</span><span class="dt">${esc(item.detail)}</span>
    <span class="vv">${item.value >= 0 ? '+' : ''}${item.value}</span>`;
  return d;
}

