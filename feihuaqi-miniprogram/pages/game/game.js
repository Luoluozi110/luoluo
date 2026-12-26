// 对局页
//
// 本页是整个架构的性能关键，遵守三条铁律：
// 1) Game 实例挂在 this.game，绝不放进 data —— 它不参与渲染，不该被 setData 序列化。
// 2) 只有 project() 产出的视图模型才进 data。
// 3) 引擎的 UI 回调每回合会触发几十次（提示、状态、飘字），
//    绝不能逐条 setData；只挑结算与提示这类真正要显示的，回合结束后一次性提交。
//
// 玩家决策走「挂起通道」：适配器发 request 事件并 await，
// 本页渲染对话框、玩家操作后调用 evt.resolve(value)，引擎才继续。
// 未接管的选择停止本次推进，保留上一个安全存档。

import {
  startGame,
  resumeGame,
  clearSavedRun,
  saveCurrentRun,
  playTurn,
  project,
  projectSummary,
} from '../../utils/engine-runtime.js';
import { getLoadoutCards } from '../../utils/album-state.js';
import { silent } from '../../utils/cloud.js';
import storage from '../../utils/storage.js';
import { talentEffectText } from '../../engine/talent-text.js';
import { createFeedback } from '../../utils/feedback.js';

const AUTO_MAX_TURNS = 400;

const GENERIC = ['sideQuest','sideQuestAct','sideQuestFinal','hiddenFinal','journal'];
const HANDLED = [
  ...GENERIC,
  'quiz',
  'quizResult',
  'battle',
  'event',
  'sky',
  'bowen',
  'replaceTalent',
  'scenic',
  'scenicTalent',
  'stageChange',
  'palaceIntro',
];

// 战斗台六步：遭遇 → 审题 → 选文体 → 选风格 → 掷灵感骰 → 算分对决
const BATTLE_STEP = {
  ENCOUNTER: 'encounter',
  STYLE: 'style',
  MANNER: 'manner',
  DICE: 'dice',
  RESULT: 'result',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

Page({
  data: {
    vm: null,
    busy: false,
    running: false,
    summary: null,
    toast: '',
    dialog: null,
    loadoutNames: [],
    resumed: false,
    sfxMuted: false,
    talents: null,
    saveWarning: '',
  },

  onLoad(query) {
    this.feedback=createFeedback(wx,storage);
    this.setData({sfxMuted:this.feedback.muted()});
    this.pendingToast = '';
    this.pendingResolve = null;
    this.raw = null;
    this.battleOut = null;
    this.battleStyle = '';
    this.battleManner = '';

    this.disposed = false;
    const sink = (evt) => !this.disposed && this.onEngineEvent(evt);
    const wantContinue = !!(query && query.mode === 'continue');

    if (wantContinue) {
      const resumed = resumeGame({ sink });
      if (resumed.ok) {
        this.attachGame(resumed.game);
        this.setData({ vm: project(resumed.game), resumed: true });
        wx.showToast({ title: `已续读第 ${resumed.turn} 回合`, icon: 'none' });
        return;
      }
      // 续读失败时保留原档，绝不悄悄新开一局覆盖它。
      wx.showToast({ title: resumed.error || '存档无法读取', icon: 'none' });
      wx.navigateBack();
      return;
    }

    const schoolId = query && query.schoolId ? decodeURIComponent(query.schoolId) : '';
    const playerName =
      (query && query.name ? decodeURIComponent(query.name) : '') || storage.getItem('playerName') || '';

    // 装配的名篇从存档读取（loadout 页写入 store.loadout），
    // 引擎要求的是 card 对象而非 id，由 album-state 做映射。
    let loadout = [];
    try {
      loadout = getLoadoutCards();
    } catch (err) {
      console.warn('[game] 读取名篇装配失败，以空装配开局', err);
    }

    try {
      const { game } = startGame({ schoolId, playerName, loadout, sink });
      this.attachGame(game);
      this.persistRun();
      this.setData({ vm: project(game), loadoutNames: loadout.map((c) => c.name) });
    } catch (err) {
      console.error('[game] 开局失败', err);
      wx.showToast({ title: '开局失败', icon: 'none' });
    }
  },

  onShow() { this.feedback?.show(); },
  onHide() { this.feedback?.hide(); },

  toggleSfx() {
    if (!this.feedback) return;
    const sfxMuted=this.feedback.toggle();
    this.setData({sfxMuted});
    if (!sfxMuted) this.feedback.play('move');
  },

  openTalents() {
    if (!this.game || this.data.busy || this.data.dialog || this.data.failed || this.game.s.over) return;
    const s=this.game.s;
    const talents=[...s.passive,...s.active].map(t=>{
      const q=this.game.talentUpgradeQuote(t.id);
      const level=Number(s.talentLevels[t.id])||1;
      const levels=this.game.cfg.talentUpgradeById?.get(t.id)?.levels;
      return {id:t.id,name:t.name,level,desc:talentEffectText(t),
        next:levels?.[level] ? talentEffectText({...t,...levels[level]}) : '',available:q.ok,reason:q.reason||'',cost:q.cost||0,
        after:s.inspiration-(q.cost||0)};
    });
    this.setData({talents});
  },
  closeTalents() { this.setData({talents:null}); },
  upgrade(e) {
    if (!this.game || this.disposed || this.data.busy || this.data.dialog || !this.data.talents || this.game.s.over) return;
    const {id,level}=e.currentTarget.dataset;
    const q=this.game.talentUpgradeQuote(id);
    if (!q.ok || q.level!==Number(level)) return;
    const result=this.game.upgradeTalent(id);
    if (!result.ok) return;
    this.feedback?.play('talent');
    this.setData({vm:project(this.game),talents:null,toast:'文心已升至 '+result.level+' 级'});
  },

  attachGame(game) {
    this.game = game;
    game.onForceSave = () => {
      if (this.game === game && !game.turnInProgress) this.persistRun();
    };
  },

  persistRun() {
    if (this.disposed || !this.game || this.game.s.over) return;
    const r = saveCurrentRun(this.game);
    if (r.reason === 'pending-turn') return;
    const saveWarning = !r.ok ? '进度未保存，已保留上一个存档点'
      : r.where !== 'local' ? '存储空间不足或不可用，退出小程序可能丢失本次进度' : '';
    if (saveWarning !== this.data.saveWarning) this.setData({saveWarning});
  },

  onUnload() {
    this.feedback?.dispose();
    this.disposed = true;
    this.pendingResolve = null;
    this.raw = null;
    this.battleOut = null;
    if (this.game) {
      this.game.onForceSave = null;
      this.game.ui.dispose();
    }
    this.game = null;
  },

  /**
   * 事件出口。request 事件必须返回 true/false：
   * true = 本页接管，引擎等待玩家；false = 停止并提示重试。
   */
  onEngineEvent(evt) {
    if (evt.type === 'request') return this.onRequest(evt);
    if (evt.type === 'highlight') this.feedback?.play('move');
    if (evt.type === 'talentGain') this.feedback?.play('talent');
    if (evt.type === 'result') {
      this.feedback?.play(['jinbang','taoyuan'].includes(evt.summary?.reason)?'win':'lose');
      this.setData({ summary: projectSummary(evt.summary), dialog: null, resumed: false });
      if (!evt.summary.alreadySettled && !evt.summary.tutorialRun) this.submitScore(evt.summary);
      // 对局已结束，自动存档不再有续玩价值；留着反而会让「继续游戏」指向一局终局
      clearSavedRun();
    } else if (evt.type === 'toast') {
      if (evt.text) this.pendingToast = evt.text;
    }
    return undefined;
  },

  onRequest(evt) {
    if (this.disposed || this.pendingResolve || !HANDLED.includes(evt.key)) return false;

    this.requestsSeen = (this.requestsSeen || 0) + 1;
    this.pendingResolve = evt.resolve;
    this.raw = evt.raw;
    this.battleOut = null;
    this.battleStyle = '';
    this.battleManner = '';

    const dialog = {
      key: evt.key,
      requestId: evt.requestId,
      generic: GENERIC.includes(evt.key),
      step: evt.key === 'battle' ? BATTLE_STEP.ENCOUNTER : 'main',
      view: evt.view,
      selected: -1,
      pickedLine: '',
      dice: null,
      result: null,
    };
    const echo = evt.view?.echoes?.find(item=>item.prop);
    if (echo) this.feedback?.play(['empty_rest','leaf'].includes(echo.prop)?'paper':'brush');
    this.setData({ dialog });
    return true;
  },

  /* ---------------- 对话框通用 ---------------- */

  matchesDialog(e) {
    const dialog = this.data.dialog;
    const request = e && e.currentTarget && e.currentTarget.dataset.request;
    return !!(this.pendingResolve && dialog && !this.disposed &&
      (request == null || Number(request) === dialog.requestId));
  },

  selectOption(e) {
    if (!this.matchesDialog(e)) return;
    const index = Number(e.currentTarget.dataset.index);
    const {key,view} = this.data.dialog;
    const list = key === 'bowen' ? ['focus','battle','broad'] : view.options || view.owned || view.candidates;
    if (!Number.isInteger(index) || !list || !list[index] || list[index].disabled) return;
    this.setData({ 'dialog.selected': index });
  },

  cancelChoice(e) {
    if (!this.matchesDialog(e)) return;
    const key = this.data.dialog.key;
    if (key === 'sideQuest') this.resolveDialog('');
    if (key === 'scenicTalent') this.resolveDialog(-1);
    if (key === 'replaceTalent') this.resolveDialog(null);
  },

  confirmDialog(e) {
    if (!this.matchesDialog(e)) return;
    const dialog = this.data.dialog;
    const {key,selected,view} = dialog;
    const options = (view && view.options) || [];
    if ((dialog.generic || ['quiz','bowen','scenicTalent','replaceTalent'].includes(key)
          || (['event','sky'].includes(key) && options.length)) && selected < 0) {
      wx.showToast({ title: '请先选择一项', icon: 'none' });
      return;
    }
    if (key === 'quizResult') {
      this.resolveDialog(undefined);
    } else if (dialog.generic || key === 'sky') {
      const option = options[selected];
      if (options.length && (!option || option.disabled)) return;
      this.resolveDialog(option && option.value);
    } else if (key === 'quiz') {
      this.resolveDialog({index:selected, timedOut:false});
    } else if (key === 'event') {
      this.resolveDialog(selected < 0 ? 0 : selected);
    } else if (key === 'bowen') {
      this.resolveDialog(['focus','battle','broad'][selected]);
    } else if (key === 'replaceTalent') {
      this.resolveDialog(dialog.selected >= 0 ? dialog.selected : null);
    } else if (key === 'battle') {
      if (dialog.step === BATTLE_STEP.RESULT && this.battleOut) this.resolveDialog(this.battleOut);
    } else if (key === 'scenicTalent') {
      // -1 表示放弃收取
      this.resolveDialog(dialog.selected >= 0 ? dialog.selected : -1);
    } else if (key === 'stageChange' || key === 'palaceIntro') {
      // 章末开卷句：未选则用草稿里的默认句
      const draft = dialog.view && dialog.view.chapter;
      const id = dialog.pickedLine || (draft && draft.selectedId) || undefined;
      this.resolveDialog(id);
    }
  },

  // 章节开卷句：点选候选
  pickLine(e) {
    if (!this.matchesDialog(e)) return;
    this.setData({ 'dialog.pickedLine': String(e.currentTarget.dataset.id || '') });
  },

  /**
   * 名胜去向。引擎接受：'draw'（访胜抽签）| 'sidequest' | 'talent' | 'journal' | false（离开）
   * 点哪个就直接兑现，不必再确认——这一步本身就是一次选择。
   */
  pickScenicAction(e) {
    if (!this.matchesDialog(e) || this.data.dialog.key !== 'scenic') return;
    const action = e.currentTarget.dataset.action;
    const view = this.data.dialog.view;
    if (action === 'draw' && !view.enough) return;
    if (action === 'leave') return this.resolveDialog(false);
    this.resolveDialog(action);
  },

  resolveDialog(value) {
    const fn = this.pendingResolve;
    if (!fn || this.disposed) return;
    if (this.battleOut) this.feedback?.cancel();
    this.pendingResolve = null;
    this.raw = null;
    this.battleOut = null;
    const patch = { dialog: null };
    if (this.pendingToast) {
      patch.toast = this.pendingToast;
      this.pendingToast = '';
    }
    this.setData(patch);
    if (fn) fn(value);
  },

  /* ---------------- 战斗台 ---------------- */

  isBattleStep(e, step) {
    const d = this.data.dialog;
    return this.matchesDialog(e) && e?.currentTarget?.dataset?.request != null &&
      d.key === 'battle' && d.step === step && !!this.raw;
  },

  battleNext(e) {
    if (this.isBattleStep(e, BATTLE_STEP.ENCOUNTER)) this.setData({ 'dialog.step': BATTLE_STEP.STYLE });
  },

  pickStyle(e) {
    if (!this.isBattleStep(e, BATTLE_STEP.STYLE)) return;
    const key = e.currentTarget.dataset.key;
    if (!this.data.dialog.view.styles.some(s => s.key === key && s.usable)) return;
    this.battleStyle = key;
    this.setData({ 'dialog.pickedStyle': key, 'dialog.step': BATTLE_STEP.MANNER });
  },

  useBattleActive(e) {
    if (!this.isBattleStep(e, BATTLE_STEP.STYLE) && !this.isBattleStep(e, BATTLE_STEP.MANNER)) return;
    const id = e.currentTarget.dataset.id;
    const list = this.data.dialog.view.actives;
    if (list.some(t => t.id === id) && this.raw.useActive(id)) {
      this.setData({
        'dialog.view.inspiration': this.raw.inspiration,
        'dialog.view.actives': list.filter(t => t.id !== id)
      });
    }
  },

  pickManner(e) {
    if (!this.isBattleStep(e, BATTLE_STEP.MANNER)) return;
    const manner = e.currentTarget.dataset.key;
    const dice = this.raw.dice.begin(this.battleStyle, manner);
    if (!dice) return;
    this.lastExtra = 0;
    this.setData({ 'dialog.pickedManner': manner, 'dialog.step': BATTLE_STEP.DICE, 'dialog.dice': dice });
  },

  applyDice(e, command) {
    if (!this.isBattleStep(e, BATTLE_STEP.DICE)) return;
    const rev = Number(e.currentTarget.dataset.rev);
    if (command === 'append' && Date.now() - this.lastExtra < 320) return;
    const dice = this.raw.dice[command](rev);
    if (!dice) return;
    if (command === 'append') this.lastExtra = Date.now();
    this.setData({ 'dialog.dice': dice });
  },

  rollDice(e) { this.applyDice(e, 'first'); },
  extraDice(e) { this.applyDice(e, 'append'); },
  polarizeDice(e) { this.applyDice(e, 'polarize'); },

  finishBattle(e) {
    if (!this.isBattleStep(e, BATTLE_STEP.DICE)) return;
    const out = this.raw.dice.finish(Number(e.currentTarget.dataset.rev));
    if (!out) return;
    this.battleOut = out;
    this.feedback?.play('finish',out.mech?.wea?.hit?'counter':'');
    this.setData({
      'dialog.step': BATTLE_STEP.RESULT,
      'dialog.result': {
        result: out.result,
        resultText: out.result === 'win' ? '胜' : out.result === 'lose' ? '负' : '平',
        self: out.receipt.self, opp: out.receipt.opponent,
        explanation: out.receipt.explanation,
        spent: out.receipt.spent, left: out.receipt.left,
        lines: out.selfCalc.items.map(item => item.label + ' ' + item.value + ' 分 · ' + item.detail)
      },
    });
  },

  toggleBattleDetails(e) {
    if (this.isBattleStep(e, BATTLE_STEP.RESULT)) this.setData({ 'dialog.showDetails': !this.data.dialog.showDetails });
  },

  /* ---------------- 回合推进 ---------------- */

  nextTurn() {
    if (this.data.talents || this.data.failed || this.data.busy || !this.game || this.data.dialog) return Promise.resolve();
    if (this.game.s && this.game.s.over) return Promise.resolve();
    this.setData({ busy: true });
    return playTurn(this.game).then(() => this.flush(), err => this.turnFailed(err));
  },

  turnFailed(err) {
    if (this.disposed) return;
    console.error('[game] 推进失败', err);
    // 中途状态可能已有部分修改。重试从上一个安全存档恢复，不把半个回合写回去。
    this.setData({ busy:false, running:false, dialog:null, failed:true });
  },

  retryTurn() {
    if (!this.data.failed || this.disposed) return;
    const resumed = resumeGame({ sink: evt => !this.disposed && this.onEngineEvent(evt) });
    if (!resumed.ok) {
      wx.showToast({title:resumed.error || '请返回菜单重试', icon:'none'});
      return;
    }
    this.game.ui.dispose();
    this.attachGame(resumed.game);
    this.setData({failed:false, vm:project(this.game)});
  },

  // 自动行棋只跳过没有选择的回合。遇到任何决策均由玩家接管。
  async autoRun() {
    if (this.data.talents || this.data.running || this.data.busy || this.data.dialog || !this.game || this.data.failed) return;
    this.setData({ running:true, busy:true });
    try {
      for (let turns = 0; this.game && !this.game.s.over && turns < AUTO_MAX_TURNS; turns++) {
        const decisions = this.requestsSeen || 0;
        await playTurn(this.game);
        if (!this.game) return;
        if (!this.game.s.over) this.persistRun();
        if ((this.requestsSeen || 0) !== decisions) break;
        await sleep(0);
      }
      if (!this.game) return;
      this.flush();
      this.setData({ running:false });
    } catch (err) { this.turnFailed(err); }
  },

  flush() {
    if (!this.game) return;
    this.setData({
      vm: project(this.game),
      busy: false,
      toast: this.pendingToast,
    });
    this.pendingToast = '';
    if (!this.data.running) this.persistRun();
  },

  submitScore(summary) {
    if (!summary) return;
    const app = getApp();
    silent('submitScore', {
      score: Number(summary.total) || 0,
      grade: (summary.grade && summary.grade.id) || '',
      rounds: Number(summary.state && summary.state.turn) || 0,
      channel: app && app.globalData ? app.globalData.channel : 'direct',
    });
  },

  backToMenu() {
    wx.navigateBack();
  },

  onShareAppMessage() {
    const turn = this.data.vm ? this.data.vm.turn : 0;
    return {
      title: `我在文心棋走到第 ${turn} 回合，来比一比`,
      path: '/pages/index/index?ch=ingame_share',
    };
  },
});
