import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(async visit=>{
  let requests=0;
  const prepare=async page=>{
    await page.addInitScript(()=>{
      localStorage.setItem('fhq.audio.muted','1');
      localStorage.setItem('fhq.audio.score','theme');
      const stats=window.audioStats={active:0,peak:0,starts:0};
      const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
      const active=new Set();
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.loop){
          active.add(this);stats.starts++;
          stats.active=active.size;stats.peak=Math.max(stats.active,stats.peak);
          stats.duration=this.buffer.duration;
        }
        return start.apply(this,args);
      };
      AudioBufferSourceNode.prototype.stop=function(...args){
        active.delete(this);stats.active=active.size;
        return stop.apply(this,args);
      };
    });
    await page.route('**/luomo-tinghua.mp3',r=>++requests===1 ? r.fulfill({status:503,body:''}) : r.continue());
  };
  await visit(390,844,async(page,shot)=>{
    await page.click('[data-main-settings]');
    await page.waitForSelector('[data-score]');
    await page.waitForTimeout(290);
    assert.equal(requests,0);
    const slider=async (k,v)=>page.locator('[data-channel='+k+']').evaluate((el,v)=>{
      el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
    },v);
    await slider('music',0);
    await slider('sfx',42);
    await page.click('[data-setting-audio]');
    await page.waitForTimeout(120);
    assert.equal(requests,0);
    await slider('music',75);
    await page.waitForSelector('[data-retry-music]:visible');
    await shot('music-failed');
    await page.evaluate(async()=>{
      const m=await import('/js/ui/music.js');
      for(const scene of ['board','battle','palace','reading','final','result'])m.setScene(scene);
    });
    assert.equal(requests,1,'快速切场不能重试失败的请求');
    await page.click('[data-retry-music]');
    await page.waitForFunction(()=>window.audioStats.active===1);
    assert.equal(requests,2);
    await page.evaluate(async()=>{
      const m=await import('/js/ui/music.js');
      for (const scene of ['board','reading','battle','board','menu','battle','palace','final','result','idle']) m.setScene(scene);
    });
    const stats=await page.evaluate(()=>window.audioStats);
    assert.deepEqual([stats.active,stats.peak,stats.starts],[1,1,1]);
    assert(Math.abs(stats.duration-116.36)<.1);
    await shot('music-settings');
    await page.selectOption('[data-score]','adaptive');
    assert.equal(await page.evaluate(()=>audioStats.active),0);
    await page.selectOption('[data-score]','theme');
    assert.equal(await page.evaluate(()=>audioStats.active),1);
    await page.click('[data-setting-audio]');
    assert.equal(await page.evaluate(()=>audioStats.active),0);
    await page.click('[data-setting-audio]');
    const final=await page.evaluate(()=>audioStats);
    assert.equal(requests,2);
    assert.equal(final.peak,1);
    assert.equal(final.active,1);
    assert.deepEqual(await page.evaluate(()=>['music','sfx','muted'].map(k=>localStorage.getItem('fhq.audio.'+k))),['75','42','0']);
    await page.click('[data-setting-back]');
    await page.click('[data-main-try]');
    await page.waitForSelector('[data-school-confirm]');
    console.log('静音与零音量无请求，503 后手动重试，10 次切场，单源播放与分控通过',JSON.stringify(final));
  },{audio:true,prepare});
  await visit(320,740,async(page,shot)=>{
    await page.click('[data-main-settings]');
    await page.waitForSelector('[data-setting-back]');
    await page.waitForTimeout(450);
    await shot('music-small');
    assert.equal(await page.inputValue('[data-score]'),'adaptive');
    await page.click('[data-setting-back]');
  });
});
