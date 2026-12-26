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
  startGame, getSchool,
  resumeGame,
  clearSavedRun,
  saveCurrentRun,
  playTurn,
  project,
  projectSummary,
} from '../../utils/engine-runtime.js';
import { getLoadoutCards } from '../../utils/album-state.js';
import { resultPayload } from '../../utils/ranking.js';
import { studyView, studyAction } from '../../utils/study.js';
import { home, decodeParam, confirmAction } from '../../utils/navigation.js';
import { createPracticeSession, canInvitePractice } from '../../engine/battle-practice.js';
import { loadRun, RUN_SAVE_KEY, RUN_SAVE_MANUAL_KEY } from '../../engine/save.js';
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
    failed: false, study:null, selectedMove:null, didRoll:0,
    offerPractice:false, scoreStatus:'', fatal:'',
  },

  onLoad(query = {}) {
    this.tutorial = query.tutorial === '1';
    this.resumeSlot = !this.tutorial && [RUN_SAVE_KEY, RUN_SAVE_MANUAL_KEY].includes(query.slot) ? query.slot : undefined;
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
      const resumed = resumeGame({ sink, tutorial:this.tutorial, slot:this.resumeSlot });
      if (resumed.ok) {
        this.attachGame(resumed.game);
        this.setData({ vm:project(resumed.game), resumed:true,
          offerPractice:canInvitePractice(resumed.game), toast:(resumed.warnings || []).join(' · '),
          loadoutNames:resumed.game.cfg.album.filter(c => resumed.game.s.loadout.includes(c.id)).map(c => c.name) });
        wx.showToast({ title: `已续读第 ${resumed.turn} 回合`, icon: 'none' });
        return;
      }
      // 续读失败时保留原档，绝不悄悄新开一局覆盖它。
      this.setData({fatal:resumed.error || '存档无法读取，已保留原进度'});
      return;
    }

    const schoolId = decodeParam(query.schoolId);
    if (!getSchool(schoolId)) {
      this.setData({fatal:'请先从主菜单选择流派。'});
      return;
    }
    const playerName = this.tutorial ? '' : decodeParam(query.name);
    let loadout = [];
    try {
      if (!this.tutorial) loadout = getLoadoutCards();
    } catch (err) {
      console.warn('[game] 读取名篇装配失败，以空装配开局', err);
    }

    try {
      const { game } = startGame({ schoolId, playerName, loadout, sink, tutorial:this.tutorial });
      this.attachGame(game);
      this.persistRun();
      this.setData({ vm: project(game), loadoutNames: loadout.map((c) => c.name) });
    } catch (err) {
      console.error('[game] 开局失败', err);
      this.setData({fatal:'开局失败，请返回主菜单重试。'});
    }
  },

  onShow() {
    this.hidden = false;
    this.feedback?.show();
    this.resumeClock();
  },
  onHide() {
    this.hidden = true;
    this.feedback?.hide();
    this.pauseClock();
  },

  pauseClock() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.deadline) this.remaining = Math.max(0, this.deadline - Date.now());
    this.deadline = 0;
  },
  resumeClock() {
    const d = this.data.dialog;
    if (this.hidden || this.disposed || this.timer || d?.key !== 'quiz' || !d.view.seconds || this.tutorial) return;
    const id = d.requestId;
    this.deadline = Date.now() + this.remaining;
    const tick = () => {
      if (this.hidden || this.disposed || this.data.dialog?.requestId !== id) return;
      const left = Math.max(0, this.deadline - Date.now());
      if (!left) return this.resolveDialog({index:-1,timedOut:true});
      const seconds = Math.ceil(left / 1000);
      if (this.data.dialog.left !== seconds) this.setData({'dialog.left':seconds});
      this.timer = setTimeout(tick, Math.min(1000,left));
    };
    tick();
  },

  toggleSfx() {
    if (!this.feedback) return;
    const sfxMuted=this.feedback.toggle();
    this.setData({sfxMuted});
    if (!sfxMuted) this.feedback.play('move');
  },

  free() {
    return !!(this.game && !this.game.s.over && !this.disposed && !this.hidden && !this.data.busy &&
      !this.data.dialog && !this.data.talents && !this.data.failed);
  },

  saveManual() {
    if (!this.free() || this.tutorial) return;
    const save = () => {
      if (!this.free()) return;
      const result = saveCurrentRun(this.game, RUN_SAVE_MANUAL_KEY);
      const title = result.where === 'local' ? '手动进度已保存' :
        result.ok ? '仅本次运行可用，退出后可能丢失' : '存档失败，请检查可用空间';
      wx.showToast({title,icon:'none'});
    };
    if (loadRun(RUN_SAVE_MANUAL_KEY)) confirmAction('替换手动存档？','将保留当前完整回合，覆盖原来的手动进度。','保存',save);
    else save();
  },

  selectMove(e) {
    if (!this.free() || this.data.study) return;
    const choice = this.data.vm.route?.choices.find(x => x.steps === Number(e.currentTarget.dataset.steps));
    if (choice) this.setData({selectedMove:choice});
  },
  lockMove() {
    const {selectedMove, vm} = this.data;
    if (!this.free() || this.data.study || !selectedMove || !vm.moveCost || vm.route?.planned != null) return;
    if (!this.game.planMoveDice(selectedMove.steps)) {
      return wx.showToast({title:'灵感不足，无法定策',icon:'none'});
    }
    this.flush();
  },
  openJournal() {
    if (!this.free() || !this.data.vm.journal) return;
    const journal = this.data.vm.journal;
    wx.navigateTo({ url:'/pkg-side/pages/sidequest/sidequest',
      success:res => res.eventChannel?.emit('journal',journal),
      fail:() => wx.showToast({title:'手记加载失败，请稍后重试',icon:'none'}) });
  },
  openStudy() {
    if (!this.free()) return;
    this.setData({study:studyView(this.game)});
  },
  closeStudy() { this.setData({study:null}); },
  studyTap(e) {
    if (!this.free() || !this.data.study) return;
    const {type,key} = e.currentTarget.dataset;
    if (Date.now() - (this.lastStudy || 0) < 260) return;
    this.lastStudy = Date.now();
    const message = studyAction(this.game,type,key);
    if (message) wx.showToast({title:message,icon:'none'});
    this.setData({vm:project(this.game),study:studyView(this.game)});
  },
  async convertTalent() {
    if (!this.free() || !this.data.study?.conversion?.available) return;
    this.setData({study:null,busy:true});
    // 扣费与选取构成一次事务。中途离页仍从扣费前的完整存档恢复。
    this.converting = true;
    try {
      const result = await this.game.attemptSchoolTalentConversion();
      this.converting = false;
      if (this.disposed) return;
      if (result.reason) this.pendingToast = result.reason;
      this.flush();
    } catch (err) { this.converting = false; this.turnFailed(err); }
  },
  async practice() {
    if (!this.tutorial || !this.free() || this.data.study) return;
    const session = createPracticeSession(this.game);
    if (!session) return;
    this.setData({busy:true,offerPractice:false});
    try {
      await this.game.ui.runBattle(session);
      if (this.disposed) return;
      this.game.s.tutorialState.practiceOffered = true;
      this.pendingToast = '试笔结束，回合与灵感保持不变';
      this.flush();
    } catch (err) { this.turnFailed(err); }
  },
  leavePractice(e) {
    if (this.matchesDialog(e) && this.raw?.practice) this.resolveDialog(null);
  },

  openTalents() {
    if (!this.free() || this.data.study) return;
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
      if (this.game === game && !game.turnInProgress && !this.converting) this.persistRun();
    };
  },

  persistRun() {
    if (this.disposed || this.converting || !this.game || this.game.s.over) return;
    const r = saveCurrentRun(this.game);
    if (r.reason === 'pending-turn') return;
    if (r.ok) this.resumeSlot = this.tutorial ? undefined : RUN_SAVE_KEY;
    const saveWarning = !r.ok ? '进度未保存，已保留上一个存档点'
      : r.where !== 'local' ? '存储空间不足或不可用，退出小程序可能丢失本次进度' : '';
    if (saveWarning !== this.data.saveWarning) this.setData({saveWarning});
  },

  onUnload() {
    this.pauseClock();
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
    if (evt.type === 'dice') this.lastRoll = evt.value;
    if (evt.type === 'highlight') this.feedback?.play('move');
    if (evt.type === 'talentGain') this.feedback?.play('talent');
    if (evt.type === 'result') {
      this.feedback?.play(['jinbang','taoyuan'].includes(evt.summary?.reason)?'win':'lose');
      this.setData({ summary: projectSummary(evt.summary), dialog: null, resumed: false });
      if (!evt.summary.alreadySettled && !evt.summary.tutorialRun) this.submitScore(evt.summary);
      // 对局已结束，自动存档不再有续玩价值；留着反而会让「继续游戏」指向一局终局
      clearSavedRun(this.tutorial, this.game?.s.runId);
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
    if (evt.key === 'quiz' && !this.tutorial && evt.view.seconds) {
      dialog.left = evt.view.seconds;
      this.remaining = dialog.left * 1000;
    }
    this.setData({ dialog });
    this.resumeClock();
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
    this.pauseClock();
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
    const faces = dice.pips.map((pip,index) => ({pip,index}));
    this.setData({ 'dialog.dice': {...dice,faces} });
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
    if (!this.free() || this.data.study) return Promise.resolve();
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
    const resumed = resumeGame({ tutorial:this.tutorial, slot:this.resumeSlot, sink: evt => !this.disposed && this.onEngineEvent(evt) });
    if (!resumed.ok) {
      wx.showToast({title:resumed.error || '请返回菜单重试', icon:'none'});
      return;
    }
    this.game.ui.dispose();
    this.pendingResolve = null;
    this.raw = null;
    this.pendingToast = '';
    this.attachGame(resumed.game);
    this.setData({failed:false, vm:project(this.game)});
  },

  // 自动行棋只跳过没有选择的回合。遇到任何决策均由玩家接管。
  async autoRun() {
    if (!this.free() || this.data.study || this.data.running) return;
    this.setData({ running:true, busy:true });
    try {
      for (let turns = 0; !this.hidden && this.game && !this.game.s.over && turns < AUTO_MAX_TURNS; turns++) {
        const decisions = this.requestsSeen || 0;
        await playTurn(this.game);
        if (!this.game) return;
        if (!this.game.s.over) this.persistRun();
        if ((this.requestsSeen || 0) !== decisions || canInvitePractice(this.game)) break;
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
      selectedMove:null, didRoll:this.lastRoll || 0, offerPractice:canInvitePractice(this.game),
      toast: this.pendingToast,
    });
    this.pendingToast = '';
    if (!this.data.running) this.persistRun();
  },

  async submitScore(summary) {
    const app = getApp();
    if (!app.globalData.online) return;
    const payload = resultPayload(summary,app.globalData.channel);
    if (!payload) return this.setData({scoreStatus:'本局未达到上榜条件，仅保留本机战绩'});
    this.setData({scoreStatus:'正在提交文榜…'});
    if (!app.globalData.openid) await app.connect();
    if (this.disposed) return;
    const status = await app.submitBest(payload);
    const messages = {sent:'已提交文榜',pending:'成绩已暂存，联网后重试',rejected:'本局未通过文榜校验'};
    if (!this.disposed) this.setData({scoreStatus:messages[status] || '文榜离线，仅保留本机战绩'});
  },

  backToMenu: home,

  onShareAppMessage() {
    if (this.data.summary && !this.tutorial) {
      return {title:'我的文心棋行卷得了 ' + this.data.summary.total + ' 分，来试一局',path:'/pages/index/index?ch=score_share'};
    }
    const turn = this.data.vm ? this.data.vm.turn : 0;
    return {
      title: `我在文心棋走到第 ${turn} 回合，来比一比`,
      path: '/pages/index/index?ch=ingame_share',
    };
  },
});
