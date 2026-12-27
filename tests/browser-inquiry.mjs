// 从真正的第六回合存档进入修习。第一次候选出现后强制重载，核对资源和随机序列。
import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';
import {gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {serializeRun} from '../js/engine/save.js';

const g=new Game(gameRules(),{onState(){},toast(){},floatAttrs(){},floatInspiration(){}},createRunRandom(1));
g.start('bowen');
g.s.turn=6;
g.ensureAbilityState().insight=8;
const initial=serializeRun(g);
const candidates=g.scenicTalentCandidates(3);
assert.ok(g.rand()<g.talentConversionStatus().chance);
await withBrowser(async visit=>{
  for(const width of [320,390,844]){
    const height=width===320?740:width===390?844:390;
    await visit(width,height,async(page,shot)=>{
      const click=s=>page.locator(s).first().click();
      const progress=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('feihua_run_save')).state);
      const open=async()=>{
        await click('[data-main-continue]');await click('#abilityBtn');
        await click('[data-section=records]');
        await page.locator('[data-talent-conversion]').waitFor();
        assert.ok(await page.locator('.ability-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      };
      const choose=async()=>{
        assert.match(await page.innerText('[data-talent-conversion]'),/心得 8 → 0 .*3 枚/);
        await click('[data-talent-conversion]');
        await page.locator('.scenic-pick-modal').waitFor();
        const cards=await page.locator('.scenic-pick-card h3').allTextContents();
        assert.deepEqual(cards,candidates.map(t=>t.name));
        const state=await progress();
        assert.equal(state.abilityState.insight,8);
        assert.equal(state.schoolState.talentConversion?.attempts||0,0);
        assert.deepEqual(state.randomState,initial.state.randomState);
        await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
        const a=page.locator('.scenic-pick-actions');
        assert.ok(await a.evaluate(el=>[...el.querySelectorAll('button')].every(b=>{
          const {x,y,width,height}=b.getBoundingClientRect();
          return height>=43.9 && x>=0 && y>=0 && x+width<=innerWidth && y+height<=innerHeight &&
            b.contains(document.elementFromPoint(x+width/2,y+height/2));
        })));
        assert.equal(await page.locator('.scenic-pick-card .dianggu:visible').count(),0);
        assert.ok(await page.locator('.scenic-pick-list').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await shot('offer');
        await click('[data-pick-lore]');
        assert.equal(await page.locator('.scenic-pick-card .dianggu:visible').count(),3);
        await click('[data-pick-lore]');
        assert.deepEqual((await progress()).randomState,initial.state.randomState);
      };
      await open();await shot('inquiry');
      await choose();await page.reload();
      await open();await choose();
      if(width===320){
        await click('.scenic-pick-modal [data-cancel]');
      }else{
        await click('.scenic-pick-card[data-i="1"]');
        await click('.talent-card [data-ok]');
      }
      await page.locator('.ability-panel .recap-inquiry').waitFor();
      const after=await progress();
      const receipt=after.schoolState.talentConversion.receipts;
      assert.equal(after.abilityState.insight,0);
      assert.equal(receipt.length,1);
      assert.equal(receipt[0].result,width===320?'pass':'take');
      assert.deepEqual(after.randomState,g.rand.snapshot());
      assert.equal(await page.locator('[data-talent-conversion]').isDisabled(),true);
      await page.reload();
      await open();
      assert.match(await page.innerText('.recap-inquiry'),width===320?/未收取/:new RegExp(candidates[1].name));
      assert.equal(await page.locator('[data-talent-conversion]').isDisabled(),true);
      await shot('inquiry-receipt');
      console.log('pass',width,height,'重开保持候选与原余额，明确选择后只结算一次');
    },{prepare:page=>page.addInitScript(data=>{
      if(!localStorage.getItem('feihua_run_save'))localStorage.setItem('feihua_run_save',JSON.stringify(data));
    },initial)});
  }
});
