// 本地文件冷启动 + 无网再开。网络全部拦截，不读写玩家浏览器配置。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {repoRoot} from './rules-fixture.mjs';

const target=process.argv[2]?pathToFileURL(process.argv[2]):new URL('docs/wenxinqi-review-20261227/execution/wenxinqi.html',repoRoot);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--mute-audio']});
try{
  const [width,height]=(process.env.OFFLINE_VIEWPORT||'390x844').split('x').map(Number);
  const page=await browser.newPage({viewport:{width,height},hasTouch:true,offline:true});
  page.setDefaultTimeout(22000);
  const errors=[],web=[];
  await page.addInitScript(()=>{
    globalThis.packAudio={active:0,starts:0,peak:0};
    const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
    const playing=new Set();
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args);
      if(this.loop){
        playing.add(this);
        packAudio.starts++;
        packAudio.duration=this.buffer.duration;
        packAudio.active=playing.size;
        packAudio.peak=Math.max(packAudio.peak,playing.size);
      }
      return result;
    };
    AudioBufferSourceNode.prototype.stop=function(...args){
      playing.delete(this);
      packAudio.active=playing.size;
      return stop.apply(this,args);
    };
  });
  page.on('pageerror',e=>{console.error('page error',e.message.slice(0,180));errors.push(e.message.slice(0,200));});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,170));});
  page.on('request',r=>{if(/^https?:/.test(r.url()))web.push(r.url().slice(0,100));});
  await page.route(/^https?:/,r=>r.abort());
  const click=s=>page.locator(s).first().click();
  const check=async()=>{
    await page.locator('[data-main-start]').waitFor();
    await page.locator('img.book-island').evaluate(el=>el.decode());
    await page.waitForFunction(()=>document.documentElement.classList.contains('font-web-ready'));
    assert.equal(await page.locator('a[href*="legacy/"]').count(),0);
  };
  const snap=async name=>{
    if(!process.env.QA_SCREENSHOTS)return;
    await page.locator('#modalLayer .overlay[inert]').first().waitFor({state:'detached'});
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>
      a.effect.getTiming().iterations===1&&a.playState==='running'
    ).map(a=>a.finished.catch(()=>{}))));
    await page.screenshot({path:join(process.env.QA_SCREENSHOTS,'offline-'+name+'.png')});
  };
  await page.goto(target.href);
  await check();
  console.log('file URL opened',fileURLToPath(target).split(/[\\/]/).at(-1));
  await snap('cover');
  const open=async()=>{await click('[data-main-settings]');await click('[data-setting-content]');};
  await open();
  assert.equal(await page.locator('#trialSet option').count(),5);
  for(const [key,rev] of [['interactive',2802],['palace',2803],['poetry',2804]]){
    await page.selectOption('#trialSet',key);
    assert.equal(JSON.parse(await page.inputValue('#cfgTA'))._version,rev);
  }
  await page.selectOption('#trialSet','early-four');
  assert.equal(JSON.parse(await page.inputValue('#cfgTA'))._version,2801);
  await snap('trial');
  await click('#cfgApply');
  await page.locator('[data-main-settings] small').waitFor();
  await page.reload();
  await check();
  await open();
  await page.locator('.config-modal [data-config-status]').filter({hasText:'自定义 v2801'}).waitFor();
  await click('#cfgReset');
  await page.locator('#cfgTA').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('feihua_custom_config')),null);
  // 通过设置启动游戏实际使用的播放链，验证解码、切曲、静音和恢复。
  await click('[data-main-settings]');
  assert.match(await page.innerText('.trial-notes summary'),/未开启/);
  await page.selectOption('[data-score]','theme');
  await page.waitForFunction(()=>packAudio.active===1);
  const {duration}=await page.evaluate(()=>packAudio);
  assert.ok(duration>116&&duration<117);
  await click('[data-setting-audio]');
  assert.equal(await page.evaluate(()=>packAudio.active),0);
  await click('[data-setting-audio]');
  assert.deepEqual(await page.evaluate(()=>[packAudio.active,packAudio.starts,packAudio.peak]),[1,2,1]);
  await page.selectOption('[data-score]','adaptive');
  assert.equal(await page.evaluate(()=>packAudio.active),0);
  await click('[data-setting-back]');
  console.log('四套配置、刷新、恢复和主题曲播放通过',duration);
  await page.evaluate(()=>localStorage.setItem('feihuaqi_quality','high'));
  await page.reload();
  await check();
  await click('[data-main-settings]');
  await click('.trial-notes summary');
  await click('[data-notes-toggle]');
  await click('[data-main-try]');
  await click('.school-card[data-id="bowen"]');
  await click('[data-school-confirm]');
  await click('[data-practice-now]');
  await page.locator('.bt-figure img').evaluate(img=>img.decode());
  await snap('battle');
  for(const s of ['#btPanel .meet-confirm','[data-s=ci]','[data-m=wanyue]','#btRoll','#btExtra','#btConfirm','#btFast'])await click(s);
  await page.locator('#btClose').waitFor();
  assert.match(await page.innerText('.bt-review summary'),/追加耗 4.*收笔余 8/);
  await click('#btClose');
  await click('.stage-intro button');
  await page.waitForFunction(()=>localStorage.getItem('feihua_run_save_tutorial'));
  await page.locator('.route-summary').waitFor();
  await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll('#scene picture img')].map(el=>el.decode()));});
  await snap('board');
  assert.equal(await page.evaluate(()=>localStorage.getItem('feihua_run_save')),null);
  await click('#menuBtn');
  await click('[data-sound-settings]');
  await click('.trial-notes summary');
  assert.match(await page.innerText('.trial-notes [role=status]'),/用时.*追加 1 次.*主动收笔 1 次/);
  await click('[data-notes-toggle]');
  await snap('notebook');
  const [download]=await Promise.all([page.waitForEvent('download'),click('[data-notes-export]')]);
  const record=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(record.stoppedBy,'manual');
  assert.equal(record.events[0].action,'menu');
  const event=key=>record.events.find(e=>e.action===key);
  assert.equal(event('start').school,'bowen');
  assert.equal(event('start').tutorial,true);
  assert.equal(event('battle').practice,true);
  assert.deepEqual(event('style').available,['shi','ci']);
  assert.equal(event('style').selected,'ci');
  assert.equal(event('manner').selected,'wanyue');
  const paid=event('receipt');
  assert.deepEqual([paid.spent,paid.left,paid.inspiration],[4,8,36]);
  assert.deepEqual(paid.moves.map(m=>m.type),['first','extra']);
  assert.ok(record.events.every((e,i,a)=>i===0||a[i-1].ms<=e.ms));
  assert.doesNotMatch(JSON.stringify(record),/playerName|localStorage|randomState|feihua_run|_config|saveCode/);
  await click('[data-notes-clear]');
  assert.match(await page.innerText('.trial-notes summary'),/未开启/);
  assert.equal(await page.locator('[data-notes-export]:visible').count(),0);
  console.log('自愿开启、逐项对账、手动导出和清空通过',record.events.map(e=>e.action).join(' '));
  await page.reload();
  await check();
  assert.match(await page.innerText('[data-main-try]'),/继续/);
  await click('[data-main-try]');
  await click('.route-summary');
  assert.equal(await page.locator('[data-steps]').count(),6);
  assert.equal(await page.locator('[data-practice-now]').count(),0);
  await click('[data-steps="6"]');
  assert.match(await page.innerText('.route-detail'),/经义堂/);
  await snap('resume');
  assert.deepEqual(web,[]);
  assert.deepEqual(errors,[]);
  console.log('离线练习 → 追加 → 结算 → 落盘 → 继续，0 HTTP 请求，0 脚本异常');
}finally { await browser.close(); }
