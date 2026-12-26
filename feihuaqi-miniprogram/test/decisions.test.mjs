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
          host.battleNext();
          host.pickStyle(input({key:'shi'}));
          host.pickManner(input({key:v.manners[0].key}));
          host.rollDice(input({}));
          host.finishBattle(input({}));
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
