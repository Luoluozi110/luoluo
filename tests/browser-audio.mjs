import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(async visit=>{
  let requests=0;
  const prepare=async page=>{
    await page.addInitScript(()=>{
      localStorage.setItem('fhq.audio.muted','1');
      localStorage.setItem('fhq.audio.score','theme');
      const stats=window.audioStats={active:0,peak:0,starts:0,offset:0};
      const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
      const active=new Set();
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.loop){
          active.add(this);stats.starts++;
          stats.active=active.size;stats.peak=Math.max(stats.active,stats.peak);
          stats.duration=this.buffer.duration;
          stats.offset=args[1]||0;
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
    // 在真实 Web Audio 上注入可见性变化。音频线程异步暂停，另测来不及暂停就已回前台的情况。
    const cycle=async mode=>{
      const report=await page.evaluate(async mode=>{
        const {getAudioContext}=await import('/js/ui/audio.js');
        const {getMusicState}=await import('/js/ui/music.js');
        const ctx=getAudioContext(), intervals=new Set();
        const create=window.setInterval,clear=window.clearInterval;
        const suspend=ctx.suspend, pending=[];
        window.setInterval=(...args)=>{const key=create(...args);intervals.add(key);return key;};
        window.clearInterval=key=>{intervals.delete(key);return clear(key);};
        ctx.suspend=function(){const p=suspend.call(this);pending.push(p);return p;};
        const setHidden=hidden=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
          document.dispatchEvent(new Event('visibilitychange'));
        };
        const waitFor=async state=>{
          const until=performance.now()+1400;
          while(ctx.state!==state && performance.now()<until)await new Promise(r=>setTimeout(r,8));
          if(ctx.state!==state)throw Error(mode+' audio '+state+' expected, got '+ctx.state);
        };
        try{
          const sizes=[],offsets=[];
          if(mode==='theme')await new Promise(r=>setTimeout(r,80));
          for(let i=0;i<20;i++){
            setHidden(true);
            await waitFor('suspended');
            if(getMusicState().playing||audioStats.active||intervals.size)throw Error('后台仍有音乐实例');
            setHidden(false);
            await waitFor('running');
            const state=getMusicState();
            if(!state.playing||state.themePlaying!==(mode==='theme')||state.adaptivePlaying!==(mode==='adaptive'))
              throw Error('前台配乐状态异常');
            sizes.push(intervals.size);
            offsets.push(audioStats.offset);
          }
          setHidden(true);setHidden(false);
          await Promise.all(pending);
          await waitFor('running');
          return {sizes,offsets,active:audioStats.active,peak:audioStats.peak};
        }finally{
          delete document.hidden;
          window.setInterval=create;
          window.clearInterval=clear;
          delete ctx.suspend;
        }
      },mode);
      assert.deepEqual(report.sizes,Array(20).fill(mode==='theme'?0:1));
      assert.equal(report.active,mode==='theme'?1:0);
      assert.equal(report.peak,1);
      if(mode==='theme'){
        assert.ok(report.offsets[0]>0);
        assert.ok(report.offsets.every((t,i,a)=>!i||t>=a[i-1]),'切回前台后从暂停处继续');
      }
      assert.equal(requests,2);
      console.log(mode,'20 次前后台往返、快速切回、定时器与单音源检查通过');
    };
    await cycle('theme');
    await page.selectOption('[data-score]','adaptive');
    assert.equal(await page.evaluate(()=>audioStats.active),0);
    await cycle('adaptive');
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
