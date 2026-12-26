import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from './dom-fixture.mjs';
import { Game } from '../js/engine/game.js';
import { gameRules } from './rules-fixture.mjs';

const dom = new JSDOM('<!DOCTYPE html><html data-quality="low"><body><button id="soundToggle"></button><div id="battleStage"></div></body></html>',
  { url:'http://localhost/', pretendToBeVisual:true });
globalThis.window = dom.window;
globalThis.document = window.document;
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
window.matchMedia = () => ({matches:true});
const {BattleStage} = await import('../js/ui/battle.js');
const tick = () => new Promise(resolve=>setTimeout(resolve,0));

for(const opponent of ['康尔玉','周小满'])test(opponent+' 遭遇时题目已可见，确认后才能选文体，完成后恢复音量按钮',async()=>{
  const cfg=gameRules();
  const game=new Game(cfg,new Proxy({},{get:()=>()=>{}}),()=>.25);
  game.start('bowen',{tutorial:true});
  const npc=opponent==='周小满' ? cfg.npcs[0].npcs[0] :
    {name:'康尔玉',title:'主考官',style:'shi',attrs:{shi:8,ci:8,lian:5,bi:5,xue:5,si:5}};
  const session=game.createSession({npc,topic:'临江仙'});
  session.practice=true;
  const el=document.getElementById('battleStage');
  const audio=document.getElementById('soundToggle');
  const wait=new BattleStage(el,cfg).run(session);
  assert.equal(el.dataset.phase,'meet');
  assert.equal(el.querySelector('#btTopic').textContent,'临江仙');
  assert.ok(el.querySelector('.bt-brief').textContent.includes(opponent));
  assert.ok(el.contains(audio));
  if(npc.mech){
    assert.match(el.querySelector('.bt-advice').textContent,/声律未稳.*词/);
    assert.match(el.querySelector('.bt-info').textContent,/诗兴初发/);
  }
  await tick();
  assert.equal(el.querySelector('[data-s]'),null);
  const press=async selector=>{
    const target=el.querySelector(selector);
    assert.ok(target,selector);
    target.click();
    await tick();
  };
  await press('.meet-confirm');
  assert.equal(el.dataset.phase,'style');
  assert.equal(el.querySelector('.meet-confirm'),null);
  await press('[data-s="ci"]');
  await press('[data-m="wanyue"]');
  await press('#btRoll');
  await press('#btConfirm');
  assert.equal(el.dataset.phase,'verdict');
  assert.match(el.querySelector('.bt-review').textContent,/原骰/);
  await press('#btClose');
  const out=await wait;
  assert.equal(out.receipt.style,'ci');
  assert.equal(audio.parentElement,document.body);
  assert.equal(el.children.length,0);
});
test.after(()=>dom.window.close());
