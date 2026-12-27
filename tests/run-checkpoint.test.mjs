import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repoRoot,gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {normalizeConfig} from '../js/engine/config.js';
import {createRunRandom} from '../js/engine/run-random.js';
import * as Save from '../js/engine/save.js';
const mini = part => import(new URL('feihuaqi-miniprogram/'+part+'.js',repoRoot));
const {RAW_CONFIG} = await mini('engine/embed-config');
const {createUiAdapter} = await mini('utils/ui-adapter');
const {startGame,resumeGame,saveCurrentRun} = await mini('utils/engine-runtime');
const storage = () => {
  const bag = new Map();
  return {getItem:k=>bag.get(k)??null,setItem:(k,v)=>bag.set(k,String(v)),removeItem:k=>bag.delete(k)};
};
function reset() {
  globalThis.localStorage=storage();
  globalThis.sessionStorage=storage();
  Save.clearRun();
}
function make(seed=42) {
  const g = new Game(gameRules(),createUiAdapter({autoAnswer:true}),createRunRandom(seed));
  g.start('bowen');
  return g;
}

test('v11 增量存档保留开局造诣、规则、随机序列，旧 v11 可读，v10 保留原物',()=>{
  reset();
  const g=make(0);
  g.masteryLevel=g.s.masteryLevel=5;
  for (let i=0;i<30;i++) g.rand();
  const obj=JSON.parse(JSON.stringify(Save.serializeRun(g)));
  assert.equal(obj.kind,'formal');
  assert.equal(obj.rulesVersion,g.cfg.numericVersion);
  assert.equal(obj.contentVersion,g.cfg.contentRevision);
  assert.deepEqual(obj.checkpoint,{turn:0,battles:0});
  const read=Save.deserializeRun(obj,g.cfg);
  assert.equal(read.ok,true);
  const next=make();
  next.s=read.state;
  next.rehydrate();
  assert.deepEqual(next.schoolMechanics(),g.schoolMechanics());
  for(let i=0;i<100;i++){Math.random();assert.equal(next.d6(),g.d6());}
  assert.equal(Save.deserializeRun({...obj,rulesVersion:1},g.cfg).ok,false);
  assert.equal(Save.deserializeRun({...obj,contentVersion:'old'},g.cfg).warnings.length,1);
  assert.equal(Save.deserializeRun({...obj,v:10},g.cfg).legacy,true);
  obj.state.randomState.calls++;
  assert.equal(Save.deserializeRun(obj,g.cfg).ok,false);
  delete obj.state.randomState;
  delete obj.state.masteryLevel;
  const prev=Save.deserializeRun({v:11,state:obj.state},g.cfg);
  assert.equal(prev.ok,true);
  next.s=prev.state;
  next.rehydrate();
  assert.equal(next.masteryLevel,1);
});

test('所有介质写后回读，满额和静默失败保留最近进度，恢复持久化后移除过期副本',()=>{
  reset();
  const g=make();
  const local=localStorage, session=sessionStorage;
  assert.equal(Save.saveRun(g).where,'local');
  Save.saveRun(g,Save.RUN_SAVE_MANUAL_KEY);
  globalThis.localStorage={...local,setItem(){}};
  g.s.turn=1;
  assert.equal(Save.saveRun(g).where,'session');
  assert.equal(Save.loadRun().state.turn,1);
  globalThis.sessionStorage={...session,setItem(){throw new Error('quota');}};
  g.s.turn=2;
  assert.equal(Save.saveRun(g).where,'memory');
  assert.equal(Save.loadRun().state.turn,2);
  assert.equal(Save.loadBestRun({latest:true}).obj.state.turn,2);
  assert.equal(Save.loadBestRun({slot:Save.RUN_SAVE_MANUAL_KEY}).obj.state.turn,0);
  assert.equal(Save.replaceRun({...Save.serializeRun(g),savedAt:12}).where,'memory');
  assert.equal(Save.loadRun().savedAt,12);
  globalThis.localStorage=local;
  assert.equal(Save.saveRun(g).where,'local');
  assert.equal(session.getItem(Save.RUN_SAVE_KEY),null);
  assert.equal(Save.loadRun().state.turn,2);
  assert.equal(Save.loadBestRun({tutorial:true,slot:Save.RUN_SAVE_KEY}),null);
});

test('回合中断不能存半局，重复推进不重复掷骰，重载后重现第一次掷骰',async()=>{
  reset();
  const g=make();
  Save.saveRun(g);
  g.onForceSave=()=>Save.saveRun(g);
  let release;
  const firstRoll=new Promise(resolve=>g.ui.showDice=d=>{resolve(d);return new Promise((_,reject)=>{release=reject;});});
  const pending=g.playTurn();
  const d=await firstRoll;
  await g.playTurn();
  assert.equal(g.s.turn,1);
  assert.equal(g.onForceSave().reason,'pending-turn');
  assert.equal(Save.loadRun().state.turn,0);
  release(new Error('interrupted'));
  await assert.rejects(pending,/interrupted/);
  await assert.rejects(g.playTurn(),/恢复/);
  assert.equal(g.onForceSave().ok,false);
  const retry=make(92);
  retry.s=Save.deserializeRun(Save.loadRun(),retry.cfg).state;
  retry.rehydrate();
  let writes=0;
  retry.ui.showDice=value=>assert.equal(value,d);
  retry.onSavePoint=()=>{writes++;Save.saveRun(retry);};
  await retry.playTurn();
  assert.equal(writes,1);
  assert.equal(Save.loadRun().state.turn,1);
});

async function trace(school,seed,mp=false,restores=[]) {
  reset();
  const history=[];
  const rolls=[];
  let restored=0;
  let g;
  if (mp) g=startGame({schoolId:school,seed,autoAnswer:true}).game;
  else {
    g=new Game(normalizeConfig(structuredClone(RAW_CONFIG)),createUiAdapter({autoAnswer:true}),createRunRandom(seed));
    g.start(school);
  }
  const listen=()=>{
    const battle=g.ui.runBattle;
    g.ui.runBattle=async session=>{
      const out=await battle(session);
      rolls.push(JSON.parse(JSON.stringify([out.style,out.dice,out.score,out.oppScore,out.result,out.receipt])));
      return out;
    };
    g.ui.showDice=d=>rolls.push(d);
  };
  listen();
  for(let i=0;i<65 && !g.s.over;i++) {
    if(mp) for(let j=0;j<i;j++) Math.random();
    await g.playTurn();
    const {s}=g;
    const snap=Save.serializeRun(g).state;
    history.push(JSON.parse(JSON.stringify({
      turn:s.turn,route:s.routeIndex,phase:s.phase,inspiration:s.inspiration,attrs:s.attrs,
      talents:[snap.active,snap.passive,s.talentLevels],battle:s.battle,rewards:s.schoolState.settledBattleIds,
      rolls:rolls.splice(0),random:snap.randomState,over:s.over,reason:s.endReason
    })));
    if(!s.over && restores.includes(s.turn)) {
      assert.equal(saveCurrentRun(g).where,'local');
      const load=resumeGame({autoAnswer:true});
      assert.equal(load.ok,true,load.error);
      restored++;
      g=load.game;
      listen();
    }
  }
  assert.equal(restored,restores.length,'计划内的每次读档均需执行');
  return history;
}

// 同时保留短局和长局。读档穿过阶段门，检查账单、流派奖励与随机序列。
for(const {id} of RAW_CONFIG.schools) for (const [seed,restores] of [
  [301,[1,2,3,4,5,6,7,8,9,10]],
  [7,[1,5,10,15,20,25,30,35,40,45]]
]) test('双端逐回合一致，含十次读档 '+id+' 种子 '+seed,async()=>{
  const web=await trace(id,seed);
  const mp=await trace(id,seed,true);
  const resume=await trace(id,seed,true,restores);
  assert.ok(web.at(-1).turn>=restores.at(-1) && web.some(t=>t.rewards.length));
  assert.equal(web.at(-1).over,true);
  for (const [i,step] of web.entries()) {
    assert.equal(new Set(step.rewards).size,step.rewards.length,id+' 重复发奖 '+i);
    assert.deepEqual(mp[i],step,id+' 双端回合 '+i);
    assert.deepEqual(resume[i],step,id+' 续玩回合 '+i);
  }
  assert.equal(mp.length,web.length);
  assert.equal(resume.length,web.length);
});
