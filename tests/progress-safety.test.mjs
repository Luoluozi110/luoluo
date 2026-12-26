import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import * as Album from '../js/engine/album.js';
import * as Codex from '../js/engine/codex.js';
import * as Save from '../js/engine/save.js';
import {createRunRandom} from '../js/engine/run-random.js';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const items=new Map();
const local={
  getItem:k=>items.get(k)??null,
  setItem:(k,v)=>items.set(k,String(v)),
  removeItem:k=>items.delete(k)
};
globalThis.localStorage=local;
function start() {
  const cfg=gameRules();
  const g=new Game(cfg,createUiAdapter({autoAnswer:true}),createRunRandom(123));
  g.start('bowen',{loadout:cfg.album.slice(0,1)});
  return g;
}
function resume(g,raw) {
  const next=new Game(g.cfg,createUiAdapter({autoAnswer:true}));
  next.s=Save.deserializeRun(raw,next.cfg).state;
  next.rehydrate();
  return next;
}
async function battle(g) {
  const session=g.createSession({npc:g.cfg.npcs[0].npcs[0]});
  const out=await g.ui.runBattle(session);
  await g.settleBattle(session,out);
  return {session,out};
}
test('同一手动档战前重载不重复推进图鉴、名篇、战绩与流派造诣',async()=>{
  items.clear();
  const g=start();
  const manual=Save.serializeRun(g);
  const {session,out}=await battle(g);
  const after=Save.serializeRun(g);
  const old=resume(g,manual);
  const seen=Codex.loadCodex();
  const album=Album.loadStore();
  assert.ok(Object.keys(seen.foeStats).length && Object.keys(seen.foeCognition).length);
  assert.ok(Album.loadStore().receipts.find(r=>r.id===g.s.runId && r.battles===1));
  await battle(old);
  assert.deepEqual(Codex.loadCodex(),seen);
  assert.deepEqual(Album.loadStore(),album);
  assert.deepEqual(old.s.battle,g.s.battle);
  const game=resume(g,after);
  await game.settleBattle(session,out);
  assert.equal(game.s.schoolState.battleSeq,1);
  let victories=0;
  game.onVictory=old.onVictory=()=>{victories++;};
  const first=await game.endGame('jinbang');
  assert.ok(first.mastery.gained>0);
  const earned=Album.loadStore();
  assert.equal(earned.stats.games,1);
  const second=await old.endGame('jinbang');
  assert.equal(second.alreadySettled,true);
  assert.equal(second.mastery,undefined);
  assert.equal(victories,1);
  assert.deepEqual(Album.loadStore(),earned);
});

test('同一浏览器中途存储失效可导出当前图鉴，并如实标出未落盘',async t=>{
  items.clear();
  const g=start();
  globalThis.localStorage={...local,setItem(){}};
  t.after(()=>{globalThis.localStorage=local; Album.saveStore(Album.emptyStore());Codex.saveCodex(Codex.emptyCodex());});
  await battle(g);
  const summary=await g.endGame('fengbi');
  assert.equal(summary.progressTemporary,true);
  assert.equal(Album.loadStore().stats.games,1);
  const code=Album.exportCode();
  globalThis.localStorage=local;
  const loaded=Album.importCode(code);
  assert.equal(loaded.store.stats.games,1);
  assert.equal(Album.albumTemporary(),false);
  assert.equal(Codex.codexTemporary(),false);
  assert.ok(Object.keys(Codex.loadCodex().foeStats).length>0);
});

test('存档码写到中途配额不足，图鉴和原进度逐字恢复，教学档不参与导入',t=>{
  items.clear();
  const g=start();
  Save.saveRun(g);
  const code=Album.exportCode();
  g.s.turn=1;
  Save.saveRun(g);
  const store=Album.loadStore();
  store.stats.games=18;
  Album.saveStore(store);
  Codex.recordTalent('T009');
  local.setItem(Save.RUN_SAVE_TUTORIAL_KEY,'教学档原串');
  const before=new Map(items);
  globalThis.localStorage={...local,setItem(k,v){if(k!==Save.RUN_SAVE_KEY) local.setItem(k,v);}};
  t.after(()=>{globalThis.localStorage=local;});
  assert.throws(()=>Album.importCode(code),/保留导入前/);
  assert.deepEqual(items,before);
  globalThis.localStorage=local;
  Album.importCode(code);
  assert.equal(Save.loadRun().state.turn,0);
  assert.equal(local.getItem(Save.RUN_SAVE_TUTORIAL_KEY),'教学档原串');
});
