import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';
import {gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {serializeRun} from '../js/engine/save.js';

const g=new Game(gameRules(),{onState(){},toast(){},floatAttrs(){},floatInspiration(){}},createRunRandom(44));
g.start('bowen');
const manual=serializeRun(g);
g.s.turn=4;
const auto=serializeRun(g);
auto.savedAt=manual.savedAt+100;
await withBrowser(visit=>visit(390,844,async (page,shot)=>{
  assert.match(await page.innerText('[data-main-continue]'),/自动存档.*4 回合/);
  await page.click('[data-main-continue]');
  await page.click('#menuBtn');
  assert.match(await page.innerText('[data-load]'),/自动档.*4回合/);
  assert.match(await page.innerText('[data-load-other]'),/手动档.*0回合/);
  await shot('checkpoints');
  await page.click('[data-load-other]');
  await page.click('#menuBtn');
  await page.click('[data-save]');
  const [latest,old] = await page.evaluate(()=>['feihua_run_save','feihua_run_save_manual'].map(k=>JSON.parse(localStorage.getItem(k))));
  assert.equal(latest.state.turn,4);
  assert.equal(old.state.turn,0);
  assert.deepEqual(old.state.randomState,manual.state.randomState);
  await page.reload();
  assert.match(await page.innerText('[data-main-continue]'),/手动存档.*0 回合/);
  console.log('pass separate automatic/manual slots and latest resume');
},{prepare:page=>page.addInitScript(({auto,manual})=>{
  if (localStorage.getItem('feihua_run_save')) return;
  localStorage.setItem('feihua_run_save',JSON.stringify(auto));
  localStorage.setItem('feihua_run_save_manual',JSON.stringify(manual));
},{auto,manual})}));
