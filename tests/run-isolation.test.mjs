import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as Engine from '../js/engine/game.js';
import {normalizeConfig} from '../js/engine/config.js';
import {saveRun,loadRun,deserializeRun,RUN_SAVE_KEY,RUN_SAVE_MANUAL_KEY,RUN_SAVE_TUTORIAL_KEY} from '../js/engine/save.js';

const { Game, Reincarnate } = Engine;
const cfg=normalizeConfig(JSON.parse(readFileSync(new URL('../feihua-content.json',import.meta.url),'utf8')));
const ui=new Proxy({}, {get:()=>()=>{}});
const items=new Map();
let blocked=false;
globalThis.localStorage={
  getItem:k=>items.get(k)??null,
  setItem(k,v){ if(blocked && k===RUN_SAVE_KEY) throw new Error('full'); items.set(k,String(v)); },
  removeItem:k=>items.delete(k)
};
function start(tutorial=false, school='bowen') {
  const g=new Game(cfg, ui, ()=>.81);
  g.start(school,{tutorial});
  return g;
}
async function pend() {
  items.clear();blocked=false;Reincarnate.reset();
  const g=start();
  await g.grantTalent(cfg.talentById.get('T034'),{silent:true});
  g.s.inspiration=54;
  g._maybePendReincarnate();
  assert.equal(Reincarnate.peek().talentId,'T034');
  return structuredClone(Reincarnate.peek());
}

test('教学开局、升级、读档、天象、论战和结算均不修改正式记录或火种',async()=>{
  const flame=await pend();
  items.set(RUN_SAVE_KEY,'formal auto');
  items.set(RUN_SAVE_MANUAL_KEY,'formal manual');
  const before=new Map(items);
  const g=start(true);
  assert(!g.s.passive.some(t=>t.id==='T034'));
  assert.deepEqual(Reincarnate.peek(),flame);
  assert(g.upgradeTalent('T004').ok);
  g.createSession({npc:g.pickNpc(false)});
  await g.doSky({});
  saveRun(g,RUN_SAVE_MANUAL_KEY);
  const parsed=deserializeRun(loadRun(RUN_SAVE_TUTORIAL_KEY),cfg);
  assert.equal(parsed.ok,true);
  const continued=new Game(cfg,ui,()=>.81);
  continued.s=parsed.state;
  continued.rehydrate();
  assert.equal(continued.s.tutorial,true);
  await continued.grantTalent(cfg.talentById.get('T034'),{silent:true});
  continued.s.inspiration=54;
  continued._maybePendReincarnate();
  assert.equal(Reincarnate.pend(continued,'T034'),false);
  await continued.endGame('palace');
  assert.deepEqual(Reincarnate.peek(),flame);
  items.delete(RUN_SAVE_TUTORIAL_KEY);
  assert.deepEqual(items,before);
});

test('只有正式局完整写入后才消费火种，写入失败可重试，重复存档不重复继承',async()=>{
  const flame=await pend();
  const g=start();
  assert.deepEqual(Reincarnate.peek(),flame);
  assert(g.s.passive.some(t=>t.id==='T034'));
  assert.equal(g.s.attrs.shi,5+flame.attrs.shi);
  blocked=true;
  assert.notEqual(saveRun(g).where,'local');
  assert.deepEqual(Reincarnate.peek(),flame);
  blocked=false;
  assert.equal(saveRun(g).where,'local');
  assert.equal(Reincarnate.peek(),null);
  const saved=deserializeRun(loadRun(),cfg);
  assert.equal(saved.ok,true);
  assert.deepEqual(saved.state.attrs,g.s.attrs);
  assert.equal(saved.state.passive.filter(t=>t.id==='T034').length,1);
  saveRun(g);
  assert.equal(start().s.attrs.shi,5);
});

test('旧局延迟落盘不清除新火种',async()=>{
  const flame=await pend();
  const g=start();
  const newer={...flame,ts:flame.ts+1};
  Reincarnate._write(newer);
  saveRun(g);
  assert.deepEqual(Reincarnate.peek(),newer);
});

test('择派预览与空行囊开局一致，教学不预览传灯，初授文心只计算一次',async()=>{
  const flame=await pend();
  for (const school of cfg.schools) {
    for (const tutorial of [true,false]) {
      const preview=Engine.schoolStartPreview(cfg,school,{tutorial});
      const g=start(tutorial,school.id);
      assert.deepEqual(preview.attrs,g.s.attrs);
      assert.equal(preview.attrs[school.attr],11+(tutorial?0:flame.attrs[school.attr]));
      assert.equal(!!preview.flame,!tutorial);
    }
  }
  assert.deepEqual(Reincarnate.peek(),flame);
});
