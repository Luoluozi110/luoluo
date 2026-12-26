import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../js/engine/game.js';
import {intentHint} from '../js/engine/mech-hints.js';
import {gameRules, repoRoot} from './rules-fixture.mjs';
const {Game: MiniGame} = await import(new URL('feihuaqi-miniprogram/engine/game.js',repoRoot));
const {buildConfig} = await import(new URL('feihuaqi-miniprogram/utils/engine-runtime.js', repoRoot));
const cfg = gameRules();
const ui = new Proxy({}, {get: () => () => {}});
const ability = (id,effect,cost=0) => ({id,name:id,cost,effect});

async function setup(Engine=Game, opts={}) {
  const g = new Engine(Engine === Game ? gameRules() : buildConfig(),ui,()=>0);
  await g.start(opts.school || 'bowen',{name:'试笔',tutorial:true});
  g.s.inspiration = opts.inspiration ?? 12;
  g.s.active = opts.active || [];
  g.s.passive = opts.passive || [];
  if (opts.polish) g.s.abilityState.manuscript.polish = opts.polish;
  if (opts.max != null) g.cfg.inspiration.maxExtraDice = opts.max;
  const session = g.createSession({npc:g.cfg.npcs[0].npcs[0]});
  const rolls = [...(opts.rolls || [5,1,6,4])];
  let calls=0;
  g.d6=()=>{calls++;return rolls.shift() || 2;};
  for (const id of opts.use || []) assert.ok(session.useActive(id));
  const d=session.dice;
  assert.equal(d.begin('bad',session.manners[0]),null);
  assert.equal(d.begin('shi','bad'),null);
  assert.equal(d.begin(opts.style || 'shi',session.manners[0]).revision,0);
  return {g,session,d,calls:()=>calls};
}

for(const [style,pct,cost,after,second] of [['shi',25,5,7,24],['ci',28,4,8,32]]) {
  test(style+' 的首骰、追加与收笔在双端逐项一致',async()=>{
    const records=[];
    for(const Engine of [Game,MiniGame]){
      const {g,session,d,calls}=await setup(Engine,{style});
      assert.equal(d.append(0),null);
      assert.equal(d.finish(0),null);
      const first=d.first(0);
      const before=JSON.stringify(g.s);
      assert.deepEqual([first.raw,first.pct,first.cost,first.after],[[5],pct,cost,after]);
      assert.equal(d.first(0),null);
      assert.equal(d.begin('ci',session.manners[0]),null);
      assert.equal(d.append(0),null);
      for(let i=0;i<20;i++)assert.deepEqual(d.view(),first);
      assert.equal(JSON.stringify(g.s),before);
      assert.equal(calls(),1);
      assert.doesNotMatch(JSON.stringify(first),/npcStyle|oppCalc|npcDice|intentLocked|胜率/);
      first.raw.push(6);
      first.history[0].rolls[0]=1;
      const extra=d.append(1);
      assert.deepEqual([extra.pips,extra.pct,extra.extraPct,extra.left],[[5,1],second,6,after]);
      assert.equal(extra.history[0].rolls[0],5);
      assert.equal(d.append(1),null);
      assert.equal(d.finish(1),null);
      assert.equal(g.s.inspiration,after);
      assert.equal(calls(),2);
      const outcome=d.finish(2);
      assert.equal(d.finish(2),outcome);
      assert.equal(d.append(2),null);
      assert.equal(calls(),3);
      assert.equal(outcome.receipt.pct,Math.round(outcome.selfCalc.breakdown.dicePct*100));
      assert.equal(outcome.receipt.spent,cost);
      assert.equal(outcome.receipt.self,outcome.selfCalc.total);
      if(style==='ci')assert.match(outcome.receipt.explanation,/诗兴初发.*未生效/);
      await Promise.all([g.settleBattle(session,outcome),g.settleBattle(session,outcome)]);
      assert.equal(g.s.schoolState.battleSeq,1);
      records.push({extra,receipt:outcome.receipt,actual:session.resourceReceipt,
        balance:g.s.inspiration,attrs:g.s.attrs,pos:g.s.pos,phase:g.s.phase,battle:g.s.battle});
    }
    assert.deepEqual(records[0],records[1]);
  });
}

test('余额不足、扣费失败、配置零上限、离开旧对局都不得额外掷骰',async()=>{
  for(const opts of [{inspiration:3},{max:0},{},{leave:true}]){
    const {d,session,g,calls}=await setup(Game,opts);
    d.first(0);
    if(opts.leave)g.s={...g.s};
    else if(!Object.keys(opts).length)session.spendExtraDice=()=>false;
    else assert.ok(d.view().reason);
    assert.equal(d.append(1),null);
    assert.equal(calls(),1);
    assert.equal(g.s.inspiration,opts.inspiration??12);
  }
});

test('固定骰、保底禁追、润色、自动连掷共用报价',async()=>{
  for(const effect of [{type:'fixed_dice',value:28},{type:'dice_transform',mode:'first_floor',floor:4}]){
    const {d}=await setup(Game,{rolls:[1],active:[ability('A',effect)],use:['A']});
    const first=d.first(0);
    assert.equal(first.canExtra,false);
    assert.equal(d.append(1),null);
    const out=d.finish(1);
    if(effect.type==='fixed_dice')assert.deepEqual([first.fixed,first.pct,out.selfCalc.diceScore],[28,null,28]);
    else assert.deepEqual([first.pips,out.dicePips],[[4],[4]]);
  }
  const {d,session,g}=await setup(Game,{polish:1,active:[ability('A',{type:'extra_dice_chain'})],use:['A']});
  const q=d.first(0);
  assert.ok(q.cost<5);
  const a=d.append(1);
  assert.deepEqual(a.raw,[5,1,6]);
  assert.equal(a.history[1].cost,q.cost);
  assert.equal(a.canExtra,false);
  assert.equal(d.append(2),null);
  assert.equal(session.paidExtraDice,1);
  assert.equal(session.usedPolish,true);
  const out=d.finish(2);
  await g.settleBattle(session,out);
  assert.equal(g.s.abilityState.manuscript.polish,0);
});

test('先变形再计分，极化只可发动一次，门派和文心加点也进入预览',async()=>{
  const active=[ability('极化',{type:'dice_transform',mode:'polarize'},1)];
  const passive=[ability('加点',{type:'dice_plus',value:1}),ability('低骰',{type:'dice_transform',mode:'low_lift',threshold:2,value:2})];
  const {d,g}=await setup(Game,{school:'cizong_bi',active,passive,rolls:[2,3]});
  assert.deepEqual(d.first(0).pips,[4]);
  assert.equal(d.polarize(1),null);
  assert.ok(d.append(1).polarize);
  const q=d.polarize(2);
  assert.deepEqual(q.pips,[6,1]);
  assert.equal(d.polarize(2),null);
  assert.equal(d.polarize(3),null);
  assert.equal(g.s.inspiration,6);
  const result=d.finish(3);
  assert.equal(q.pct,Math.round(result.selfCalc.breakdown.dicePct*100));
  assert.deepEqual(q.pips,result.dicePips);
  assert.equal(result.receipt.moves[2].cost,1);
});

test('未披露的文体和文风不会混入公开提示',()=>{
  const npc=cfg.npcs[0].npcs[0];
  const hidden=intentHint(npc,{style:'ci',manner:'secret',styleDisclosed:false,mannerDisclosed:false},
    {styleNames:{ci:'词',shi:'诗'},mannerNames:{secret:'未揭文风'}});
  assert.ok(!hidden.some(h=>['行藏','立意','对手打算','偏好文风'].includes(h.tag)));
  assert.doesNotMatch(JSON.stringify(hidden),/未揭文风/);
});
