// 无网络自测。使用浏览器解码和播完事件，倍速仅在这个验证会话内生效。
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {repoRoot} from './rules-fixture.mjs';

const target=new URL('docs/wenxinqi-review-20261227/execution/listen.html',repoRoot);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--mute-audio']});
try{
  const page=await browser.newPage({hasTouch:true,offline:true,viewport:{width:390,height:844}});
  const errs=[],web=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errs.push(e.message.slice(0,120)));
  page.on('request',r=>{if(/^https?:/.test(r.url()))web.push(r.url().slice(0,100));});
  await page.addInitScript(()=>{
    const sources=[];
    const api=HTMLMediaElement.prototype.play;
    window.qa={durations:[],max:0,speed:1,fail:false};
    HTMLMediaElement.prototype.play=function(){
      if(qa.fail){qa.fail=false;return Promise.reject(Error('模拟失败'));}
      if(!sources.includes(this)){
        sources.push(this);
        this.addEventListener('loadedmetadata',()=>qa.durations.push(this.duration));
      }
      this.playbackRate=qa.speed;
      const result=api.call(this);
      qa.max=Math.max(qa.max,sources.filter(el=>!el.paused&&!el.ended).length);
      return result;
    };
  });
  const A=page.locator('.pair button').first(),B=page.locator('.pair button').last();
  const pick=(key,i)=>page.locator('.'+key+' button').nth(i).click();
  const shot=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'横向溢出 '+name);
    if(process.env.QA_SCREENSHOTS)await page.screenshot({path:join(process.env.QA_SCREENSHOTS,'listen-'+name+'.png'),fullPage:true});
  };
  const done=async player=>player.locator('em').filter({hasText:'已听完'}).waitFor();
  const waitPlaying=()=>page.waitForFunction(()=>deck?.el.currentTime>.15&&!deck.el.paused);
  const button=page.locator('#next');
  await page.goto(target.href);
  for(const [width,height] of [[320,740],[844,390],[1440,900],[390,844]]){
    await page.setViewportSize({width,height});
    await shot(width+'x'+height);
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.offsetWidth)
      .every(b=>b.offsetHeight>=44&&b.offsetWidth>=44)));
  }
  assert.equal(await button.isEnabled(),false);
  assert.doesNotMatch(await page.innerText('body'),/落墨听花|随局变化/);
  await page.evaluate(()=>{qa.fail=true;});
  await A.click();
  await page.locator('#hint').filter({hasText:'失败'}).waitFor();
  await A.click();await waitPlaying();
  await A.click();
  await A.locator('strong').filter({hasText:'继续'}).waitFor();
  await A.click();await waitPlaying();
  await B.click();await waitPlaying();
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await B.locator('strong').filter({hasText:'继续'}).waitFor();
  await page.evaluate(()=>{qa.speed=10;});
  await A.click();await done(A);
  assert.equal(await page.locator('.pref button').first().isEnabled(),false);
  await B.click();await done(B);
  await pick('pref',0);
  assert.equal(await button.isEnabled(),false);
  await pick('cue',1);
  await shot('board');
  await button.click();
  await page.locator('nav button').first().click();
  assert.equal(await page.locator('.pref button').first().getAttribute('aria-pressed'),'true');
  await page.locator('nav button').last().click();
  await B.click();await done(B);
  await A.click();await done(A);
  await pick('pref',2);await pick('cue',3);
  await button.click();
  assert.equal(await page.innerText('#scene'),'论战');
  await A.click();await done(A);
  await B.click();await done(B);
  await pick('pref',1);await pick('cue',2);
  assert.match(await button.innerText(),/揭晓/);
  assert.doesNotMatch(await page.innerText('body'),/落墨听花|随局变化/);
  await button.click();
  await page.locator('#results:visible').waitFor();
  await page.selectOption('#device',{label:'耳机'});
  const lines=await page.locator('article').allInnerTexts();
  assert.equal(lines.length,3);
  for(const line of lines){
    assert.match(line,/落墨听花/);
    assert.match(line,/随局变化/);
  }
  await shot('result');
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
  const csv=await readFile(await download.path(),'utf8');
  const rows=csv.trim().split(/\r?\n/).map(r=>r.replaceAll('"','').split(','));
  assert.equal(rows.length,4);
  const [,board,battle,result]=rows;
  assert.equal(board[1],'耳机');assert.equal(board[7],board[3]);assert.equal(board[8],board[4]+'更清楚');
  assert.equal(battle[7],battle[4]);assert.equal(battle[8],'同样清楚');
  assert.equal(result[7],'都可以');assert.equal(result[8],'都没听清');
  for(const row of rows.slice(1)){
    assert.equal(row[0],board[0]);
    assert.deepEqual(row.slice(5,7),['1','1']);
    assert.match(row[9],/^[0-9a-f]{64}$/);assert.notEqual(row[9],row[10]);
  }
  const q=await page.evaluate(()=>qa);
  assert.equal(q.max,1);
  assert.ok(q.durations.every(d=>Math.abs(d-12)<.12||Math.abs(d-14)<.12));
  assert.ok(q.durations.length>=6);
  page.once('dialog',d=>d.accept());
  await page.click('#restart');
  assert.equal(await button.isEnabled(),false);
  assert.equal(await page.locator('article').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.deepEqual(errs,[]);assert.deepEqual(web,[]);
  console.log('盲听 6 段完整播完，失败重试、暂停切段、隐藏、揭晓和导出通过。并发峰值',q.max,'，外部请求',web.length);
}finally{await browser.close();}
