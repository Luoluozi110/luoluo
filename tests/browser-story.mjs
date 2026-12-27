import {withBrowser,matrix,checkPrimary} from './browser-host.mjs';
import {gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {serializeRun} from '../js/engine/save.js';
import assert from 'node:assert/strict';

async function snapshots(variant){
  const cfg=gameRules();
  const g=new Game(cfg,{toast(){},onState(){},floatAttrs(){},floatInspiration(){}},createRunRandom(7));
  g.start('bowen',{tutorial:true});
  Object.assign(g.s,{routeIndex:71, pos:71, turn:17, phase:'xiucai',prologueSeen:true});
  g.s.plannedMoveDice=1;
  await g.applyEventChoice(cfg.events.find(e=>e.id==='E006'),variant);
  await g.applyEventChoice(cfg.events.find(e=>e.id==='E012'),1-variant);
  const stage=structuredClone(serializeRun(g));
  g.consumeNarrativeEchoes();
  const draft=g.preparePoetryChapter('outer');
  g.selectPoetryLine('outer',draft.candidates[1].id);
  Object.assign(g.s,{inspiration:0,plannedMoveDice:null,routeIndex:73,pos:73,ringId:'middle',phase:'juren'});
  return {stage,end:serializeRun(g)};
}
async function resume(page,save){
  await page.evaluate(obj=>localStorage.setItem('feihua_run_save_tutorial',JSON.stringify(obj)),save);
  await page.reload();
  await page.click('[data-main-try]');
  await page.click('#rollBtn');
}

await withBrowser(visit=>matrix(visit,async(page,shot)=>{
  const variant=[320,375,844].includes(page.viewportSize().width)?1:0;
  const {stage,end}=await snapshots(variant);
  await resume(page,stage);
  const modal=page.locator('.stage-change');
  await modal.locator('.echoes').waitFor();
  await modal.locator('.chapter-modal').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  await page.waitForTimeout(80);
  assert.equal(await modal.locator('.echo-art').count(),2);
  const stamps=variant?['留笔','添油']:['还笔','掩卷'];
  assert.deepEqual(await modal.locator('.story-seal').allTextContents(),stamps);
  const ok=modal.locator('[data-ok]');
  await checkPrimary(ok);
  const clickable=el=>{
    const r=el.getBoundingClientRect();
    const hits=[3,r.width/2,r.width-3].map(x=>document.elementFromPoint(r.x+x,r.y+r.height/2));
    if (r.height<43.9 || r.bottom>innerHeight || r.top<0 || hits.some(x=>!el.contains(x)))
      throw Error(JSON.stringify([r.toJSON(),hits.map(h=>h?.className),getComputedStyle(el).transform]));
    return true;
  };
  assert(await ok.evaluate(clickable),'翻页前进入按钮可点');
  await shot('echo');
  await modal.locator('[data-chapter-line]').nth(1).click();
  assert.equal(await modal.locator('[data-chapter-line]').nth(1).getAttribute('aria-pressed'),'true');
  assert(await ok.evaluate(clickable),'选句后进入按钮可点');
  assert(await modal.locator('.chapter-story').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await ok.click();
  await modal.waitFor({state:'detached'});
  await resume(page,end);
  await page.locator('.end-scroll').waitFor();
  await page.waitForTimeout(530);
  assert.deepEqual(await page.locator('.end-scroll .story-seal').allTextContents(),stamps);
  assert.equal(await page.locator('.end-scroll-lines p:not(.end-scroll-ending)').count()>=1,true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await shot('story-scroll');
  await page.locator('.result-dims').scrollIntoViewIfNeeded();
  assert(await page.locator('.result-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.click('[data-again2]');
  await page.locator('[data-school-confirm]').waitFor();
  assert.equal(await page.locator('.school-card').count(),3);
}));
