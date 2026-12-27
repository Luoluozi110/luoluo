import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(async visit=>{
  for (const mode of ['both','no-opening','no-tail']){
    const requests=[];
    await visit(390,844,async(page,shot)=>{
      const ready=()=>page.evaluate(async()=>{
        await document.fonts.ready;
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        await document.fonts.ready;
        return document.documentElement.classList.contains('font-web-ready');
      });
      assert.equal(await ready(),mode!=='no-opening');
      assert.deepEqual(requests,['opening']);
      await page.click('[data-main-settings]');
      await page.locator('#mainSettingsTitle').waitFor();
      await page.locator('.main-menu-modal [data-config-status]').evaluate(el=>{
        el.textContent='已用备用配置（名篇、羁绊、对手机制、文心升级、故事、支线、支线文心、支线对手）';
      });
      await ready();
      assert.deepEqual(requests,['opening']);
      await page.click('[data-setting-back]');
      await page.click('[data-main-try]');
      await page.locator('.school-card').first().waitFor();
      await ready();
      if(mode==='both')await shot('font-school');
      console.log(mode,'择派',requests.join(','));
      if(mode!=='no-opening'){
        await page.evaluate(()=>{
          const name=document.createElement('span');
          name.style.cssText='position:fixed;top:0;z-index:10000;font:20px var(--font-song)';
          name.textContent='奭鬻熹𠮷';
          document.body.appendChild(name);
        });
        assert.equal(await ready(),true);
        assert.deepEqual(requests,['opening','tail']);
        assert.equal(await page.evaluate(()=>Array.from(document.fonts).some(f=>
          f.family.includes('Wenxin Serif SC')&&f.status==='loaded')),mode==='both');
      }else assert.deepEqual(requests,['opening']);
      await page.click('.school-card[data-id="bowen"]');
      await page.locator('[data-school-confirm]').waitFor();
    },{prepare:async page=>{
      await page.route('**/*.woff2*',route=>{
        const type=route.request().url().includes('WenxinOpening')?'opening':'tail';
        requests.push(type);
        return mode==='no-'+type?route.abort():route.fallback();
      });
    }});
    console.log(mode,requests.join(' → '),'ok');
  }
});
