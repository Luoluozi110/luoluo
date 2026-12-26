// 引擎装配层
// 把「配置 → Game 实例 → UI 适配器 → 视图模型」这条链路收在一处，页面只消费结果。
//
// 三条约束：
// 1. 配置在小程序里不再 fetch，来自 scripts/build-engine.mjs 编译出的 embed-config.js。
// 2. Game 实例与 cfg 只存在于 JS 层，绝不进 setData —— 渲染只吃 project() 产出的视图模型。
// 3. normalizeConfig 会就地补派生结构，每次开局必须给深拷贝，否则多局之间互相污染。

import { RAW_CONFIG } from '../engine/embed-config.js';
import { normalizeConfig, normalizeNpcIds } from '../engine/config.js';
import { routePreview } from '../engine/route-preview.js';
import { journalView } from './journal.js';
import { Game, schoolStartPreview } from '../engine/game.js';
import { createRunRandom } from '../engine/run-random.js';
import { ATTR_NAMES, CREATIVE_KEYS, BASIC_KEYS } from '../engine/rules.js';
import * as Save from '../engine/save.js';
import { createUiAdapter } from './ui-adapter.js';

const ATTR_ORDER = CREATIVE_KEYS.concat(BASIC_KEYS);

/**
 * 流派列表：schools 是纯文案配置，normalizeConfig 不处理它，
 * 因此可以直接读原始数据，省去一次昂贵的归一化。
 */
export function listSchools() {
  const list = Array.isArray(RAW_CONFIG.schools) ? RAW_CONFIG.schools : [];
  return list.map((sc) => ({
    id: sc.id,
    name: sc.name || '未名流派',
    desc: sc.desc || sc.slogan || '',
    homeManner: sc.homeManner || null,
  }));
}

export function schoolChoices(tutorial = false) {
  const cfg = buildConfig();
  return cfg.schools.map(sc => {
    const p = schoolStartPreview(cfg, sc, { tutorial });
    const offer = sc.schoolMechanics?.talentConversion;
    const unit = { strategy:'构思', manuscript:'稿页', insight:'心得' };
    return {
      id: sc.id, name: sc.name, motto: sc.motto || '', mastery: p.masteryLevel,
      talent: p.talent?.name || '', level: p.level, desc: sc.desc || '',
      attrs: ATTR_ORDER.map(k => ATTR_NAMES[k] + ' ' + p.attrs[k]).join('  '),
      conversion: offer ? offer.label + ' · ' + offer.cost + ' ' + unit[offer.resource] +
        ' · ' + Math.round(offer.chance * 100) + '% 机会' : '',
    };
  });
}

export function getSchool(schoolId) {
  return listSchools().find((s) => s.id === schoolId) || null;
}

/** 构造一份可供 Game 使用的归一化配置 */
export function buildConfig() {
  const cfg = JSON.parse(JSON.stringify(RAW_CONFIG));
  normalizeNpcIds(cfg);
  return normalizeConfig(cfg);
}

/**
 * 开一局。返回的 game 挂在页面实例上，不要放进 data。
 * @param {object} opts
 * @param {string} opts.schoolId
 * @param {string} opts.playerName
 * @param {Array}  opts.loadout   开局携带的文心
 * @param {(evt:object)=>boolean|void} opts.sink UI 事件出口，返回 true 表示接管选择
 * @param {boolean} opts.autoAnswer 仅供无界面自检显式启用
 */
export function startGame(opts = {}) {
  const cfg = buildConfig();
  const events = [];
  const sink = (evt) => {
    // 不保留待处理的 Promise、战斗会话或每次通知的完整状态。
    if (opts.recordEvents === true) events.push({ type: evt.type, key: evt.key });
    if (typeof opts.sink === 'function') return opts.sink(evt);
  };

  const ui = createUiAdapter({ autoAnswer: opts.autoAnswer === true, sink });
  const game = new Game(cfg, ui, createRunRandom(opts.seed));
  const schoolId = opts.schoolId || (listSchools()[0] && listSchools()[0].id);
  game.start(schoolId, {
    tutorial: opts.tutorial === true,
    loadout: opts.tutorial ? [] : opts.loadout || [],
    name: opts.playerName || '',
  });

  // 回合内的中间结果不落盘。页面收到完整回合后写档，局外操作即时保存。
  game.onForceSave = () => !game.turnInProgress && saveCurrentRun(game);

  return { game, ui, events, cfg };
}

/* ---------------- 存档 ---------------- */

/** 是否存在可续玩的存档 */
export function hasSavedRun(tutorial = false) {
  try {
    return Save.hasRun({ tutorial });
  } catch (err) {
    console.warn('[runtime] 存档检查失败', err);
    return false;
  }
}

/** 落盘当前对局（引擎通过 onForceSave 自动调用） */
export function saveCurrentRun(game, slot) {
  if (!game || !game.s || game.s.over) return { ok: false, reason: 'no-run' };
  try {
    return Save.saveRun(game, slot);
  } catch (err) {
    // 存档失败不能影响对局本身
    console.error('[runtime] 存档失败', err);
    return { ok: false, error: String(err && err.message) };
  }
}

/** 清除自动存档槽（对局结束或重开新局时） */
export function clearSavedRun(tutorial = false, runId) {
  try {
    const slot = tutorial ? Save.RUN_SAVE_TUTORIAL_KEY : Save.RUN_SAVE_KEY;
    const saved = Save.loadRun(slot);
    if (!runId || saved?.state?.runId === runId) Save.clearRun(slot);
  } catch (err) {
    console.warn('[runtime] 清除存档失败', err);
  }
}

/**
 * 续玩存档。
 *
 * deserializeRun 只还原可序列化数据，依赖运行时引用的部分（羁绊集合、派生结构）
 * 必须再调 rehydrate 补齐 —— 漏掉这一步会表现为「属性对但羁绊全失效」。
 *
 * @returns {{ok:boolean, game?:object, error?:string, turn?:number}}
 */
export function resumeGame(opts = {}) {
  let best = null;
  try {
    best = Save.loadBestRun({latest:true, tutorial:opts.tutorial === true, slot:opts.slot});
  } catch (err) {
    return { ok: false, error: '存档读取异常' };
  }
  if (!best || !best.obj) return { ok: false, error: '没有可续玩的存档' };
  if (best.obj.__corrupt) {
    return { ok: false, error: '存档已损坏，已保留原始数据' };
  }

  try {
    const cfg = buildConfig();
    const res = Save.deserializeRun(best.obj, cfg);
    if (!res || !res.ok) {
      return { ok: false, error: (res && res.error) || '存档校验未通过' };
    }

    const sink = opts.sink || (() => {});
    const ui = createUiAdapter({ autoAnswer: opts.autoAnswer === true, sink });
    const game = new Game(cfg, ui);
    game.s = res.state;
    game.onForceSave = () => !game.turnInProgress && saveCurrentRun(game);
    game.rehydrate();

    return { ok: true, game, cfg, warnings:res.warnings, turn: Number(game.s && game.s.turn) || 0 };
  } catch (_) {
    return {ok:false, error:'存档内容无法还原，已保留原始数据'};
  }
}

/**
 * 推进一步：一个完整回合。
 * @returns {Promise<boolean>} 是否还能继续（false 表示已结算）
 */
export async function playTurn(game) {
  if (!game || !game.s || game.s.over) return false;
  await game.playTurn();
  return !(game.s && game.s.over);
}

/**
 * 视图模型：把引擎状态投影成渲染真正需要的最小字段集。
 * 刻意保持扁平与轻量 —— 这是唯一允许进入 setData 的东西。
 */
export function project(game) {
  const s = game && game.s;
  if (!s) return null;

  const cell = typeof game.currentCell === 'function' ? game.currentCell() : null;
  const attrs = s.attrs || {};
  const battle = s.battle || {};
  const log = Array.isArray(s.log) ? s.log : [];

  const a = s.abilityState;
  const plan = game.strategyPlans()[a.strategy.plan];
  return {
    tutorial: !!s.tutorial,
    phaseName: game.currentStagePresentation().stageName,
    route: routePreview(game.cfg.board, s),
    moveCost: game.plannedMoveCost(),
    insight: a.insight, charges: a.strategy.charges, pages: a.manuscript.pages,
    plan: plan?.name || '',
    weather: s.sky.map(x => x.card.name + ' · 余 ' + x.left + ' 回合').join('  '),
    journal: journalView(game.sideQuestJournal()),
    synergies: game.synergySet().map(sy => ({id:sy.id, name:sy.name, desc:sy.desc || ''})),
    playerName: s.playerName || '',
    schoolName: (s.school && s.school.name) || '',
    turn: Number(s.turn) || 0,
    lap: Number(s.lap) || 1,
    phase: s.phase || '',
    inspiration: Number(s.inspiration) || 0,
    inspirationMax: Number(s.inspirationMax) || 0,
    pos: Number(s.pos) || 0,
    cellName: (cell && cell.name) || '',
    cellType: (cell && cell.type) || '',
    attrRows: ATTR_ORDER.map((key) => ({
      key,
      name: ATTR_NAMES[key] || key,
      value: Number(attrs[key]) || 0,
    })),
    battle: {
      win: Number(battle.win) || 0,
      draw: Number(battle.draw) || 0,
      loss: Number(battle.loss) || 0,
      streak: Number(battle.streak) || 0,
    },
    passiveCount: (s.passive || []).length,
    activeCount: (s.active || []).length,
    // 引擎的日志条目是 { turn, text, ...meta }，只取渲染需要的两个字段
    logRows: log.slice(-6).reverse().map((entry, index) => ({
      index,
      turn: Number(entry && entry.turn) || 0,
      text: String((entry && entry.text) || entry || ''),
    })),
    over: !!s.over,
    endReason: s.endReason || '',
  };
}

/** 把 summary 转成结算页可直接渲染的形状 */
export function projectSummary(summary) {
  const dimensions = summary?.dims || summary?.sixDim;
  if (!summary) return null;
  return {
    tutorial: !!summary.tutorialRun,
    comment: summary.comment || '',
    unlocks: (summary.newUnlocks || []).map(card => card.name).filter(Boolean).join('、'),
    mastery: summary.mastery ? '造诣 +' + summary.mastery.gained + ' · ' + summary.mastery.after.level + ' 级' : '',
    total: Number(summary.total) || 0,
    reason: summary.reason || '',
    progressNotice: summary.alreadySettled ? '此局已计入战绩，重玩不重复增加造诣'
      : summary.progressTemporary ? '本次成长仅暂存，退出后可能丢失' : '',
    reasonText: summary.reasonText || '对局结束',
    grade: summary.grade ? { id: summary.grade.id, name: summary.grade.name } : null,
    highlight: summary.recap?.play?.line || '',
    explanation: summary.recap?.play?.explanation || '',
    suggestion: summary.recap?.suggestion || '',
    sixDim: Array.isArray(dimensions)
      ? dimensions.map((d) => ({ key: d.key, name: d.name || d.key, score: Number(d.score) || 0 }))
      : [],
    endScroll: summary.endScroll || null,
    inkEpilogue: summary.inkEpilogue || '',
    narrativeEpilogue: summary.narrativeEpilogue || '',
  };
}
