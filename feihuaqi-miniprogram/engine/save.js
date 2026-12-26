import { engineStorage as localStorage } from '../utils/storage.js';
/**
 * save.js —— 对局「随时存档 / 读档」序列化层（v2）。
 * 仅负责把 Game 的运行时状态（this.s）与 localStorage 互转；
 * 不含任何 DOM 逻辑，引擎与 UI 共用。
 *
 * v2 相对 v1 的改动：
 *   - STATE_KEYS 白名单：只序列化受控字段，新增/删除引擎字段不再污染存档。
 *   - 引用按 ID 存储：school / passive / active / sky / loadout 只存 ID，
 *     读档时从当前 cfg 重新关联，配置更新后旧存档不引用过时对象。
 *   - 版本迁移 migrateRun：旧格式 → 当前格式（ID 引用、文心等级与流派状态），并清理已删除字段。
 *     单环存档因坐标空间与三圈地图不兼容，会被明确拒绝而不是静默传送。
 *   - 结构化校验 validateRun：坏档、缺字段、类型错误都能 graceful 降级。
 *   - 双槽位：自动槽 feihua_run_save + 手动槽 feihua_run_save_manual。
 *   - 日志截断：s.log 最多保留最近 150 条，防 localStorage 撑爆。
 *   - 写失败降级：localStorage → sessionStorage → 内存，且上报存储位置。
 */

import { normalizePoetryState } from './end-scroll.js';
import { validRunRandom } from './run-random.js';
import { normalizeRecap } from './run-recap.js';
import { SCALE, clampInt, legacyProgressToV2, legacyTenthsToV2 } from './numeric.js';

export const RUN_SAVE_KEY = 'feihua_run_save';               // 自动存档槽（每回合结束）
export const RUN_SAVE_MANUAL_KEY = 'feihua_run_save_manual'; // 手动存档槽（菜单「保存当前进度」）
export const RUN_SAVE_TUTORIAL_KEY = 'feihua_run_save_tutorial'; // 教学局存档槽（入门卷专用，与正式对局隔离）
export const RUN_SAVE_VERSION = 11;  // v10：数值 v2（属性/灵感/心得十倍，连续进度千分整数）
export const SAVE_WARN_BYTES = 3 * 1024 * 1024;              // 体积预警阈值 3MB

/** 新局写入前，原样保留旧局到独立续玩槽，避免新旧规则争用同一存档。 */
export function archiveLegacyRunSlots({ tutorial = false } = {}) {
  for (const name of ['localStorage', 'sessionStorage']) {
    let storage;
    try { storage = name === 'localStorage' ? localStorage : null; } catch (_) { continue; }
    if (!storage) continue;
    for (const key of tutorial ? [RUN_SAVE_TUTORIAL_KEY] : [RUN_SAVE_KEY, RUN_SAVE_MANUAL_KEY, RUN_SAVE_TUTORIAL_KEY]) {
      const raw = storage.getItem(key);
      if (!raw) continue;
      let obj;
      try { obj = JSON.parse(raw); } catch (_) { continue; }
      if (!(Number(obj.v) <= 10)) continue;
      const target = 'feihua_legacy_v2_' + key;
      let prior = null;
      try { prior = JSON.parse(storage.getItem(target) || 'null'); } catch (_) {}
      if (!prior || Number(obj.savedAt) > Number(prior.savedAt)) {
        storage.setItem(target, raw);
        if (storage.getItem(target) !== raw) throw new Error('未能保存旧局，请先释放存储空间');
      }
    }
  }
}

const LOG_MAX = 200;   // 超过则截断
const LOG_KEEP = 150;  // 截断后保留最近条数

export const TUTORIAL_STEPS = [
  'schoolSeen', 'firstMoveSeen', 'hudSeen', 'firstBattleSeen',
  'scoreSeen', 'talentSeen', 'abilitySeen', 'rulesVisited', 'practiceOffered'
];

export function normalizeTutorialState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(TUTORIAL_STEPS.map(key => [key, !!src[key]]));
}

/**
 * 入门卷状态归一化。缺省视为「开启 + 新玩家默认结构」，保证旧档读档不报错；
 * 旧存档是否真正开启由 game.js 读档路径按跨局完成局数补齐（save.js 不可反向依赖 album）。
 * 清洗非法战斗计数、版本号与阶段点拨记录，防止坏档污染运行态。
 */
export function normalizeOnboardingState(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const lossAid = (src.lossAidUsedByPhase && typeof src.lossAidUsedByPhase === 'object') ? src.lossAidUsedByPhase : {};
  return {
    version: Number(src.version) || 1,
    enabled: src.enabled !== false,
    disabledByPlayer: !!src.disabledByPlayer,
    battleCount: Math.max(0, Number(src.battleCount) || 0),
    lossAidUsedByPhase: lossAid,
    firstBattleCompleted: !!src.firstBattleCompleted,
    firstGateCompleted: !!src.firstGateCompleted,
    introSeen: !!src.introSeen
  };
}

/** 参与序列化的运行时状态白名单 */
const STATE_KEYS = [
  'runId', 'masteryLevel', 'randomState', 'codexAtStart', 'recap',
  'numericVersion', 'school', 'playerName', 'attrs', 'inspiration', 'inspirationMax',
  'passive', 'active', 'track', 'pos', 'branchId', 'branchIndex',
  'lap', 'routeIndex', 'ringId', 'phaseGateSeen', 'turn', 'phase', 'plannedMoveDice', 'sky', 'nextBattlePct', 'battle', 'events',
  'quiz', 'choiceHistory', 'narrativeState', 'poetryState', 'seenEvents', 'usedQuestions', 'palaceWins', 'palaceDone',
  'sideQuest',
  'zeitgeist', 'prologueSeen', 'tutorial', 'tutorialState', 'onboarding', 'affStreak', 'synergies', 'talentState', 'npcMech', 'loadout', 'titles',
  'talentLevels', 'schoolState', 'abilityState', 'albumState', 'secretFinal', 'over', 'reachedEnd', 'endReason', 'log'
];

/**
 * 取某文心「指定等级」的生效副本（与引擎 game.leveledTalent 同口径，供读档重建）。
 * effect 取自升级表 levels[level-1]（设计 Lv1 起为权威生效值）；主动文心附带该等级 cost。
 * 返回新对象，绝不改动 cfg 模板。
 */
function leveledClone(cfg, id, level) {
  const t = cfg.talentById && cfg.talentById.get(id);
  if (!t) return null;
  const up = cfg.talentUpgradeById && cfg.talentUpgradeById.get(id);
  const clone = { ...t };
  if (up && up.levels && up.levels[level - 1]) {
    clone.effect = JSON.parse(JSON.stringify(up.levels[level - 1].effect));
    if (up.levels[level - 1].cost != null) clone.cost = up.levels[level - 1].cost;
    else if (t.cost != null) clone.cost = t.cost;
  } else if (t.effect) {
    clone.effect = JSON.parse(JSON.stringify(t.effect));
  }
  return clone;
}

function hasLS() {
  try { return typeof localStorage !== 'undefined' && localStorage !== null; }
  catch (e) { return false; }
}
function hasSS() {
  try { return typeof sessionStorage !== 'undefined' && sessionStorage !== null; }
  catch (e) { return false; }
}

/** 内存兜底：所有 Web 存储不可用时仍能本局内存档/读档 */
const memorySlots = new Map();

/* ------------------------------------------------ 序列化辅助 */

function encodeValue(v) {
  if (v instanceof Set) return { __set: Array.from(v) };
  if (v instanceof Map) return { __map: Array.from(v.entries()) };
  try { return JSON.parse(JSON.stringify(v)); }
  catch (e) { return null; }
}

function decodeValue(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if ('__set' in v) return new Set(v.__set || []);
    if ('__map' in v) return new Map(v.__map || []);
  }
  return v;
}

/** 天赋/图鉴卡等「配置引用」统一只存 ID */
function idsOf(arr) {
  return (Array.isArray(arr) ? arr : [])
    .map(t => (typeof t === 'string' ? t : (t && t.id)))
    .filter(x => typeof x === 'string' && x);
}

function normalizeAlbumState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const progress = {};
  if (src.progress && typeof src.progress === 'object') {
    for (const [id, value] of Object.entries(src.progress)) {
      if (typeof id !== 'string' || !id) continue;
      const p = value && typeof value === 'object' ? value : {};
      const xp = Math.max(0, Number(p.xp) || 0);
      progress[id] = {
        xp,
        level: xp >= 16 ? 4 : xp >= 8 ? 3 : xp >= 3 ? 2 : 1,
        branch: typeof p.branch === 'string' ? p.branch.slice(0, 40) : '',
        branchLocked: !!p.branchLocked,
        uses: Math.max(0, Number(p.uses) || 0),
        wins: Math.max(0, Number(p.wins) || 0),
        draws: Math.max(0, Number(p.draws) || 0),
        losses: Math.max(0, Number(p.losses) || 0),
        styleUses: {
          shi: Math.max(0, Number(p.styleUses && p.styleUses.shi) || 0),
          ci: Math.max(0, Number(p.styleUses && p.styleUses.ci) || 0),
          lian: Math.max(0, Number(p.styleUses && p.styleUses.lian) || 0)
        },
        flags: p.flags && typeof p.flags === 'object' ? { ...p.flags } : {}
      };
    }
  }
  const branches = {};
  if (src.branches && typeof src.branches === 'object') {
    for (const [id, branch] of Object.entries(src.branches)) if (typeof id === 'string' && typeof branch === 'string') branches[id] = branch.slice(0, 40);
  }
  return {
    progress,
    branches,
    flags: src.flags && typeof src.flags === 'object' ? { ...src.flags } : {}
  };
}

function normalizeSideQuestState(raw, cfg) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const routes = (((cfg || {}).sidequests || {}).routes || []);
  const routeIds = new Set(routes.map(route => route && route.id).filter(Boolean));
  const routeId = routeIds.has(src.routeId) ? src.routeId : '';
  const stage = routeId && ['none', 'decision', 'climax', 'complete'].includes(src.stage) ? src.stage : 'none';
  const choices = (Array.isArray(src.choices) ? src.choices : []).map(choice => {
    const item = choice && typeof choice === 'object' ? choice : {};
    return {
      actId: typeof item.actId === 'string' ? item.actId.slice(0, 32) : '',
      optionId: typeof item.optionId === 'string' ? item.optionId.slice(0, 32) : '',
      axis: typeof item.axis === 'string' ? item.axis.slice(0, 16) : ''
    };
  }).filter(choice => choice.actId && choice.optionId).slice(-2);
  return {
    routeId,
    stage,
    startedAtCell: Number.isInteger(Number(src.startedAtCell)) ? Number(src.startedAtCell) : null,
    choices,
    merit: stage === 'complete' ? Math.max(1, Math.min(2, Number(src.merit) || 1)) : 0,
    climaxResult: ['win', 'draw', 'loss', 'late'].includes(src.climaxResult) ? src.climaxResult : '',
    pendingBattlePct: Math.max(0, Math.min(0.5, Number(src.pendingBattlePct) || 0)),
    finalChoice: ['carry', 'release'].includes(src.finalChoice) ? src.finalChoice : '',
    finalBonusPct: Math.max(0, Math.min(0.5, Number(src.finalBonusPct) || 0)),
    rewardClaimed: !!src.rewardClaimed,
    lateNoCarry: !!src.lateNoCarry,
    talentOfferIds: (Array.isArray(src.talentOfferIds) ? src.talentOfferIds : []).filter(id => typeof id === 'string').slice(0, 3),
    talentOfferGenerated: !!src.talentOfferGenerated,
    talentClaimedId: typeof src.talentClaimedId === 'string' ? src.talentClaimedId.slice(0, 32) : '',
    talentClaimCost: Math.max(0, Math.min(99, Number(src.talentClaimCost) || 6)),
    talentOfferExpired: !!src.talentOfferExpired,
    climaxNpcId: typeof src.climaxNpcId === 'string' ? src.climaxNpcId.slice(0, 64) : '',
    finalPrimaryNpcId: typeof src.finalPrimaryNpcId === 'string' ? src.finalPrimaryNpcId.slice(0, 64) : '',
    finalSecondaryNpcId: typeof src.finalSecondaryNpcId === 'string' ? src.finalSecondaryNpcId.slice(0, 64) : '',
    finalPackageId: typeof src.finalPackageId === 'string' ? src.finalPackageId.slice(0, 32) : ''
  };
}

/* ------------------------------------------------ 序列化 */

/** 把一局运行状态序列化为可存储对象 */
export function serializeRun(game) {
  const s = game && game.s;
  if (!s) return null;
  const state = {};
  for (const k of STATE_KEYS) {
    if (!(k in s)) continue;
    const v = s[k];
    switch (k) {
      case 'school':
        state.school = s.school && s.school.id ? { id: s.school.id } : null;
        break;
      case 'passive':
      case 'active':
        state[k] = idsOf(v);
        break;
      case 'sky':
        // v9：天象应势字段随档保存（choiceId / choiceUsed / choiceTriggeredAt），
        // 一次性应势兑现后立即存档，刷新页面不会重复获得。
        state.sky = (Array.isArray(v) ? v : [])
          .filter(sk => sk && sk.card && sk.card.id)
          .map(sk => ({
            id: sk.card.id,
            left: Number(sk.left) || 1,
            choiceId: sk.choiceId || null,
            choiceUsed: !!sk.choiceUsed,
            choiceTriggeredAt: Number(sk.choiceTriggeredAt) || null
          }));
        break;
      case 'loadout':
        state.loadout = idsOf(v);
        break;
      case 'tutorial':
        state.tutorial = v === true;   // 教学局标记缺省为 false（正式局），保证读档语义一致
        break;
      case 'log': {
        const log = Array.isArray(v) ? v : [];
        state.log = log.length > LOG_MAX ? log.slice(-LOG_KEEP) : log;
        break;
      }
      default:
        state[k] = encodeValue(v);
    }
  }
  if (game.rand?.snapshot) state.randomState = game.rand.snapshot();
  return {
    v: RUN_SAVE_VERSION, savedAt: Date.now(), state,
    kind: s.tutorial ? 'tutorial' : 'formal',
    rulesVersion: Number(s.numericVersion || game.cfg?.numericVersion) || 1,
    contentVersion: game.cfg?.contentRevision || '',
    checkpoint: { turn: s.turn, battles: Number(s.schoolState?.battleSeq) || 0 }
  };
}

/* ------------------------------------------------ 迁移与校验 */

/** 旧格式 → 当前格式：对象引用改 ID、补新增状态、清理已删除系统字段 */
function migrateRun(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.v >= RUN_SAVE_VERSION) return obj;
  const src = obj.state && typeof obj.state === 'object' ? obj.state : null;
  if (!src) return null;
  const state = {};
  for (const k of Object.keys(src)) {
    if (!STATE_KEYS.includes(k)) continue;   // 丢弃已删除字段（如 tendencies）与未知字段
    state[k] = src[k];
  }
  // school：v1 存的是完整对象
  if (state.school && typeof state.school === 'object' && !Array.isArray(state.school)) {
    state.school = state.school.id ? { id: state.school.id } : null;
  }
  // passive/active：v1 存天赋对象数组
  state.passive = idsOf(state.passive);
  state.active = idsOf(state.active);
  // sky：v1 存 { card, left }
  state.sky = (Array.isArray(state.sky) ? state.sky : [])
    .map(sk => (sk && sk.card ? { id: sk.card.id, left: Number(sk.left) || 1 } : sk))
    .filter(sk => sk && typeof sk.id === 'string');
  // loadout：v1 包装层可能存对象数组
  state.loadout = idsOf(state.loadout);
  // v3：旧档没有文心限次/互斥状态；默认空对象，不重复触发旧的一次性文心。
  state.talentState = (state.talentState && typeof state.talentState === 'object')
    ? state.talentState : { triggers: {}, flags: {}, activeUses: {} };
  state.talentState.activeUses = (state.talentState.activeUses && typeof state.talentState.activeUses === 'object')
    ? state.talentState.activeUses : {};
  // v4：文心等级。v3 及更早旧档无此字段 → 按持有文心置 Lv1（上限钳制推迟到 deserialize，因此处无 cfg）。
  if (!state.talentLevels || typeof state.talentLevels !== 'object') {
    state.talentLevels = {};
    for (const id of [...idsOf(state.passive), ...idsOf(state.active)]) state.talentLevels[id] = 1;
  }
  // v5：三流派局内进度；旧档不补发收益，只建立安全空状态。
  if (!state.schoolState || typeof state.schoolState !== 'object') {
    state.schoolState = { type: '', knowledge: 0, knowledgeTriggered: false, inspirationAccumulator: 0,
      qishiTalentDropObtained: false, battleSeq: 0, settledBattleIds: [] };
  }
  // v6：方案 B 三功 + 方案 C 技法经验契约。旧档从零开始，不追溯补发。
  if (!state.abilityState || typeof state.abilityState !== 'object') {
    state.abilityState = {
      version: 2, insight: 0,
      familiarity: { shi: 0, ci: 0, lian: 0 },
      study: { focus: ['shi'], nextFocus: ['shi'], progress: {} },
      strategy: { charges: 0, chargeRemainder: 0, refillPhase: '', plan: 'guard', nextPlan: 'guard', freeUsed: false },
      manuscript: { pages: 0, fragments: 0, volumes: 0, polish: 0, bonusPagePhases: {}, schoolPagePhases: {}, firstPolishPhases: {} },
      lastStyle: null, phaseStyles: {},
      technique: { version: 1, xp: { shi: 0, ci: 0, lian: 0 }, level: { shi: 0, ci: 0, lian: 0 },
        unlocked: { shi: [], ci: [], lian: [] }, equipped: { shi: [], ci: [], lian: [] } }
    };
  }
  // v7：反应式构思迁移为阶段章法。旧剩余点数作为当前阶段充能保留，旧章法标记废弃。
  state.albumState = normalizeAlbumState(state.albumState);
  // v8：首局新手引导状态。旧档默认未完成，避免把未看过的教学误判为已读。
  state.tutorialState = normalizeTutorialState(state.tutorialState);
  // v9 附加：入门卷状态（旧档无此字段 → 默认新玩家结构，由读档路径按完成局数决定是否开启）。
  state.onboarding = normalizeOnboardingState(state.onboarding);
  const ab = state.abilityState;
  ab.version = Math.max(2, Number(ab.version) || 1);
  ab.study = (ab.study && typeof ab.study === 'object') ? ab.study : { focus: ['shi'], progress: {} };
  ab.study.nextFocus = Array.isArray(ab.study.nextFocus)
    ? ab.study.nextFocus : (Array.isArray(ab.study.focus) ? ab.study.focus.slice() : ['shi']);
  const oldStrategy = (ab.strategy && typeof ab.strategy === 'object') ? ab.strategy : {};
  ab.strategy = {
    charges: Math.max(0, Number(oldStrategy.charges ?? oldStrategy.points) || 0),
    chargeRemainder: Math.max(0, Math.min(0.999, Number(oldStrategy.chargeRemainder) || 0)),
    refillPhase: String(oldStrategy.refillPhase || ''),
    plan: ['steady','guard','switch'].includes(oldStrategy.plan) ? oldStrategy.plan : 'guard',
    nextPlan: ['steady','guard','switch'].includes(oldStrategy.nextPlan) ? oldStrategy.nextPlan : 'guard',
    freeUsed: !!oldStrategy.freeUsed
  };
  // v10：旧档只在此处放大一次；次数、稿页、熟练度、骰点和回合仍为计数。
  for (const key of ['shi', 'ci', 'lian', 'bi', 'xue', 'si']) if (state.attrs && key in state.attrs) state.attrs[key] = legacyTenthsToV2(state.attrs[key]);
  state.inspiration = legacyTenthsToV2(state.inspiration);
  state.inspirationMax = legacyTenthsToV2(state.inspirationMax);
  state.schoolState.inspirationAccumulator = clampInt((Number(state.schoolState.inspirationAccumulator) || 0) * SCALE.bp, 0, SCALE.bp - 1);
  ab.version = Math.max(3, Number(ab.version) || 1);
  ab.insight = legacyTenthsToV2(ab.insight);
  ab.study.progress = ab.study.progress && typeof ab.study.progress === 'object' ? ab.study.progress : {};
  for (const key of ['shi', 'ci', 'lian', 'bi', 'xue', 'si']) ab.study.progress[key] = legacyProgressToV2(ab.study.progress[key]);
  ab.strategy.chargeRemainder = legacyProgressToV2(ab.strategy.chargeRemainder);
  ab.manuscript = ab.manuscript && typeof ab.manuscript === 'object' ? ab.manuscript : {};
  ab.manuscript.fragments = legacyProgressToV2(ab.manuscript.fragments);
  return { v: RUN_SAVE_VERSION, savedAt: Number(obj.savedAt) || Date.now(), state };
}

/** 结构化校验：返回 { ok, error } */
export function validateRun(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: '存档不是有效对象' };
  if (obj.v !== RUN_SAVE_VERSION) return { ok: false, error: `存档版本不受支持（v${obj.v}）` };
  const st = obj.state;
  if (!st || typeof st !== 'object') return { ok: false, error: '存档缺少 state' };
  if (!st.school || typeof st.school.id !== 'string') return { ok: false, error: '存档缺少流派信息' };
  if (typeof st.turn !== 'number' || st.turn < 0) return { ok: false, error: '存档回合数异常' };
  if (!Array.isArray(st.passive) || !Array.isArray(st.active)) return { ok: false, error: '文心数据异常' };
  if (!st.attrs || typeof st.attrs !== 'object') return { ok: false, error: '属性数据异常' };
  if (st.randomState != null && !validRunRandom(st.randomState)) return { ok:false, error:'存档中的随机序列进度无效' };
  if (obj.kind != null && obj.kind !== (st.tutorial ? 'tutorial' : 'formal')) return { ok:false, error:'对局类型不一致' };
  if (obj.checkpoint && (obj.checkpoint.turn !== st.turn ||
    obj.checkpoint.battles !== (Number(st.schoolState?.battleSeq) || 0))) return { ok:false, error:'回合结算记录不一致' };
  return { ok: true };
}

/* ------------------------------------------------ 反序列化 */

/**
 * 从存储对象还原出可赋值给 game.s 的状态。
 * 返回 { ok, state, warnings:[], error } —— 引用失效的字段会被过滤并记入 warnings。
 */
export function deserializeRun(rawObj, cfg) {
  if (rawObj && Number(rawObj.v) <= 10) return { ok: false, legacy: true, state: null, warnings: [], error: '旧局请使用旧版续玩入口，原始存档保持不变' };
  const obj = rawObj;
  const chk = validateRun(obj);
  if (!chk.ok) return { ok: false, state: null, warnings: [], error: chk.error };

  const warnings = [];
  const st = obj.state;
  const version = Number(cfg.numericVersion || cfg.attrs?.numericVersion);
  if (version && [obj.rulesVersion, st.numericVersion].some(v => v != null && Number(v) !== version)) {
    return {ok:false, state:null, warnings, error:'存档与当前数值规则不同，原始存档保持不变'};
  }
  if (obj.contentVersion && cfg.contentRevision && obj.contentVersion !== cfg.contentRevision) {
    warnings.push('内容版本有变，本局将按当前内容续玩');
  }
  // 三圈路线与旧单环坐标不是同一空间；旧档缺少 routeIndex 时必须阻断，
  // 不能把旧 pos 静默当作新路线位置，否则玩家会被传送到错误阶段/格子。
  if (cfg && cfg.board && cfg.board.layout === 'concentric_spiral' && st.routeIndex == null) {
    return { ok: false, state: null, warnings: [], error: '这是旧单环存档，无法直接续玩三圈地图；请开始新局。' };
  }
  const out = {};
  for (const k of STATE_KEYS) {
    if (k in st) out[k] = decodeValue(st[k]);
  }

  if (typeof out.runId !== 'string' || !out.runId || out.runId.length > 96) {
    out.runId = ['legacy', Number(obj.savedAt) || 0, st.school.id, st.turn].join('-').slice(0,96);
  }

  // school：重新关联当前配置；找不到则回退第一个流派并告警
  const sch = (cfg.schools || []).find(x => x.id === (st.school && st.school.id));
  if (sch) out.school = sch;
  else {
    out.school = (cfg.schools || [])[0] || null;
    warnings.push(`存档流派「${st.school && st.school.id}」已失效，回退为「${out.school ? out.school.name : '无'}」`);
  }

  // 天赋：按 ID 重新关联，并以存档中的等级重建「生效副本」（effect 取自升级表对应等级）。
  // 旧档 talentLevels 缺失 → 全部按 Lv1；等级越界（>maxLevel 或 <1）钳制，保证读档不崩。
  const lostTalents = [];
  const rawLevels = (st.talentLevels && typeof st.talentLevels === 'object') ? { ...st.talentLevels } : {};
  const levels = {};
  const ownedIds = [...(st.passive || []), ...(st.active || [])];
  const upById = cfg.talentUpgradeById || new Map();
  for (const id of ownedIds) {
    const maxL = Math.max(1, Number((upById.get(id) || {}).maxLevel) || 1);
    const raw = Number(rawLevels[id]);
    const lvl = Math.max(1, Math.min(Number.isFinite(raw) ? Math.floor(raw) : 1, maxL));
    levels[id] = lvl;
    if (rawLevels[id] != null && raw !== lvl) warnings.push(`文心「${id}」等级 ${rawLevels[id]} 已按当前配置归一为 Lv${lvl}`);
  }
  const relink = ids => (Array.isArray(ids) ? ids : []).map(id => {
    const t = cfg.talentById && cfg.talentById.get(id);
    if (!t) { lostTalents.push(id); delete levels[id]; return null; }
    return leveledClone(cfg, id, levels[id] || 1);
  }).filter(Boolean);
  out.passive = relink(st.passive);
  out.active = relink(st.active);
  out.talentLevels = levels;
  if (lostTalents.length) warnings.push(`有 ${lostTalents.length} 枚文心在当前配置中已失效，已移除（${lostTalents.join('、')}）`);

  // 天象：按 ID 重新关联 cfg.sky；应势字段缺省回退（v9 前旧档视为「顺其自然」）。
  // choiceId 必须能在当前配置卡里找到，配置变更后失效的选择回退为未选择。
  const skyPool = new Map((cfg.sky || []).map(c => [c.id, c]));
  out.sky = (Array.isArray(st.sky) ? st.sky : [])
    .map(sk => {
      const card = skyPool.get(sk.id);
      if (!card) return null;
      const cfgChoices = Array.isArray(card.choices) ? card.choices : [];
      const choiceId = cfgChoices.some(c => c && c.id === sk.choiceId) ? sk.choiceId : null;
      return {
        card,
        left: Math.max(1, Number(sk.left) || 1),
        choiceId,
        choiceUsed: choiceId ? !!sk.choiceUsed : false,
        choiceTriggeredAt: choiceId ? (Number(sk.choiceTriggeredAt) || null) : null
      };
    })
    .filter(Boolean);

  // 图鉴装配：按 ID 校验当前图鉴
  const albumIds = new Set((cfg.album || []).map(c => c.id));
  const keptLoadout = (Array.isArray(st.loadout) ? st.loadout : []).filter(id => albumIds.has(id));
  if (keptLoadout.length !== (st.loadout || []).length)
    warnings.push('部分图鉴装配卡在当前配置中已失效，已移除');
  out.loadout = keptLoadout;

  // 兜底默认值：防止缺字段导致后续回合崩溃
  out.attrs = (out.attrs && typeof out.attrs === 'object') ? out.attrs : { ...(cfg.attrs && cfg.attrs.initial) };
  const baseInsp = Math.max(0, Number(cfg.inspiration && cfg.inspiration.initial) || 20);
  const baseMax = Math.max(baseInsp, Number(cfg.inspiration && cfg.inspiration.max) || 40);
  // 配置提高基础上限时，旧档至少升级到新基线；已有更高的文心扩容上限则保留。
  out.inspirationMax = Math.max(baseMax, Number.isFinite(Number(out.inspirationMax)) ? Number(out.inspirationMax) : baseMax);
  out.inspiration = Math.max(0, Math.min(out.inspirationMax,
    Number.isFinite(Number(out.inspiration)) ? Number(out.inspiration) : baseInsp));
  out.track = out.track === 'branch' ? 'branch' : 'main';
  out.pos = Math.max(0, Number(out.pos) || 0);
  const routeMax = Math.max(0, Number(cfg.board && cfg.board.routeSize) - 1);
  out.routeIndex = Math.max(0, Math.min(routeMax || Number.MAX_SAFE_INTEGER, Number(out.routeIndex ?? out.pos) || 0));
  // 三圈模式中 routeIndex 是唯一位置真源。旧版可能把 ringId 保存为 outer，导致读档后外圈常驻、棋子落在中圈却被隐藏。
  const routeRing = cfg.board && cfg.board.ringOfRouteIndex && cfg.board.ringOfRouteIndex.get(out.routeIndex);
  const secretActive = !!(out.secretFinal && out.secretFinal.entered && out.ringId === 'secret');
  if (secretActive) {
    out.ringId = 'secret';
  } else if (cfg.board && cfg.board.layout === 'concentric_spiral' && routeRing) {
    if (out.ringId && String(out.ringId) !== String(routeRing)) {
      warnings.push(`存档圈层「${out.ringId}」与路线位置不一致，已按第 ${out.routeIndex} 格归一为「${routeRing}」`);
    }
    out.ringId = String(routeRing);
  } else {
    out.ringId = String(out.ringId || routeRing || 'outer');
  }
  out.phaseGateSeen = (out.phaseGateSeen && typeof out.phaseGateSeen === 'object') ? out.phaseGateSeen : {};
  out.branchIndex = Number.isFinite(Number(out.branchIndex)) ? Number(out.branchIndex) : -1;
  out.lap = Math.max(1, Number(out.lap) || 1);
  out.turn = Math.max(0, Number(out.turn) || 0);
  out.seenEvents = out.seenEvents instanceof Set ? out.seenEvents : new Set();
  out.usedQuestions = out.usedQuestions instanceof Set ? out.usedQuestions : new Set();
  out.choiceHistory = (Array.isArray(out.choiceHistory) ? out.choiceHistory : []).map(item => {
    const src = item && typeof item === 'object' ? item : {};
    return {
      questionId: typeof src.questionId === 'string' ? src.questionId.slice(0, 40) : '',
      optionIndex: Math.max(0, Number(src.optionIndex) || 0),
      target: ['shi','ci','lian','bi','xue','si'].includes(src.target) ? src.target : 'bi',
      inkTags: Array.isArray(src.inkTags) ? src.inkTags.map(x => String(x || '').slice(0, 12)).filter(Boolean).slice(0, 2) : [],
      resultText: typeof src.resultText === 'string' ? src.resultText.slice(0, 180) : '',
      optionText: typeof src.optionText === 'string' ? src.optionText.slice(0, 120) : '',
      phase: typeof src.phase === 'string' ? src.phase.slice(0, 24) : '',
      chapter: ['outer', 'middle', 'inner'].includes(src.chapter) ? src.chapter : '',
      turn: Math.max(0, Number(src.turn) || 0)
    };
  }).slice(-24);
  out.narrativeState = (out.narrativeState && typeof out.narrativeState === 'object') ? out.narrativeState : {};
  out.narrativeState.eventChoices = (Array.isArray(out.narrativeState.eventChoices) ? out.narrativeState.eventChoices : []).map(item => {
    const src = item && typeof item === 'object' ? item : {};
    return {
      eventId: typeof src.eventId === 'string' ? src.eventId.slice(0, 40) : '',
      choiceId: typeof src.choiceId === 'string' ? src.choiceId.slice(0,48) : '',
      eventName: typeof src.eventName === 'string' ? src.eventName.slice(0, 40) : '',
      choiceText: typeof src.choiceText === 'string' ? src.choiceText.slice(0, 120) : '',
      resultText: typeof src.resultText === 'string' ? src.resultText.slice(0, 180) : '',
      chapter: ['outer', 'middle', 'inner'].includes(src.chapter) ? src.chapter : '',
      turn: Math.max(0, Number(src.turn) || 0)
    };
  }).filter(item => item.eventId).slice(-24);
  out.narrativeState.echoesShown = (out.narrativeState.echoesShown && typeof out.narrativeState.echoesShown === 'object') ? out.narrativeState.echoesShown : {};
  out.narrativeState.relationEncounters = (out.narrativeState.relationEncounters && typeof out.narrativeState.relationEncounters === 'object') ? out.narrativeState.relationEncounters : {};
  out.narrativeState.relationIntroduced = (out.narrativeState.relationIntroduced && typeof out.narrativeState.relationIntroduced === 'object') ? out.narrativeState.relationIntroduced : {};
  out.recap = normalizeRecap(out.recap);
  out.poetryState = normalizePoetryState(out.poetryState);
  // 名胜支线为纯局内状态；旧档只补空行卷，不追溯奖励或终局加成。
  out.sideQuest = normalizeSideQuestState(out.sideQuest, cfg);
  out.log = Array.isArray(out.log) ? out.log.slice(-LOG_KEEP) : [];
  out.titles = Array.isArray(out.titles) ? out.titles : [];
  out.synergies = Array.isArray(out.synergies) ? out.synergies : [];
  out.talentState = (out.talentState && typeof out.talentState === 'object') ? out.talentState : { triggers: {}, flags: {}, activeUses: {} };
  out.talentState.triggers = (out.talentState.triggers && typeof out.talentState.triggers === 'object') ? out.talentState.triggers : {};
  out.talentState.flags = (out.talentState.flags && typeof out.talentState.flags === 'object') ? out.talentState.flags : {};
  out.talentState.activeUses = (out.talentState.activeUses && typeof out.talentState.activeUses === 'object') ? out.talentState.activeUses : {};
  out.tutorialState = normalizeTutorialState(out.tutorialState);
  out.onboarding = normalizeOnboardingState(out.onboarding);
  out.schoolState = (out.schoolState && typeof out.schoolState === 'object') ? out.schoolState : {};
  out.albumState = normalizeAlbumState(out.albumState);
  out.secretFinal = Object.assign({ eligible: false, invited: false, entered: false, completed: false, result: '' },
    (out.secretFinal && typeof out.secretFinal === 'object') ? out.secretFinal : {});
  for (const k of ['eligible', 'invited', 'entered', 'completed']) out.secretFinal[k] = !!out.secretFinal[k];
  out.secretFinal.result = typeof out.secretFinal.result === 'string' ? out.secretFinal.result : '';
  const schoolAliases = { tongru: 'bowen', cizong: 'cizong_bi', shixian: 'bowen', liansheng: 'bowen' };
  if (schoolAliases[out.school && out.school.id]) {
    const target = (cfg.schools || []).find(x => x.id === schoolAliases[out.school.id]);
    if (target) out.school = target;
  }
  out.schoolState.type = out.schoolState.type || (out.school && out.school.id) || '';
  out.schoolState.knowledge = Math.max(0, Number(out.schoolState.knowledge) || 0);
  out.schoolState.inspirationAccumulator = clampInt(out.schoolState.inspirationAccumulator, 0, SCALE.bp - 1);
  out.schoolState.settledBattleIds = Array.isArray(out.schoolState.settledBattleIds) ? out.schoolState.settledBattleIds.slice(-40) : [];
  out.abilityState = (out.abilityState && typeof out.abilityState === 'object') ? out.abilityState : {};
  const ab = out.abilityState;
  ab.version = Math.max(3, Number(ab.version) || 1);
  ab.insight = clampInt(ab.insight, 0);
  ab.familiarity = Object.assign({ shi: 0, ci: 0, lian: 0 }, ab.familiarity || {});
  ab.study = Object.assign({ focus: ['shi'], nextFocus: ['shi'], progress: {} }, ab.study || {});
  ab.study.focus = Array.isArray(ab.study.focus) ? ab.study.focus.filter(k => ['shi','ci','lian','bi','xue','si'].includes(k)) : ['shi'];
  if (!ab.study.focus.length) ab.study.focus = ['shi'];
  ab.study.nextFocus = Array.isArray(ab.study.nextFocus) ? ab.study.nextFocus.filter(k => ['shi','ci','lian','bi','xue','si'].includes(k)) : ab.study.focus.slice();
  if (!ab.study.nextFocus.length) ab.study.nextFocus = ab.study.focus.slice();
  ab.study.progress = (ab.study.progress && typeof ab.study.progress === 'object') ? ab.study.progress : {};
  for (const key of ['shi','ci','lian','bi','xue','si']) ab.study.progress[key] = clampInt(ab.study.progress[key], 0);
  const strategyCfg = (((cfg || {}).attrs || {}).abilitySystem || {}).strategy || {};
  const planIds = Object.keys(strategyCfg.plans || {});
  const defaultPlan = planIds.includes(strategyCfg.defaultPlan) ? strategyCfg.defaultPlan : (planIds[0] || 'guard');
  ab.strategy = Object.assign({ charges: 0, chargeRemainder: 0, refillPhase: '', plan: defaultPlan, nextPlan: defaultPlan, freeUsed: false }, ab.strategy || {});
  ab.strategy.charges = clampInt(ab.strategy.charges, 0);
  ab.strategy.chargeRemainder = clampInt(ab.strategy.chargeRemainder, 0, SCALE.strategy - 1);
  ab.strategy.plan = planIds.includes(ab.strategy.plan) ? ab.strategy.plan : defaultPlan;
  ab.strategy.nextPlan = planIds.includes(ab.strategy.nextPlan) ? ab.strategy.nextPlan : ab.strategy.plan;
  ab.strategy.freeUsed = !!ab.strategy.freeUsed;
  ab.manuscript = Object.assign({ pages: 0, fragments: 0, volumes: 0, polish: 0, bonusPagePhases: {}, schoolPagePhases: {}, firstPolishPhases: {} }, ab.manuscript || {});
  for (const k of ['pages','volumes','polish']) ab.manuscript[k] = clampInt(ab.manuscript[k], 0);
  ab.manuscript.fragments = clampInt(ab.manuscript.fragments, 0);
  ab.manuscript.bonusPagePhases = (ab.manuscript.bonusPagePhases && typeof ab.manuscript.bonusPagePhases === 'object') ? ab.manuscript.bonusPagePhases : {};
  ab.manuscript.schoolPagePhases = (ab.manuscript.schoolPagePhases && typeof ab.manuscript.schoolPagePhases === 'object') ? ab.manuscript.schoolPagePhases : {};
  ab.manuscript.firstPolishPhases = (ab.manuscript.firstPolishPhases && typeof ab.manuscript.firstPolishPhases === 'object') ? ab.manuscript.firstPolishPhases : {};
  ab.phaseStyles = (ab.phaseStyles && typeof ab.phaseStyles === 'object') ? ab.phaseStyles : {};
  ab.technique = Object.assign({ version: 1, xp: {}, level: {}, unlocked: {}, equipped: {} }, ab.technique || {});
  ab.technique.xp = Object.assign({ shi: 0, ci: 0, lian: 0 }, ab.technique.xp || {});
  ab.technique.level = Object.assign({ shi: 0, ci: 0, lian: 0 }, ab.technique.level || {});
  ab.technique.unlocked = Object.assign({ shi: [], ci: [], lian: [] }, ab.technique.unlocked || {});
  ab.technique.equipped = Object.assign({ shi: [], ci: [], lian: [] }, ab.technique.equipped || {});
  out.npcMech = (out.npcMech && typeof out.npcMech === 'object') ? out.npcMech : { history: {}, palace: {} };
  out.battle = (out.battle && typeof out.battle === 'object') ? out.battle : { win: 0, draw: 0, loss: 0, streak: 0, maxStreak: 0, upsets: 0, winsByStyle: { shi: 0, ci: 0, lian: 0 } };
  out.events = (out.events && typeof out.events === 'object') ? out.events : { total: 0, rare: 0, legend: 0, talents: 0, items: 0 };
  out.quiz = (out.quiz && typeof out.quiz === 'object') ? out.quiz : { asked: 0, right: 0 };
  out.over = !!out.over;
  out.reachedEnd = !!out.reachedEnd;

  // 若存档停在阶段门之后却没有门已见标记（旧实现/异常中断的半状态），按路线位置补齐。
  // 这样继续游戏不会再次把“已在中圈”的玩家当作尚未进入中圈处理。
  if (cfg.board && cfg.board.layout === 'concentric_spiral') {
    for (const gate of (cfg.board.phaseGates || [])) {
      if (out.routeIndex >= Number(gate.at) && gate.phase) out.phaseGateSeen[gate.phase] = true;
    }
  }

  return { ok: true, state: out, warnings, error: null };
}

/* ------------------------------------------------ 读写与降级 */

/**
 * 写存档。tutorial=true 时写入教学局独立槽（入门卷教学局与正式对局存档互相隔离）。
 * 返回 { ok, where, bytes, tooBig }
 *   where: 'local' | 'session' | 'memory' | null
 *   tooBig: 体积超过 SAVE_WARN_BYTES 时 true（仍尝试写入）
 */
export function saveRun(game, slot = RUN_SAVE_KEY, { tutorial = false } = {}) {
  if (tutorial || game?.s?.tutorial) slot = RUN_SAVE_TUTORIAL_KEY;
  if (game?.turnInProgress || game?.turnInterrupted) {
    return { ok:false, where:null, reason:'pending-turn', bytes:0, tooBig:false };
  }
  const obj = serializeRun(game);
  if (!obj) return { ok:false, where:null, bytes:0, tooBig:false };
  const result = writeSlot(slot, obj);
  if (result.where === 'local' && (slot === RUN_SAVE_KEY || slot === RUN_SAVE_MANUAL_KEY)) {
    game.confirmOpeningSave?.();
  }
  return result;
}

// 导入旧进度时保留原 savedAt。writtenAt 只用于区分同一槽位不同介质的写入顺序。
let lastWrite = 0;
function writeSlot(slot, obj) {
  let text;
  try {
    lastWrite = Math.max(Date.now(), lastWrite + 1);
    text = JSON.stringify({...obj, writtenAt:lastWrite});
  } catch (_) {
    return { ok:false, error:'存档序列化失败', where:null, bytes:0, tooBig:false };
  }
  const bytes = text.length;
  const result = {ok:true, bytes, tooBig:bytes > SAVE_WARN_BYTES};
  for (const where of ['local','session']) {
    try {
      const storage = where === 'local' ? localStorage : sessionStorage;
      storage.setItem(slot, text);
      if (storage.getItem(slot) !== text) continue;
      memorySlots.delete(slot);
      if (where === 'local' && hasSS() && sessionStorage !== storage) {
        try { sessionStorage.removeItem(slot); } catch (_) {}
      }
      return {...result, where};
    } catch (_) { /* 配额、隐私模式或宿主吞写入异常，逐层降级 */ }
  }
  memorySlots.set(slot, text);
  return {...result, where:'memory'};
}

/** 不让旧的持久档遮住刚刚成功写入的会话档。损坏的原始数据留给玩家决定。 */
export function loadRun(slot = RUN_SAVE_KEY) {
  let best = null, stamp = -Infinity, corrupt = false;
  for (const read of [() => localStorage.getItem(slot), () => sessionStorage.getItem(slot), () => memorySlots.get(slot)]) {
    let raw;
    try { raw = read(); } catch (_) { continue; }
    if (raw == null) continue;
    try {
      const obj = JSON.parse(raw);
      if (!obj?.state) { corrupt = true; continue; }
      const time = Number(obj.writtenAt || obj.savedAt) || 0;
      if (time >= stamp) { best = obj; stamp = time; }
    } catch (_) { corrupt = true; }
  }
  return best || (corrupt ? { __corrupt:true, slot } : null);
}

export function replaceRun(rawObj, slot = RUN_SAVE_KEY) {
  const chk = validateRun(rawObj);
  if (!chk.ok || isTutorialSave(rawObj) !== (slot === RUN_SAVE_TUTORIAL_KEY)) {
    return { ok:false, error:chk.error || '对局类型与存档槽不符', where:null, bytes:0, tooBig:false };
  }
  return writeSlot(slot, rawObj);
}

/** 该存档对象是否为教学局（入门卷）存档 */
export function isTutorialSave(r) {
  return !!(r && r.state && r.state.tutorial);
}

/**
 * 读取指定槽或可用存档。latest 模式比较最近保存的进度。返回 { obj, slot } 或 null
 * tutorial=true 时只读教学局独立槽（入门卷「继续教学」专用）；缺省只读正式局双槽。
 */
export function loadBestRun({ tutorial = false, latest = false, slot: requested } = {}) {
  const slots = tutorial ? [RUN_SAVE_TUTORIAL_KEY] : [RUN_SAVE_MANUAL_KEY, RUN_SAVE_KEY];
  let best = null, corrupt = null;
  for (const slot of slots) {
    if (requested && requested !== slot) continue;
    const obj = loadRun(slot);
    if (!obj) continue;
    if (obj.__corrupt) { corrupt = corrupt || {obj,slot}; continue; }
    if (!obj.state || obj.state.over || (isTutorialSave(obj) !== tutorial && Number(obj.v) > 10)) continue;
    if (!latest) return {obj,slot};
    if (!best || (Number(obj.savedAt) || 0) >= (Number(best.obj.savedAt) || 0)) best = {obj,slot};
  }
  return best || corrupt;
}

/** 是否有可继续的存档（tutorial=true 只看教学局槽；缺省只看正式局双槽） */
export function hasRun({ tutorial = false } = {}) {
  const best = loadBestRun({ tutorial });
  return !!(best && best.obj && !best.obj.__corrupt);
}

/** 列出各槽位摘要，供菜单/主菜单展示（tutorial=true 只列教学局槽） */
export function listRuns({ tutorial = false } = {}) {
  const slots = tutorial ? [RUN_SAVE_TUTORIAL_KEY] : [RUN_SAVE_MANUAL_KEY, RUN_SAVE_KEY];
  const out = [];
  for (const slot of slots) {
    const r = loadRun(slot);
    if (!r || r.__corrupt || !r.state) continue;
    out.push({
      slot,
      manual: slot === RUN_SAVE_MANUAL_KEY || slot === RUN_SAVE_TUTORIAL_KEY,
      tutorial: isTutorialSave(r) || tutorial,
      savedAt: Number(r.savedAt) || 0,
      turn: Number(r.state.turn) || 0,
      lap: Number(r.state.lap) || 1,
      schoolId: r.state.school && r.state.school.id || '',
      over: !!r.state.over
    });
  }
  return out;
}

export function discardRunFallback(slot) {
  try { if (hasSS() && (!hasLS() || sessionStorage !== localStorage)) sessionStorage.removeItem(slot); } catch (_) {}
  memorySlots.delete(slot);
}

/** 清除存档；不传 slot 则两槽都清 */
export function clearRun(slot) {
  const slots = slot ? [slot] : [RUN_SAVE_KEY, RUN_SAVE_MANUAL_KEY];
  for (const s of slots) {
    if (hasLS()) { try { localStorage.removeItem(s); } catch (e) { /* ignore */ } }
    discardRunFallback(s);
  }
}
