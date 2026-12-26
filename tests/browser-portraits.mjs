import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';
import {statSync} from 'node:fs';

await withBrowser(visit=>visit(390,844,async(page,shot)=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [id,style] of [['chen_yanqiu','shi'],['wang_shilang','ci'],['zhou_xiaoman','ci']]){
    for(const phase of ['ready','countered']){
      const rel='../assets/portraits/'+id.replaceAll('_','-')+'-'+phase+'.webp';
      assert(statSync(new URL(rel,import.meta.url)).size<102400);
    }
    await page.evaluate(async id=>{
      document.getElementById('schoolScreen').classList.remove('on');
      document.documentElement.dataset.quality='high';
      const {loadConfig}=await import('/js/engine/config.js');
      const {Game}=await import('/js/engine/game.js');
      const {npcFromPick}=await import('/js/engine/npc-selection.js');
      const {BattleStage}=await import('/js/ui/battle.js');
      const cfg=await loadConfig();
      const g=new Game(cfg,new Proxy({},{get:()=>()=>{}}),()=>.24);
      g.start('bowen',{tutorial:true});
      const group=cfg.npcs.find(t=>t.npcs?.some(n=>n.id===id));
      const npc=npcFromPick(group,group.npcs.find(n=>n.id===id));
      const session=g.createSession({npc,isPalace:id==='wang_shilang',topic:'雨后初晴',theme:'shanshui'});
      window.finished=new BattleStage(document.getElementById('battleStage'),cfg).run(session);
    },id);
    const check=async state=>{
      const img=page.locator('.bt-figure img');
      await img.evaluate(el=>el.decode());
      assert.match(await img.getAttribute('src'),new RegExp(id.replaceAll('_','-')+'-'+state));
      assert.equal(await img.evaluate(el=>el.naturalWidth),512);
      await page.waitForTimeout(450);
      await shot(id+'-'+state);
    };
    await page.waitForTimeout(id==='chen_yanqiu' ? 1400 : 350);
    await check('ready');
    assert.doesNotMatch(await page.innerText('.bt-advice'),/选bi/);
    for(const selector of ['.meet-confirm','[data-s='+style+']','[data-m=wanyue]','#btRoll','#btConfirm'])await page.click(selector);
    await page.waitForSelector('#btClose');
    await check('countered');
    await page.click('#btClose');
    assert.equal(await page.evaluate(async()=>!!(await window.finished).mech.wea.hit),true);
  }
  console.log('三位对手应战与破招立绘均已加载，六张资源尺寸达标');
}));
