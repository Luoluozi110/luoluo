import test from 'node:test';
import assert from 'node:assert/strict';
import {gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {LIAN_THRESHOLD,pickNpcStyle,pickIntentionStyle} from '../js/engine/rules.js';

test('联力 7 与 8 的边界在文体偏好、强制禁用和自动期望中一致',()=>{
  assert.equal(LIAN_THRESHOLD,8);
  const npc={shi:1,ci:1,xue:4,si:4,bi:4};
  const intent={bottom:.5,signatureBias:{style:'lian'}};
  for(const value of [7,8,12,80]){
    const attrs={...npc,lian:value};
    assert.equal(pickNpcStyle(attrs)==='lian',value>=8);
    assert.equal(pickIntentionStyle(attrs,intent,1)==='lian',value>=8);
    assert.notEqual(pickNpcStyle(attrs,false),'lian');
  }
  assert.equal(pickNpcStyle({...npc,lian:7},true),'lian');
});

test('同一名擅长联体的对手在玩家未解锁时不锁联，双方解锁后可锁联',()=>{
  const cfg=gameRules();
  const game=new Game(cfg,{onState(){},toast(){},floatAttrs(){}},()=>.25);
  game.start('bowen',{tutorial:true});
  const npc=structuredClone(cfg.npcs[0].npcs[0]);
  Object.assign(npc.attrs,{lian:35,shi:1,ci:1});
  game.s.attrs.lian=7;
  assert.equal(game.lianUnlocked,false);
  assert.notEqual(game.createSession({npc}).intentLocked.style,'lian');
  game.s.attrs.lian=8;
  assert.equal(game.createSession({npc}).intentLocked.style,'lian');
});
