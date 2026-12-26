import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/engine/game.js';
import { gameRules } from './rules-fixture.mjs';
import { canInvitePractice, createPracticeSession } from '../js/engine/battle-practice.js';
import { serializeRun, deserializeRun } from '../js/engine/save.js';

const ui = new Proxy({},{get:()=>()=>{}});
test('演练只使用私有状态和独立随机序列，三派均可用',()=>{
  for(const id of ['bowen','qishi','cizong_bi']){
    let calls=0;
    const g=new Game(gameRules(),ui,()=>{calls++;return .35;});
    g.start(id,{tutorial:true});
    const data=structuredClone(g.s);
    const before=calls;
    for(const st of ['shi','ci']){
      const sess=createPracticeSession(g);
      assert.equal(sess.npc.id,'zhou_xiaoman');
      assert.equal(sess.intentLocked.style,'shi');
      const d=sess.dice;
      d.begin(st,sess.manners[0]);
      assert.deepEqual(d.first(0).raw,[5]);
      assert.deepEqual(d.append(1).raw,[5,1]);
      const out=d.finish(2);
      assert.equal(out.receipt.spent,st==='shi'?5:4);
      assert.equal(out.mech.wea.hit,st==='ci');
    }
    assert.equal(calls,before);
    assert.deepEqual(g.s,data);
  }
});

test('仅第三回合无首战时可邀请，跳过、已练、读档、自然首战、正式局均不重弹',()=>{
  const g=new Game(gameRules(),ui,()=>.25);
  g.start('bowen',{tutorial:true});
  g.s.turn=2;assert.equal(canInvitePractice(g),false);
  g.s.turn=3;assert.equal(canInvitePractice(g),true);
  g.s.tutorialState.practiceOffered=true;
  assert.equal(canInvitePractice(g),false);
  const restored=deserializeRun(serializeRun(g),g.cfg);
  assert.equal(restored.ok,true);
  g.s=restored.state;assert.equal(canInvitePractice(g),false);
  g.s.tutorialState.practiceOffered=false;
  g.s.tutorialState.firstBattleSeen=true;assert.equal(canInvitePractice(g),false);
  g.s.tutorialState.firstBattleSeen=false;
  g.s.battle.draw=1;assert.equal(canInvitePractice(g),false);
  g.s.battle.draw=0;
  g.s.turn=4;assert.equal(canInvitePractice(g),false);
  g.s.turn=3;g.s.tutorial=false;
  assert.equal(canInvitePractice(g),false);
  assert.equal(createPracticeSession(g),null);
});
