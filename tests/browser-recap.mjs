import {withBrowser,matrix,checkPrimary} from './browser-host.mjs';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {serializeRun} from '../js/engine/save.js';
import assert from 'node:assert/strict';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const cfg=gameRules();
const g=new Game(cfg,createUiAdapter({autoAnswer:true}),createRunRandom(9));
g.start('bowen',{name:'长名号与偏僻字霁月江枫树'});
g.s.turn=11;
for (const choice of ['E006','E012']) await g.applyEventChoice(cfg.events.find(e=>e.id===choice),0);
g.consumeNarrativeEchoes();
const opponent=cfg.npcs[0].npcs.find(n=>n.name==='周小满') || cfg.npcs[0].npcs[0];
const s=g.createSession({npc:opponent});
s.dice.begin('ci',s.manners[0]);
s.dice.first(0);
s.dice.append(1);
const out=s.dice.finish(2);
await g.settleBattle(s,out);
g.ensureAbilityState().insight=8;
const inquiry=await g.attemptSchoolTalentConversion();
assert.ok(inquiry.ok);
g.s.inspiration=0;
const save=serializeRun(g);
await withBrowser(visit=>matrix(visit,async(page,shot)=>{
  await page.evaluate(obj=>localStorage.setItem('feihua_run_save',JSON.stringify(obj)),save);
  await page.reload();
  await page.click('[data-main-continue]');
  await page.click('#rollBtn');
  await page.click('.unlock-overlay [data-ok]');
  await page.locator('.run-recap').waitFor();
  await page.waitForTimeout(1100);
  assert.equal(await page.innerText('.run-recap .recap-inquiry'),inquiry.line);
  assert.equal(await page.locator('#menuBtn:visible').count(),0);
  assert.equal(await page.locator('.dim-grid .dim-row').count(),6);
  assert.ok((await page.innerText('.run-recap')).includes(out.receipt.explanation));
  assert.ok((await page.innerText('.run-recap')).includes('追加耗费 '+out.receipt.spent+' 灵感'));
  assert.equal(await page.locator('.end-scroll .story-seal').count(),2);
  for (const sel of ['.result-body','.result-actions','.result-wrap','.grade-scroll']){
    assert(await page.locator(sel).evaluate(e=>e.scrollWidth<=e.clientWidth+1),sel+' 溢出');
  }
  assert(await page.locator('.result-actions .btn').evaluateAll(buttons=>buttons.every(el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return height>=43.9 && x>=0 && x+width<=innerWidth && y+height<=innerHeight &&
      el.contains(document.elementFromPoint(x+width/2,y+height/2));
  })),'结算按钮应可直接点击');
  await checkPrimary(page.locator('[data-switch-school]'));
  await shot('recap');
  await page.locator('.result-growth summary').click();
  assert.match(await page.innerText('.crossrun-feedback >> nth=0'),/造诣|熟练度/);
  await page.click('[data-switch-school]');
  await page.locator('[data-school-confirm]').waitFor();
  assert.notEqual(await page.getAttribute('.school-card[aria-pressed=true]','data-id'),'bowen');
}));
