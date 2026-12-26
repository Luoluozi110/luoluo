/**
 * config.js —— 配置加载：优先 config/，缺文件或解析失败时回退 config-dev/
 * 契约见 SCHEMA.md。所有内容均来自配置，代码不硬编码题目/事件/棋盘。
 */

import './config-contract.js';
import { normalizeNumericRates } from './numeric.js';

const CONTRACT = globalThis.FeihuaConfigContract;

const FILES = [
  'attrs', 'inspiration', 'board', 'questions', 'events',
  'talents', 'schools', 'affinity', 'npcs', 'sky', 'grades'
];
/** 可选配置：缺失时降级为空数组/空对象，不阻断启动 */
const OPTIONAL_FILES = ['album', 'synergies', 'npc-mechanics', 'talent-upgrade', 'narrative', 'sidequests', 'sidequest-talents', 'sidequest-npcs'];
const OPTIONAL_DEFAULTS = {
  album: [], synergies: [], 'npc-mechanics': {}, 'talent-upgrade': {}, narrative: {}, sidequests: { version: 1, routes: [], final: {} }, 'sidequest-talents': { talents: [], upgrades: {}, offers: {} }, 'sidequest-npcs': { version: 1, routes: {} }
};
const NPC_ID_RE = /^[a-z][a-z0-9_-]*$/;

/**
 * 为历史工程补齐每位具名 NPC 的稳定 ID。编辑器现在会在创建时生成 ID，
 * 但游戏端仍需容纳旧导出文件，避免其因为空 ID 而无法正常遭遇或丢失机制历史。
 */
export function normalizeNpcIds(cfg) {
  if (!cfg || !Array.isArray(cfg.npcs)) return cfg;
  const used = new Set();
  const nextId = tierId => {
    const safeTier = String(tierId || 'tier').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '') || 'tier';
    const base = `npc_${safeTier}`;
    let n = 1, id = `${base}_${n}`;
    while (used.has(id)) id = `${base}_${++n}`;
    return id;
  };
  for (const tier of cfg.npcs) {
    if (!tier || !Array.isArray(tier.npcs)) continue;
    for (const npc of tier.npcs) {
      if (!npc || typeof npc !== 'object') continue;
      const id = String(npc.id || '').trim().toLowerCase();
      if (NPC_ID_RE.test(id) && !used.has(id)) {
        npc.id = id;
      } else if (!id && tier.id === 'zhukaoguan' && npc.name === '康尔玉' && !used.has('kang_er_yu')) {
        // 旧编辑器曾丢失康尔玉 ID；恢复官方 ID，才能继续命中其殿试必遇规则。
        npc.id = 'kang_er_yu';
      } else {
        npc.id = nextId(tier.id);
      }
      used.add(npc.id);
    }
  }
  return cfg;
}

// 运行时会生成 Map、合入限定文心并将 bp 转成比率。为每个活跃版本保留独立的
// 原始 JSON 快照，后续补丁只在存储单位上校验、合并，旧对局释放后快照可一同回收。
const storedConfigs = new WeakMap();
const copyJson = value => JSON.parse(JSON.stringify(value));
export const CONTENT_KEYS = Object.freeze([
  'questions', 'events', 'talents', 'talent-upgrade', 'npcs', 'affinity', 'synergies',
  'board', 'npc-mechanics', 'sky', 'album', 'schools', 'grades', 'narrative',
  'sidequests', 'sidequest-npcs', 'sidequest-talents'
]);

export const configSource = {};   // { attrs: 'config' | 'config-dev' }

async function loadOne(name) {
  for (const dir of ['config', 'config-dev']) {
    try {
      // no-cache：浏览器仍发条件请求复用（304 不重下），兼顾「部署即更新」与「重复访问不重传」。
      const res = await fetch(`${dir}/${name}.json`, { cache: 'no-cache' });
      if (!res.ok) continue;
      const text = await res.text();
      const data = JSON.parse(text.replace(/^\uFEFF/, ''));
      configSource[name] = dir;
      return data;
    } catch (err) {
      /* 继续尝试下一个目录 */
    }
  }
  throw new Error(`配置缺失：config/${name}.json 与 config-dev/${name}.json 均不可用`);
}

export async function loadConfig() {
  // 必需与可选配置同批发起，避免先等 11 个必需文件、再多等一轮可选文件的网络往返。
  // HTTP/2 下这些小型 JSON 可复用同一连接；任一可选文件缺失仍只按原约定降级，不阻断启动。
  const required = FILES.map(async n => [n, await loadOne(n)]);
  const unavailable = new Set();
  const optional = OPTIONAL_FILES.map(async n => {
    try { return [n, await loadOne(n)]; }
    catch (_) {
      configSource[n] = '缺失';
      unavailable.add(n);
      return [n, copyJson(OPTIONAL_DEFAULTS[n])];
    }
  });
  const cfg = Object.fromEntries(await Promise.all([...required, ...optional]));
  // 缺失与显式传来空对象的含义不同。故事使用界面的内置文本，支线缺失时沿用引擎的空路线。
  // 对实际读到的配置仍执行完整契约校验。单局的降级不能改写共享的默认值。
  if (unavailable.has('narrative')) delete cfg.narrative;
  if (unavailable.has('sidequests')) delete cfg.sidequests;
  if (unavailable.has('sidequest-talents') && Array.isArray(cfg.talents) && Array.isArray(cfg.synergies)) {
    const available = new Set(cfg.talents.map(t => t?.id));
    cfg.synergies = cfg.synergies.filter(s => !Array.isArray(s?.members)
      || s.members.every(id => available.has(id)));
  }
  normalizeNpcIds(cfg);
  CONTRACT.assertConfig(cfg);
  return normalizeConfig(cfg);
}

/**
 * 读取「云端同步地址」：优先 config/cloud.json，其次 config-dev/cloud.json。
 * 形如 { "url": "https://raw.githubusercontent.com/.../feihua-content.json" }。
 * 游戏启动时会拉取该地址的内容并合并进 cfg，使所有玩家自动同步编辑器的改动。
 * 返回字符串 url；缺失或为空则返回 ''。
 */
export async function loadCloudUrl() {
  for (const dir of ['config', 'config-dev']) {
    try {
      const res = await fetch(`${dir}/cloud.json`, { cache: 'no-cache' });
      if (!res.ok) continue;
      const o = JSON.parse(await res.text());
      if (o && typeof o.url === 'string' && o.url.trim()) return o.url.trim();
    } catch (_) { /* 文件不存在或解析失败则忽略 */ }
  }
  return '';
}

/**
 * 运行时配置覆盖：把「内容编辑器」导出的工程文件（feihua-content.json）合并进已加载的 cfg。
 * project 形如 { _type:'feihua-content', questions, events, talents, 'talent-upgrade', npcs, affinity,
 *   synergies, board, sky, album, schools, grades, narrative }（部分键可缺省）。
 * 只覆盖存在的键；文心与升级表作为同一内容契约同步，其他未提供配置保持原值。返回合并并重新归一化后的新对象。
 * 注：schools / grades / narrative 为「叙事文案编辑器」产出的纯文案覆盖（流派口号/沉浸叙事、段位评语/奖励、
 * 评分文案、开局与阶段切换弹窗文案），直接整体替换对应配置；normalize() 不触碰这几份配置的结构，故覆盖安全。
 */
export function applyProjectOverride(baseCfg, project, options = {}) {
  if (!project || typeof project !== 'object') return baseCfg;
  project = normalizeNpcIds(copyJson(project));
  const next = copyJson(storedConfigs.get(baseCfg) || baseCfg);
  const source = { ...next };
  // 引擎内部与测试可直接传配置补丁（无工程包装层）；外部编辑器发布仍由 assertProject 默认严格校验 _type。
  if (options.requireType && project._type !== 'feihua-content') {
    CONTRACT.assertProject(project, { requireComplete: false, requireType: true });
  }
  const baseNumericVersion = Number(baseCfg && baseCfg.numericVersion) || Number(baseCfg && baseCfg.attrs && baseCfg.attrs.numericVersion) || 1;
  const projectNumericVersion = project.numericVersion == null && !options.requireType && !project._type
    ? baseNumericVersion : Number(project.numericVersion) || 1;
  if (baseNumericVersion !== projectNumericVersion) {
    throw new Error(`数值版本不匹配（游戏 ${baseNumericVersion} / 工程 ${projectNumericVersion}），请使用同版本编辑器工程。`);
  }
  // 普通池与支线池共用文心编号。补丁只替换其中一池时，校验引用也要看到保留的那一池。
  // 使用本次合并前的原始配置，避免把已归一化的数值或镜像文心重新写入工程。
  const validation = { ...project, numericVersion: baseNumericVersion };
  if ('talents' in project || 'sidequest-talents' in project) {
    for (const key of ['talents', 'sidequest-talents']) {
      if (!(key in project) && source[key] != null) validation[key] = source[key];
    }
  }
  CONTRACT.assertProject(validation, { requireComplete: false, requireType: !!options.requireType });
  for (const key of CONTENT_KEYS) {
    if (project[key] != null) next[key] = project[key];
  }
  // 旧云端工程可能已有支线路线、却尚未携带 presentation。展示文案属于运行时玩法契约，
  // 按 routeId 从本地配置补回；云端已显式提供的新文案仍优先，且不同路线绝不互相借用。
  if (project.sidequests && Array.isArray(project.sidequests.routes) && source.sidequests && Array.isArray(source.sidequests.routes)) {
    const localRoutes = new Map(source.sidequests.routes.filter(route => route && route.id).map(route => [route.id, route]));
    next.sidequests = {
      ...project.sidequests,
      routes: project.sidequests.routes.map(route => {
        const local = route && localRoutes.get(route.id);
        return route && !route.presentation && local && local.presentation
          ? { ...route, presentation: local.presentation }
          : route;
      })
    };
  }
  // 内容编辑器的棋盘工程只描述主路线；隐藏终圈属于玩法契约，旧工程未携带时不得把本地配置抹掉。
  if (project.board && !project.board.hiddenFinalRing && source.board && source.board.hiddenFinalRing) {
    next.board = { ...next.board, hiddenFinalRing: source.board.hiddenFinalRing };
  }
  // 旧云端工程没有终局成卷模板时，保留随版本发布的本地模板；已有新模板则整体采用云端内容。
  if (project.narrative && !project.narrative.endScroll && source.narrative && source.narrative.endScroll) {
    next.narrative = { ...next.narrative, endScroll: source.narrative.endScroll };
  }
  // v26 官方工程的两条回声没有选项编号。仅在整组原始选项完全一致时沿用
  // 随版本发布的定义；自定义选项与旧存档一律不猜分支。
  if (project._version === 26 && Array.isArray(project.events)) {
    const restored = new Set();
    next.events = next.events.map(event => {
      const bundled = source.events?.find(e => e.id === event.id);
      if (!bundled?.choices?.some(c => c.choiceId) || event.choices?.some(c => c.choiceId)) return event;
      const previous = bundled.choices.map(({choiceId,...rest}) => rest);
      if (JSON.stringify(previous) !== JSON.stringify(event.choices)) return event;
      restored.add(event.id);
      return {...event,choices:bundled.choices};
    });
    if (Array.isArray(next.narrative?.echoChains)) {
      next.narrative = {...next.narrative, echoChains:next.narrative.echoChains.map(chain => {
        if (!chain || chain.branches || !restored.has(chain.eventId)) return chain;
        const bundled = source.narrative?.echoChains?.find(c => c.id === chain.id && c.eventId === chain.eventId);
        return bundled?.branches ? {...chain,text:bundled.text,branches:bundled.branches} : chain;
      })};
    }
  }
  CONTRACT.assertConfig(next);
  const revision = Number.isSafeInteger(project._version) ? 'v' + project._version : 'patch';
  next.contentRevision = (source.contentRevision || BUNDLED_REVISION) + '/' + revision;
  return normalizeConfig(next);
}

export const validateConfig = CONTRACT.validateConfig;
export const validateProject = CONTRACT.validateProject;

const BUNDLED_REVISION = 'wenxinqi-20261227';

/** 归一化：补齐派生结构，容忍内容方省略可选字段 */
export function normalizeConfig(cfg) {
  if (storedConfigs.has(cfg)) return cfg;
  normalizeNpcIds(cfg);
  cfg.contentRevision = cfg.contentRevision || BUNDLED_REVISION;
  const source = copyJson(cfg);
  cfg.numericVersion = Number(cfg.numericVersion) || Number(cfg.attrs && cfg.attrs.numericVersion) || 1;
  normalizeNumericRates(cfg);
  const board = cfg.board;
  board.layout = board.layout || 'single_ring';
  board.route = Array.isArray(board.route) && board.route.length
    ? board.route.map((x, i) => ({ ring: x.ring || 'outer', cellId: Number(x.cellId ?? x.id ?? i) }))
    : (board.mainRing || []).map((c, i) => ({ ring: c.ring || 'main', cellId: Number(c.id ?? i) }));
  board.phaseGates = Array.isArray(board.phaseGates) ? board.phaseGates : [];
  if (board.hiddenFinalRing && typeof board.hiddenFinalRing === 'object') {
    const hidden = board.hiddenFinalRing;
    hidden.id = String(hidden.id || 'secret');
    hidden.grid = Math.max(3, Number(hidden.grid) || 3);
    hidden.cells = Array.isArray(hidden.cells) ? hidden.cells.map((cell, i) => ({
      ...cell,
      id: Number(cell.id ?? (1000 + i)),
      ringIndex: Number(cell.ringIndex ?? i),
      type: cell.type || 'secret_path',
      name: cell.name || `桃径·${i + 1}`
    })) : [];
    hidden.startCellId = Number(hidden.startCellId ?? (hidden.cells[0] && hidden.cells[0].id));
    hidden.battleCellId = Number(hidden.battleCellId ?? (hidden.cells[hidden.cells.length - 1] && hidden.cells[hidden.cells.length - 1].id));
    hidden.requirements = Object.assign({ allAlbums: true, masteryLevel: 5, palaceScoreRatio: 2 }, hidden.requirements || {});
  }

  // 支线格类型：优先用 branchCells，否则按契约 "ping/quiz/event/battle/landmark" 顺序推导
  const BRANCH_TYPES = ['ping', 'quiz', 'event', 'battle', 'landmark'];
  const byId = new Map();
  for (const c of board.mainRing) byId.set(c.id, { ...c, ring: 'main' });

  const declared = new Map();
  for (const c of (board.branchCells || [])) declared.set(c.id, c);

  for (const [bid, br] of Object.entries(board.branches || {})) {
    br.id = bid;
    br.cells.forEach((cid, i) => {
      const d = declared.get(cid) || {};
      const base = { ...d };
      delete base.id; delete base.branch; delete base.branchIndex; delete base.ring;
      byId.set(cid, {
        ...base,
        id: cid,
        type: d.type || BRANCH_TYPES[i] || 'ping',
        name: d.name || `${br.landmark}·${i + 1}`,
        branch: bid, branchIndex: i, ring: 'branch'
      });
    });
  }
  board.cellById = byId;
  board.routeCells = board.route.map((step, i) => {
    const cell = byId.get(step.cellId) || board.mainRing[i];
    return cell ? { ...cell, id: i, routeIndex: i, ring: step.ring || cell.ring || 'main' } : null;
  }).filter(Boolean);
  board.routeSize = board.routeCells.length;
  board.ringOfRouteIndex = new Map(board.routeCells.map(c => [c.routeIndex, c.ring]));
  board.gateOf = {};
  for (const [gid, bid] of Object.entries(board.branchGates || {})) board.gateOf[bid] = Number(gid);
  board.laps = Number(board.laps) || 2;
  board.ringSize = board.mainRing.length;
  board.routeSize = board.routeSize || board.mainRing.length;

  // 题库：只保留 enabled !== false
  cfg.questions = (cfg.questions || []).filter(q => q.enabled !== false);
  cfg.events = (cfg.events || []).filter(e => e.enabled !== false);

  // 相性：补默认名称
  const af = cfg.affinity;
  af.themeNames = af.themeNames || { yongwu: '咏物', songbie: '送别', shanshui: '山水', biansai: '边塞', huaigu: '怀古', jieling: '节令' };
  af.mannerNames = af.mannerNames || { wanyue: '婉约', haofang: '豪放', zheli: '哲理' };
  af.matrix = af.matrix || {};
  // 「实验」是玩家可选的公开风险文风；旧云端工程缺字段时也保持可用。
  af.experimentalManner = Object.assign({ id: 'experimental', minPct: -0.12, maxPct: 0.20 }, af.experimentalManner || {});
  const experimentalId = String(af.experimentalManner.id || 'experimental');
  af.experimentalManner.id = experimentalId;
  af.manners = Array.isArray(af.manners) ? af.manners.slice() : ['wanyue', 'haofang', 'zheli'];
  if (!af.manners.includes(experimentalId)) af.manners.push(experimentalId);
  af.mannerNames[experimentalId] = af.mannerNames[experimentalId] || '实验';
  for (const theme of (af.themes || [])) {
    const key = `${experimentalId}.${theme}`;
    if (!Number.isFinite(Number(af.matrix[key]))) af.matrix[key] = 0;
  }

  // 支线限定文心始终由本地独立配置补入：云端内容工程尚未同步它们时也不能把
  // 这批路线专属卡抹掉；同 ID 则以限定配置为准，避免旧缓存产生两张卡。
  const sideTalentCfg = (cfg['sidequest-talents'] && typeof cfg['sidequest-talents'] === 'object') ? cfg['sidequest-talents'] : {};
  const sideTalents = Array.isArray(sideTalentCfg.talents) ? sideTalentCfg.talents.filter(t => t && t.id) : [];
  const sideIds = new Set(sideTalents.map(t => t.id));
  cfg.talents = [...(Array.isArray(cfg.talents) ? cfg.talents : []).filter(t => !sideIds.has(t && t.id)), ...sideTalents];
  sideTalentCfg.talents = sideTalents;
  sideTalentCfg.upgrades = sideTalentCfg.upgrades && typeof sideTalentCfg.upgrades === 'object' && !Array.isArray(sideTalentCfg.upgrades)
    ? sideTalentCfg.upgrades : {};
  cfg['talent-upgrade'] = { ...(cfg['talent-upgrade'] || {}), ...sideTalentCfg.upgrades };
  sideTalentCfg.offers = sideTalentCfg.offers && typeof sideTalentCfg.offers === 'object' ? sideTalentCfg.offers : {};
  cfg['sidequest-talents'] = sideTalentCfg;
  cfg.talentById = new Map((cfg.talents || []).map(t => [t.id, t]));

  // 名胜支线：内容缺失时退化为空，不影响旧工程与旧存档继续开局。
  const sidequests = (cfg.sidequests && typeof cfg.sidequests === 'object') ? cfg.sidequests : {};
  sidequests.version = Math.max(1, Number(sidequests.version) || 1);
  sidequests.routes = Array.isArray(sidequests.routes) ? sidequests.routes : [];
  sidequests.routeById = new Map(sidequests.routes.filter(r => r && r.id).map(r => [r.id, r]));
  sidequests.final = Object.assign({ carryCost: 2, scorePctByMerit: { 1: 0.06, 2: 0.10 }, releaseInspirationByMerit: { 1: 2, 2: 4 } }, sidequests.final || {});
  cfg.sidequests = sidequests;

  const sideNpcCfg = (cfg['sidequest-npcs'] && typeof cfg['sidequest-npcs'] === 'object') ? cfg['sidequest-npcs'] : {};
  sideNpcCfg.version = Math.max(1, Number(sideNpcCfg.version) || 1);
  sideNpcCfg.routes = sideNpcCfg.routes && typeof sideNpcCfg.routes === 'object' ? sideNpcCfg.routes : {};
  cfg['sidequest-npcs'] = sideNpcCfg;

  // 文心升级系统：id → { quality, maxLevel, upCost[], levels:[{effect,cost?}] }
  cfg.talentUpgradeById = new Map(Object.entries(cfg['talent-upgrade'] || {}));

  // NPC 三机制模板库：缺失/非法时回退为空对象，引擎按「无机制」行驶，不阻断启动。
  const nm = cfg['npc-mechanics'];
  if (!nm || typeof nm !== 'object' || Array.isArray(nm)) cfg['npc-mechanics'] = {};
  const m = cfg['npc-mechanics'];
  m.signatureTemplates = m.signatureTemplates || {};
  m.weaknessTemplates = m.weaknessTemplates || {};
  m.intentTemplates = m.intentTemplates || {};
  m.budget = m.budget || {};
  storedConfigs.set(cfg, source);
  return cfg;
}
