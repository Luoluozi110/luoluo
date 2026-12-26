import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {startGame, resumeGame, saveCurrentRun} from '../utils/engine-runtime.js';
import {createUiAdapter} from '../utils/ui-adapter.js';

const items = new Map();
globalThis.localStorage = {
  getItem: k => items.get(k) ?? null,
  setItem: (k,v) => items.set(k,String(v)),
  removeItem: k => items.delete(k),
};
globalThis.wx = { showToast() {}, getStorageSync: () => '', navigateBack() {} };
let definition;
globalThis.Page = page => { definition = page; };
await import('../pages/game/game.js');

function openPage(mode) {
  const host = { ...definition, data: structuredClone(definition.data),
    setData(patch) {
      for (const [path, value] of Object.entries(patch)) {
        const parts = path.split('.');
        const field = parts.pop();
        const obj = parts.reduce((cur,key) => cur[key],this.data);
        obj[field] = value;
      }
    }
  };
  host.onLoad({schoolId:'bowen',mode});
  return host;
}

const pick = (host,index) => host.selectOption({currentTarget:{dataset:{index, request:host.data.dialog.requestId}}});
const next = host => host.confirmDialog({currentTarget:{dataset:{request:host.data.dialog?.requestId}}});
const pending = async promise => {
  const state = await Promise.race([promise.then(()=>'settled'),delay(20,'pending')]);
  assert.equal(state,'pending','应等到玩家点击');
};

test('新局和读档都等待异步答题，选项原样显示，不把答案或解析发给页面', async () => {
  items.clear();
  let request;
  const sink=evt=>{ if(evt.type==='request'){request=evt; return true;} };
  const run=startGame({schoolId:'bowen',sink});
  assert.equal(saveCurrentRun(run.game).ok,true);
  const resumed=resumeGame({sink});
  assert.equal(resumed.ok,true);
  for (const {game,cfg} of [run,resumed]) {
    const q=cfg.questions.find(q=>q.id==='Q0101');
    const wait=game.ui.showQuiz(q,{seconds:30});
    await pending(wait);
    assert.deepEqual(request.view.options.map(o=>o.text),q.options.map(o=>o.text));
    assert.equal('answer' in request.view,false);
    assert.equal('analysis' in request.view,false);
    request.resolve({index:2,timedOut:false});
    request.resolve({index:0,timedOut:false});
    assert.deepEqual(await wait,{index:2,timedOut:false});
  }
});

test('真实页面未选不提交，重复确认与上一题残留回调不影响下一题', async () => {
  const host=openPage();
  const {ui,cfg}=host.game;
  const q=cfg.questions[0];
  const wait=ui.showQuiz(q,{seconds:30});
  const first=host.data.dialog.requestId;
  next(host);await pending(wait);
  pick(host,2);next(host);next(host);
  assert.equal((await wait).index,2);
  const event=cfg.events.find(e=>e.id==='E006');
  const decision=ui.showEvent(event);
  assert.deepEqual(host.data.dialog.view.options.map(o=>o.text),event.choices.map(c=>c.text));
  pick(host,1);
  host.confirmDialog({currentTarget:{dataset:{request:first}}});
  await pending(decision);next(host);
  assert.equal(await decision,1);
  host.onUnload();
});

test('天象、行路、支线抉择与终问按引擎的 ID、索引、布尔值分别回传', async () => {
  const host=openPage();
  const {ui,cfg}=host.game;
  for (const [begin, i, expected] of [
    [()=>ui.showSky(cfg.sky[0]),1,cfg.sky[0].choices[1].id],
    [()=>ui.chooseSideQuest(cfg.sidequests.routes),1,cfg.sidequests.routes[1].id],
    [()=>ui.showSideQuestAct(cfg.sidequests.routes[0],cfg.sidequests.routes[0].acts[0]),1,1],
    [()=>ui.askSideQuestFinal({route:cfg.sidequests.routes[0],cost:2,canCarry:true}),0,'carry'],
    [()=>ui.askHiddenFinal({eligible:true}),1,false],
  ]) {
    const wait=begin();await pending(wait);
    pick(host,i);next(host);
    assert.equal(await wait,expected);
  }
  host.onUnload();
});

test('未实现的交互只在显式模拟模式下允许自动应答',async()=>{
  const q={answer:1,options:['甲','乙']};
  await assert.rejects(createUiAdapter().showQuiz(q),{code:'DECISION_UNHANDLED'});
  assert.equal((await createUiAdapter({autoAnswer:true}).showQuiz(q)).index,1);
});

test('关闭页面会取消悬挂选择，迟到操作不会继续推进对局',async()=>{
  const host=openPage();
  const {ui,cfg}=host.game;
  const result=ui.showQuiz(cfg.questions[0]);
  const late=host.pendingResolve;
  host.onUnload();
  late({index:2,timedOut:false});
  await assert.rejects(result,{code:'DECISION_CANCELLED'});
  assert.equal(host.pendingResolve,null);
  assert.equal(host.game,null);
});

test('页面操作能真实走完一局，关闭结算不会再生成自动档',async t=>{
  const originalRandom = Math.random;
  let seed = 7281;
  Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  t.after(()=>{Math.random=originalRandom;});
  items.clear();
  const host=openPage();
  let submitted=0;
  host.submitScore=()=>{submitted++;};
  const seen=new Set();
  const input = dataset => ({currentTarget:{dataset:{request:host.data.dialog.requestId,...dataset}}});
  for(let turn=0;turn<140&&!host.game.s.over;turn++){
    const advancing=host.nextTurn();
    for(let i=0;host.data.busy && i<90;i++){
      await delay(0);
      const dlg=host.data.dialog;
      if(!dlg)continue;
      const v=dlg.view;
      seen.add(dlg.key);
      switch(dlg.key){
        case 'battle':
          host.battleNext(input({}));
          host.pickStyle(input({key:'shi'}));
          host.pickManner(input({key:v.manners[0].key}));
          host.rollDice(input({request:-1,rev:0}));
          assert.equal(host.data.dialog.dice.raw.length,0);
          host.rollDice(input({rev:0}));
          host.rollDice(input({rev:0}));
          assert.equal(host.data.dialog.dice.raw.length,1);
          assert.ok(host.data.dialog.dice.pct>0);
          host.finishBattle(input({rev:1}));
          assert.equal(host.data.dialog.step,'result');
          host.finishBattle(input({rev:1}));
          next(host);
          break;
        case 'scenic': host.pickScenicAction(input({action:'leave'}));break;
        case 'scenicTalent': case 'replaceTalent': host.cancelChoice(input({}));break;
        case 'bowen': pick(host,1);next(host);break;
        default:
          if(v?.options?.length)pick(host,v.options.findIndex(item=>!item.disabled));
          next(host);
      }
    }
    assert.equal(host.data.busy,false);
    await advancing;
    assert.ok(!host.data.failed);
  }
  assert.equal(host.game.s.over,true);
  assert(seen.has('quizResult') && seen.has('battle') && seen.has('event'));
  assert.equal(submitted,1);
  assert.equal(resumeGame().ok,false);
  host.onUnload();
});

test('小程序首骰和追加按版本提交，战后可查阅本场计分',async()=>{
  const host=openPage();
  const g=host.game;
  g.s.inspiration=12;
  const session=g.createSession({npc:g.cfg.npcs[0].npcs[0]});
  const rolls=[5,1,3];
  g.d6=()=>rolls.shift();
  const wait=g.ui.runBattle(session);
  const input=dataset=>({currentTarget:{dataset:{request:host.data.dialog.requestId,...dataset}}});
  host.battleNext(input({}));
  host.pickStyle(input({key:'ci'}));
  host.pickManner(input({key:session.manners[0]}));
  host.rollDice(input({rev:0}));
  const first=host.data.dialog.dice;
  assert.equal(first.pct,28);
  assert.equal(first.after,8);
  host.extraDice(input({rev:1}));
  host.extraDice(input({rev:1}));
  assert.equal(host.data.dialog.dice.left,first.after);
  assert.equal(host.data.dialog.dice.revision,2);
  assert.equal(host.data.dialog.dice.pct,32);
  host.finishBattle(input({rev:1}));
  assert.equal(host.data.dialog.step,'dice');
  host.finishBattle(input({rev:2}));
  host.toggleBattleDetails(input({}));
  assert.ok(host.data.dialog.showDetails);
  assert.ok(host.data.dialog.result.lines.length>=4);
  assert.equal(rolls.length,0);
  next(host);
  assert.equal((await wait).receipt.spent,4);
  host.onUnload();
});

test('小程序可查阅文心、按实际报价精进并当场保存，重复提交不重复扣费',async()=>{
  items.clear();
  const host=openPage();
  const g=host.game;
  const cues=[];
  host.feedback.play=cue=>cues.push(cue);
  host.openTalents();
  const card=host.data.talents.find(t=>t.available);
  assert.ok(card && card.next && card.desc && card.next!==card.desc);
  const confirm={currentTarget:{dataset:{id:card.id,level:card.level}}};
  await host.nextTurn();await host.autoRun();
  assert.equal(g.s.turn,0);
  host.upgrade(confirm);host.upgrade(confirm);
  assert.deepEqual(cues,['talent']);
  assert.equal(g.s.inspiration,card.after);
  assert.equal(g.s.talentLevels[card.id],card.level+1);
  assert.equal(resumeGame().game.s.talentLevels[card.id],card.level+1);
  host.openTalents();host.upgrade(confirm);
  assert.equal(g.s.inspiration,card.after);
  host.closeTalents();host.onUnload();
});

test('小程序存储写入失效时常驻提醒，持久化恢复后清除',t=>{
  items.clear();
  const store=globalThis.localStorage;
  globalThis.localStorage={...store,setItem(){}};
  t.after(()=>{globalThis.localStorage=store;});
  const host=openPage();
  assert.match(host.data.saveWarning,/可能丢失/);
  assert.equal(resumeGame().ok,true);
  globalThis.localStorage=store;
  host.persistRun();
  assert.equal(host.data.saveWarning,'');
  assert.equal(resumeGame().game.s.runId,host.game.s.runId);
  host.onUnload();
});

test('换圈与入殿展示实际回声，选句仍由玩家确认',async()=>{
  const host=openPage();
  const g=host.game;
  const sounds=[];
  host.feedback.play=id=>sounds.push(id);
  await g.applyEventChoice(g.cfg.events.find(e=>e.id==='E006'),0);
  const echoes=g.consumeNarrativeEchoes();
  const stage=g.ui.showStageChange({phase:'juren',echoes},g.s);
  assert.equal(host.data.dialog.view.echoes[0].mark,'还笔');
  assert.match(host.data.dialog.view.echoes[0].text,/空着的笔架/);
  assert.equal(sounds.at(-1),'paper');
  next(host);
  await stage;
  await g.applyEventChoice(g.cfg.events.find(e=>e.id==='E012'),0);
  const intro=g.ui.showPalaceIntro([],{},'',[],g.consumeNarrativeEchoes(),null,null);
  assert.equal(host.data.dialog.view.echoes[0].mark,'添油');
  assert.equal(sounds.at(-1),'brush');
  next(host);
  await intro;
  host.onUnload();
});
