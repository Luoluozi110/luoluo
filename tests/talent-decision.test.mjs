import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game,PASSIVE_MAX} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {saveRun,serializeRun,deserializeRun} from '../js/engine/save.js';
import {runRecap} from '../js/engine/run-recap.js';
import {gameRules,repoRoot} from './rules-fixture.mjs';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const {projectSummary}=await import(new URL('feihuaqi-miniprogram/utils/engine-runtime.js',repoRoot));

function setup(seed=1,school='bowen'){
  const ui=createUiAdapter({autoAnswer:true});
  const g=new Game(gameRules(),ui,createRunRandom(seed));
  g.start(school,{tutorial:true});
  g.s.turn=6;
  const a=g.ensureAbilityState();
  a.insight=8;
  a.strategy.charges=2;
  a.manuscript.pages=3;
  return g;
}
const held=g=>[...g.s.passive,...g.s.active].map(t=>t.id);
const invalid=[null,undefined,-1,1.5,false,'',99,NaN];
function limitTo(g,n){
  const owned=held(g);
  const candidates=g.cfg.talents.filter(t=>!owned.includes(t.id)&&!t.acquire&&!t.source&&t.kind==='passive'&&t.effect?.type!=='reincarnate');
  assert.ok(candidates.length>=n);
  g.cfg.talents=candidates.slice(0,n);
}

test('问心预览不动随机数，空池不能收费，池中只剩一两枚时显示实数',async()=>{
  for(const n of [0,1,2,3]){
    const g=setup();
    limitTo(g,n);
    const rng=g.rand.snapshot();
    assert.equal(g.talentConversionStatus().candidateCount,n);
    assert.equal(g.talentConversionStatus().available,n>0);
    assert.deepEqual(g.rand.snapshot(),rng);
    assert.equal(g.s.schoolState.talentConversion,undefined);
    let shown=0;
    g.ui.chooseScenicTalent=async (list,meta)=>{
      shown++;
      assert.equal(list.length,n);
      assert.match(meta.title,new RegExp(n+' 枚'));
      assert.match(meta.costText,/8 心得.*放弃也不退还/);
      return 0;
    };
    g.rand=()=>0;
    const result=await g.attemptSchoolTalentConversion();
    assert.equal(result.ok,n>0);
    assert.equal(shown,n?1:0);
    assert.equal(g.s.abilityState.insight,n?0:8);
    assert.equal(g.talentConversionStatus().record.attempts,n?1:0);
    if(n){
      assert.equal(result.receipt.offered,n);
      assert.equal(result.receipt.result,'take');
      assert.ok(held(g).includes(result.talent.id));
    }
  }
});

test('三派投入按实际资源落账。未出现候选后允许下阶段再试，存读档与双端结局显示一致',async()=>{
  for(const [school,key,cost] of [['bowen','心得',8],['qishi','构思',2],['cizong_bi','稿页',3]]){
    const g=setup(0,school);
    g.ui.chooseScenicTalent=async()=>-1;
    const once=await g.attemptSchoolTalentConversion();
    assert.equal(once.receipt.result,'miss');
    assert.equal(once.receipt.offered,0);
    assert.equal(g.talentConversionStatus().amount,0);
    assert.ok(once.line.includes(cost+' '+key));
    assert.equal((await g.attemptSchoolTalentConversion()).ok,false);
    g.s.phase='xiucai';
    const a=g.s.abilityState;
    a.insight=8;a.strategy.charges=2;a.manuscript.pages=3;
    const again=await g.attemptSchoolTalentConversion();
    assert.equal(again.receipt.attempt,2);
    assert.equal(again.receipt.cost,cost);
    assert.equal(g.talentConversionStatus().available,false);
    const obj=serializeRun(g);
    const loaded=deserializeRun(obj,g.cfg);
    assert.ok(loaded.ok,loaded.error);
    const recap=runRecap(loaded.state);
    assert.deepEqual(recap.inquiries,[once.line,again.line]);
    assert.equal(recap.play,null);
    assert.deepEqual(projectSummary({recap}).inquiries,recap.inquiries);
  }
});

test('选择与替换期间拒绝其他写盘和连点，结束只保存一次。中途读旧档会抽到相同候选',async()=>{
  const g=setup();
  let answer,offer,reported,commits=0;
  const pending=new Promise(r=>answer=r);
  const original=serializeRun(g);
  g.ui.chooseScenicTalent=async list=>{offer=list.map(t=>t.id);return pending;};
  g.onForceSave=()=>{commits++;reported=serializeRun(g);assert.equal(g.turnInProgress,false);};
  g.ui.showTalentGain=async()=>assert.equal(saveRun(g).reason,'pending-turn');
  const choice=g.attemptSchoolTalentConversion();
  assert.equal(g.turnInProgress,true);
  assert.equal(saveRun(g).reason,'pending-turn');
  assert.equal(commits,0);
  assert.equal((await g.attemptSchoolTalentConversion()).ok,false);
  assert.equal(g.s.schoolState.talentConversion.attempts,1);
  const resumed=setup();
  resumed.s=deserializeRun(original,resumed.cfg).state;
  resumed.rand.restore(resumed.s.randomState);
  assert.equal(resumed.talentConversionStatus().amount,8);
  resumed.ui.chooseScenicTalent=async list=>{assert.deepEqual(list.map(t=>t.id),offer);return 1;};
  const receipt=await resumed.attemptSchoolTalentConversion();
  answer(1);
  const r=await choice;
  assert.equal(commits,1);
  assert.equal(reported.state.abilityState.insight,0);
  assert.equal(reported.state.schoolState.talentConversion.receipts[0].name,r.talent.name);
  assert.deepEqual(r.receipt,receipt.receipt);
  assert.deepEqual(g.rand.snapshot(),resumed.rand.snapshot());
  assert.equal(held(g).filter(id=>id===offer[1]).length,1);
});

test('问心明确放弃与意外中断分开处理，意外中断不能覆盖上次进度',async()=>{
  for(const pick of invalid){
    const g=setup(),before=held(g);
    g.ui.chooseScenicTalent=async()=>pick;
    const r=await g.attemptSchoolTalentConversion();
    assert.equal(r.receipt.result,'pass');
    assert.equal(g.talentConversionStatus().amount,0);
    assert.deepEqual(held(g),before);
  }
  const g=setup();
  g.ui.chooseScenicTalent=async()=>{throw Error('退出选择');};
  await assert.rejects(g.attemptSchoolTalentConversion(),/退出选择/);
  assert.equal(saveRun(g).reason,'pending-turn');
  assert.equal(g.turnInterrupted,true);
});

test('战后拒绝、越界或没有答复不会自动收下第一枚，也不会清零保底',async()=>{
  for(const pick of [...invalid,0,1]){
    const g=setup(4,'qishi'), before=held(g);
    const npc=g.cfg.npcs[0].npcs[0];
    g.s.schoolState.winsSinceTalentDrop=2;
    const session=g.createSession({npc});
    session.dice.begin('ci',session.manners[0]);
    session.dice.first(0);
    const out=session.dice.finish(1);
    out.result='win';
    let offered;
    g.ui.chooseScenicTalent=async(list,meta)=>{
      offered=list.map(t=>t.id);
      assert.match(meta.costText,/不耗灵感/);
      return pick;
    };
    await g.settleBattle(session,out);
    assert.equal(offered.length,2);
    if(pick===0||pick===1){
      assert.ok(held(g).includes(offered[pick]));
      assert.equal(g.s.schoolState.winsSinceTalentDrop,0);
      assert.equal(g.s.schoolState.qishiTalentDropObtained,true);
    }else{
      assert.deepEqual(held(g),before);
      assert.equal(g.s.schoolState.winsSinceTalentDrop,3);
      assert.ok(!g.s.schoolState.qishiTalentDropObtained);
    }
  }
});

test('名胜未选不收费，已满时只替换有效位置，问心放弃替换计为未收取',async()=>{
  for(const pick of [...invalid,-2]){
    const g=setup();
    g.ui.askScenic=async()=>true;
    g.ui.chooseScenicTalent=async()=>pick;
    const before=held(g),cost=g.s.inspiration;
    await g.doScenic({name:'测试名胜'});
    assert.equal(g.s.inspiration,cost);
    assert.deepEqual(held(g),before);
    g.s.passive=Array.from({length:PASSIVE_MAX},(_,i)=>({id:'existing'+i,name:'原文心',kind:'passive',effect:{}}));
    limitTo(g,1);
    const full=held(g);
    g.ui.showTalentGain=async(t,meta)=>assert.equal(meta.replace,true);
    g.ui.askReplaceTalent=async()=>{
      assert.equal(saveRun(g).reason,'pending-turn');
      return pick;
    };
    g.ui.chooseScenicTalent=async()=>0;
    g.rand=()=>0;
    const r=await g.attemptSchoolTalentConversion();
    assert.equal(r.receipt.result,'pass');
    assert.deepEqual(held(g),full);
  }
});
