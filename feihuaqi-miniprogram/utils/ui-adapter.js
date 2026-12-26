// UI 适配器：引擎回调 → 事件流，以及「玩家决策」的挂起通道
//
// 引擎不直接碰 DOM，它通过注入的 ui 对象反向调用：floatAttrs / showQuiz / runBattle …
// 小程序没有 DOM，这条通道改造成两条支路：
//
//  1. 通知类（飘字、提示、状态同步）：转成事件交给 sink，由页面自行决定要不要渲染。
//  2. 决策类（答题、战斗、抉择）：必须拿到返回值引擎才能继续。
//     适配器发一个 request 事件并挂起 Promise；页面渲染界面、玩家操作后调用 evt.resolve(value)，
//     引擎的 await 才得以继续。只有离线模拟器能显式启用自动应答。
//
// 这份适配器同时被小程序页面和 Node 自检复用，因此不能引用 wx。

import { journalView } from './journal.js';
import { talentEffectText } from '../engine/talent-text.js';
import { intentHint, weaknessHint } from '../engine/mech-hints.js';
import { ATTR_NAMES, STYLE_NAMES, CREATIVE_KEYS } from '../engine/rules.js';

const DEFAULT_PASSIVE_MAX = 8;

function pickStrongestStyle(session) {
  const attrs = session && session.playerAttrs ? session.playerAttrs : {};
  const pool = CREATIVE_KEYS.filter((st) => !session || session.canUseStyle(st));
  const usable = pool.length ? pool : ['shi'];
  let best = usable[0];
  for (const st of usable) if ((attrs[st] || 0) > (attrs[best] || 0)) best = st;
  return best;
}

/* ---------------- 投影：把引擎对象压成可进 setData 的扁平数据 ---------------- */

function projectQuiz(q, opt) {
  const options = Array.isArray(q && q.options) ? q.options : [];
  return {
    id: (q && q.id) || '',
    type: (q && q.type) || 'knowledge',
    category: (q && q.category) || '',
    stem: (q && q.stem) || '',
    scenario: (q && q.scenario) || '',
    options: options.map((item, index) => ({
      index,
      text: typeof item === 'string' ? item : String((item && item.text) || ''),
    })),
    seconds: (opt && opt.seconds) || 0,
  };
}

function effectBrief(effect) {
  if (!effect) return '';
  const delta = (name,n) => name + (n > 0 ? ' +' : ' ') + n;
  const parts = Object.entries(effect.attrs || {}).map(([key,n]) => delta(ATTR_NAMES[key] || key,n));
  if (effect.inspiration) parts.push(delta('灵感',effect.inspiration));
  if (effect.inspirationMax) parts.push(delta('灵感上限',effect.inspirationMax));
  return parts.join('　');
}

function projectEvent(ev) {
  if (!ev) return null;
  return {
    id: ev.id || '',
    name: ev.name || ev.title || '奇遇',
    text: ev.text || ev.desc || '',
    options: (ev.choices || ev.options || []).map((o, i) => ({
      index: i,
      text: o.text || o.label || '',
      desc: o.desc || effectBrief(o.effect),
    })),
  };
}

function projectSky(card) {
  if (!card) return null;
  return {
    name: card.name || '天象',
    desc: card.desc || card.text || '',
    options: (card.choices || []).map((o,index) => ({
      index, value: o.id, text: o.name, desc: o.desc || ''
    })),
  };
}

function projectBattle(session) {
  if (!session) return null;
  const manners = session.manners || [];
  const mannerNames = session.mannerNames || {};
  const ctx = { styleNames: STYLE_NAMES, mannerNames, intentLocked: session.intentLocked };
  return {
    practice: !!session.practice,
    label: session.label || '论战对决',
    topic: session.topic || '',
    themeName: session.themeName || '',
    npcName: (session.npc && (session.npc.fullName || session.npc.name)) || '对手',
    npcDesc: (session.npc && (session.npc.desc || session.npc.title)) || '',
    inspiration: Number(session.inspiration) || 0,
    hints: intentHint(session.npc, session.intentLocked, ctx),
    weaknessText: (session.npc && session.npc.mech && weaknessHint(session.npc.mech, ctx)) || '',
    styles: CREATIVE_KEYS.map((key) => ({
      key,
      name: STYLE_NAMES[key] || key,
      score: Math.round(Number(session.styleScore ? session.styleScore(key) : 0) || 0),
      usable: session.canUseStyle ? session.canUseStyle(key) : true,
      hint: (session.styleHint && session.styleHint(key)) || '',
    })),
    manners: manners.map((key) => {
      const raw = Number(session.affinityOf ? session.affinityOf(key) : 0);
      const pct = Math.round(raw * 100);
      return {
        key,
        name: mannerNames[key] || key,
        affinity: Math.round(raw * 100) / 100,
        affinityPct: (pct > 0 ? '+' : '') + pct + '%',
        stars: (session.starsOf && session.starsOf(key)) || 0,
      };
    }),
    // 主动文心：本场可消费的一次性能力
    actives: (session.activeTalents || []).filter(t => t.effect?.mode !== "polarize").map((t, i) => ({
      cost: session.activeCost(t.id),
      index: i,
      id: t.id,
      name: t.name,
      desc: talentEffectText(t),
    })),
  };
}

function projectTalentChoice(talent, list) {
  return {
    incoming: talent ? { id: talent.id, name: talent.name, desc: talentEffectText(talent) } : null,
    owned: (list || []).map((t, i) => ({
      index: i,
      id: t.id,
      name: t.name,
      desc: talentEffectText(t),
    })),
  };
}

// 科考阶段的中文名，用于弹窗标题
const PHASE_NAMES = {
  child: '童生',
  xiucai: '秀才',
  juren: '举人',
  jinshi: '进士',
  palace: '殿试',
  lap1: '初试',
  lap2: '会试',
  secret: '桃源',
};

// 章末「开卷句」候选：{ chapter, selectedId, candidates:[{id,text,motif,tone}] }
function projectChapterDraft(draft) {
  if (!draft || !Array.isArray(draft.candidates)) return null;
  return {
    chapter: draft.chapter || '',
    selectedId: draft.selectedId || '',
    candidates: draft.candidates.map((line) => ({
      id: line.id,
      text: line.text,
      motif: line.motif || '',
      tone: line.tone || '',
    })),
  };
}

function projectEchoes(echoes) {
  return (echoes || []).map(({id,title,text,mark,prop}) => ({
    id, title:title || '旧选回声', text:text || '', mark:mark || '', prop:prop || ''
  }));
}

function projectStageChange(gate, state) {
  const phase = (state && state.phase) || (gate && gate.phase) || '';
  const raw = gate && gate.chapterTactics;
  const tacticList = Array.isArray(raw) ? raw : Array.isArray(raw && raw.list) ? raw.list : [];
  return {
    phase,
    phaseName: PHASE_NAMES[phase] || phase,
    inkSummary: (gate && gate.inkSummary) || null,
    tactics: tacticList.map((t) => (typeof t === 'string' ? { text: t } : { text: t.text || t.name || '' })),
    hasRelations: !!gate?.relations?.length,
    echoes:projectEchoes(gate?.echoes),
    chapter: projectChapterDraft(gate && gate.chapterDraft),
  };
}

function projectScenic(cell, cost, curInsp, meta) {
  const journal = meta && meta.sideQuest;
  const cur = Number(curInsp) || 0;
  const need = Number(cost) || 0;
  return {
    cellName: (cell && cell.name) || '名胜',
    cost: need,
    inspiration: cur,
    enough: cur >= need,
    canStartSideQuest: !!(meta && meta.canStartSideQuest),
    hasJournal: !!(journal && journal.route),
    canChooseTalent: !!(journal && journal.state && journal.state.talentOfferGenerated &&
      !journal.state.talentClaimedId && !journal.state.talentOfferExpired),
    sideQuestStage: (journal && journal.state && journal.state.stage) || '',
  };
}

function projectScenicTalent(candidates, meta) {
  return {
    title: (meta && meta.title) || '三心择一',
    intro: (meta && meta.intro) || '',
    costText: (meta && meta.costText) || (meta && meta.cost != null ? '确认消耗 ' + meta.cost + ' 灵感，中途离开不扣费。' : ''),
    cancelText: (meta && meta.cancelText) || '暂不收取',
    candidates: (candidates || []).map((t, i) => ({
      index: i,
      id: t.id,
      name: t.name,
      desc: talentEffectText(t),
    })),
  };
}

function projectPalaceIntro(themes, names, inkSummary, questions, echoes, sideQuestFinal, draft) {
  return {
    themes: themes || [],
    names: names || [],
    inkSummary: inkSummary || null,
    questionCount: Array.isArray(questions) ? questions.length : 0,
    echoCount: Array.isArray(echoes) ? echoes.length : 0,
    echoes:projectEchoes(echoes),
    hasSideQuestFinal: !!sideQuestFinal,
    chapter: projectChapterDraft(draft),
  };
}

/**
 * @param {object} options
 * @param {(evt:object)=>boolean|void} options.sink 事件出口。
 *        收到 request 事件时返回 true 表示页面接管。
 * @param {boolean} options.autoAnswer 仅用于无界面模拟，正式局禁用。
 */
export function createUiAdapter(options = {}) {
  const sink = typeof options.sink === 'function' ? options.sink : () => {};
  const emit = (type, payload) => sink(Object.assign({ type }, payload || {}));

  /**
   * 发起一次「玩家决策」。
   * view 是可序列化的数据（进 setData），raw 是引擎原始对象（挂页面实例，绝不进 data）。
   */
  let pending = null;
  let closed = false;
  let sequence = 0;
  function failure(code, key) {
    return Object.assign(new Error('未完成玩家选择 ' + key), { code, key });
  }
  function request(key, view, raw, fallback) {
    if (closed) return Promise.reject(failure('DECISION_CANCELLED', key));
    if (pending) return Promise.reject(failure('DECISION_BUSY', key));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const settle = (done, value) => {
        if (!pending || pending.id !== id) return;
        pending = null;
        done(value);
      };
      const finish = value => settle(resolve, value);
      const fail = error => settle(reject, error);
      pending = { id, cancel: () => fail(failure('DECISION_CANCELLED', key)) };
      try {
        const taken = sink({ type:'request', key, view, raw, requestId:id, resolve:finish }) === true;
        if (taken || !pending || pending.id !== id) return;
        if (options.autoAnswer !== true) return fail(failure('DECISION_UNHANDLED', key));
        finish(typeof fallback === 'function' ? fallback() : fallback);
      } catch (err) {
        fail(err);
      }
    });
  }

  /* ---------------- 仅供模拟器使用 ---------------- */
  const auto = {
    quiz: (q) => ({ index: Number.isInteger(q && q.answer) ? q.answer : 0, timedOut: false }),
    replaceTalent: (list) =>
      Array.isArray(list) && list.length >= DEFAULT_PASSIVE_MAX ? list.length - 1 : null,
    bowen: () => 'broad',
    scenic: () => false,
    scenicTalent: candidates => candidates && candidates.length ? 0 : -1,
    sideQuest: routes => routes && routes.length ? routes[0].id : '',
    sideQuestFinal: () => null,
    stageChange: () => '',
    plannedMove: () => null,
    palaceIntro: () => null,
    hiddenFinal: () => false,
    event: () => 0,
  };

  return {
    dispose() {
      closed = true;
      if (pending) pending.cancel();
    },

    /* ---------- 通知类 ---------- */
    floatAttrs: (out, _anchor, reason) => emit('attrs', { values: out, reason }),
    floatInspiration: (real, reason) => emit('inspiration', { value: real, reason }),
    floatInspirationMax: (real, reason) => emit('inspirationMax', { value: real, reason }),
    recordLog: (entry) => emit('log', { entry }),
    toast: (text) => emit('toast', { text }),
    onState: (s) => emit('state', { state: s }),
    showChoiceEcho: (echo) => emit('choiceEcho', { echo }),
    showEventEcho: (echo) => emit('eventEcho', { echo }),
    showDice: (d) => emit('dice', { value: d }),
    movePiece: (s) => emit('move', { state: s }),
    highlightCell: (c) => emit('highlight', { cell: c }),
    syncStageRing: (s) => emit('stageRing', { state: s }),
    skyExpired: (card) => emit('skyExpired', { card }),
    showZeitgeist: (z) => emit('zeitgeist', { z }),
    showQuizResult: (q, ans, ok) => {
      const pick = q.options && q.options[ans.index];
      const choice = q.type === 'choice';
      const feedback = choice && pick && pick.resultText;
      const right = !choice && q.options?.[q.answer];
      const correct = typeof right === 'string' ? right : right?.text;
      return request('quizResult', {
        title: ans.timedOut ? '已超时' : choice ? '已完成选择' : ok ? '答对了' : '答错了',
        text: [correct ? '参考答案 · ' + correct : '', feedback || q.analysis ||
          (ans.timedOut ? '本题未作答' : choice ? '已记录你的选择' : ok ? '已完成考课' : '未能答对')].filter(Boolean).join('\n'),
      }, null, undefined);
    },
    showTalentGain: (t, meta) => emit('talentGain', { talent: t, meta }),
    showSideQuestAct: (route, act, meta) => request('sideQuestAct', {
      title: act.title, text: act.text,
      options: (act.options || []).map((o,index) => ({
        index, text:o.label, value:index, desc:meta && meta.suppressReward ? '' : effectBrief(o.effect)
      })),
    }, act, 0),
    showSideQuestComplete: (route, state) => emit('sideQuestComplete', { route, state }),
    showSideQuestJournal: journal => request('journal', {
      title: journal.route.name,
      text: [journal.route.intro, ...journalView(journal).lines].filter(Boolean).join('\n'),
      options: [{ index:0, value:0, text:'继续前行' }],
    }, null, 0),

    /* ---------- 决策类 ---------- */
    async showQuiz(q, opt) {
      return request('quiz', projectQuiz(q, opt), q, () => auto.quiz(q));
    },

    async showEvent(ev) {
      return request('event', projectEvent(ev), ev, () => auto.event(ev));
    },

    async showSky(card) {
      return request('sky', projectSky(card), card, undefined);
    },

    async showBowenChoice() {
      return request('bowen', null, null, auto.bowen);
    },

    async askReplaceTalent(talent, list) {
      return request('replaceTalent', projectTalentChoice(talent, list), list, () =>
        auto.replaceTalent(list)
      );
    },

    // 返回 true/'draw'（访胜抽签）| 'sidequest' | 'talent' | 'journal' | false（离开）
    // 引擎兼容布尔返回：true 等同 'draw'
    async askScenic(cell, cost, curInsp, meta) {
      return request('scenic', projectScenic(cell, cost, curInsp, meta), cell, auto.scenic);
    },

    // 返回候选索引；-1 表示放弃
    async chooseScenicTalent(candidates, meta) {
      return request(
        'scenicTalent',
        projectScenicTalent(candidates, meta),
        candidates,
        () => auto.scenicTalent(candidates)
      );
    },

    async chooseSideQuest(routes) {
      return request('sideQuest', {
        title:'开启名胜支线', text:'选定后本局将开启该支线，同时放弃本次名胜抽文心。',
        options: routes.map((route,index) => ({index, text:route.name, value:route.id, desc:route.intro})),
        cancelText:'暂不开启'
      }, routes, () => auto.sideQuest(routes));
    },

    async askSideQuestFinal(meta) {
      return request('sideQuestFinal', {
        title: meta.route.name + ' · 殿试前抉择',
        options: [
          {index:0, text:'带入殿试加分', value:'carry', desc:'花 ' + meta.cost + ' 点灵感换殿试加成', disabled:!meta.canCarry},
          {index:1, text:'放下并回灵感', value:'release', desc:'立即恢复灵感，不加殿试得分'},
        ],
      }, meta, 'release');
    },

    // 返回所选「开卷句」id；返回空值则用该章的默认句
    async showStageChange(gate, state) {
      return request('stageChange', projectStageChange(gate, state), gate, auto.stageChange);
    },


    // 殿试开场：返回所选章末句 id（same 契约）
    async showPalaceIntro(themes, names, inkSummary, questions, echoes, sideQuestFinal, draft) {
      return request(
        'palaceIntro',
        projectPalaceIntro(themes, names, inkSummary, questions, echoes, sideQuestFinal, draft),
        draft,
        auto.palaceIntro
      );
    },

    async askHiddenFinal() {
      return request('hiddenFinal', {
        title:'桃源终局',text:'已通过殿试（金榜已定），是否进入终圈挑战桃花仙人？',
        options:[{index:0, text:'进入终圈挑战', value:true},{index:1, text:'直接结算金榜', value:false}],
      }, null, auto.hiddenFinal);
    },

    showPrologue: () => emit('prologue', {}),
    showBattleTutorial: () => emit('battleTutorial', {}),
    showLap2Intro: () => emit('lap2Intro', {}),
    showHiddenFinalRing: () => emit('hiddenFinalRing', {}),
    showHiddenFinalVictory: (out) => emit('hiddenFinalVictory', { out }),
    showHiddenFinalDefeat: (out) => emit('hiddenFinalDefeat', { out }),

    /* ---------- 战斗：交给页面驱动六步对决 ---------- */
    async runBattle(session) {
      // 页面接管后自己在里面走完 选文体 → 选风格 → 掷骰 → 追加 → 收笔，
      return request('battle', projectBattle(session), session, () => {
        const d = session.dice;
        const start = d.begin(pickStrongestStyle(session), session.manners[0]);
        return d.finish(d.first(start.revision).revision);
      });
    },

    /* ---------- 结算 ---------- */
    async showResult(summary) {
      emit('result', { summary });
    },
  };
}

export default createUiAdapter;
