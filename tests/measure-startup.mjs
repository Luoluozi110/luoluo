// 新建浏览器上下文，交替跑对照和候选。依赖 Playwright，不接触玩家的浏览器数据。
// node tests/measure-startup.mjs [旧版 Web 目录] [轮数] [输出 JSON 路径]
import {createServer} from 'node:http';
import {readFileSync,writeFileSync} from 'node:fs';
import {extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const candidate=fileURLToPath(new URL('../',import.meta.url));
const control=process.argv[2]?resolve(process.argv[2]):null;
const count=Number(process.argv[3]||20);
assert.ok(Number.isSafeInteger(count)&&count>=1&&count<=100);
const mime={'.js':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html',
  '.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const env={width:390,height:844,latencyMs:40,bytesPerSecond:1250000,rounds:count};
const host=async root=>{
  const files=new Map();
  const server=createServer((req,res)=>{
    try {
      const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const f=resolve(root,path==='/'?'index.html':'.'+path);
      if(!f.startsWith(resolve(root)+sep)||!mime[extname(f)])throw Error();
      if(!files.has(f))files.set(f,readFileSync(f));
      res.writeHead(200,{'Content-Type':mime[extname(f)],'Cache-Control':'no-store'}).end(files.get(f));
    }catch{res.writeHead(404).end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  return {server,root,url:'http://127.0.0.1:'+server.address().port+'/'};
};
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--mute-audio']});
const servers={candidate:await host(candidate)};
if(control)servers.control=await host(control);
const results=[];
async function measure(name){
  const {url,root}=servers[name];
  const page=await browser.newPage({viewport:{width:env.width,height:env.height},hasTouch:true,serviceWorkers:'block'});
  try{
    const errs=[];
    page.on('pageerror',e=>errs.push(e.message));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:\d+\/)/,r=>r.request().url().includes('feihua-content.json')?
      r.fulfill({contentType:'application/json',body:readFileSync(join(root,'feihua-content.json'))}):r.abort());
    const net=await page.context().newCDPSession(page);
    await net.send('Network.enable');
    await net.send('Network.setCacheDisabled',{cacheDisabled:true});
    await net.send('Network.emulateNetworkConditions',{offline:false,latency:env.latencyMs,
      downloadThroughput:env.bytesPerSecond,uploadThroughput:env.bytesPerSecond,connectionType:'cellular4g'});
    await page.addInitScript(()=>{
      localStorage.setItem('fhq.audio.muted','1');
      performance.setResourceTimingBufferSize(1000);
      window.startupTiming={};
      const check=()=>{
        const t=window.startupTiming,btn=document.querySelector('[data-main-start]');
        if(btn&&!btn.disabled&&!t.ready){
          const b=btn.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
          if(b.width>0&&b.height>0&&btn.contains(document.elementFromPoint(x,y))
            &&parseFloat(getComputedStyle(btn).opacity)>0)t.ready=performance.now();
        }
        if(!t.font&&document.documentElement.classList.contains('font-web-ready'))t.font=performance.now();
        if(!t.ready||!t.font)requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
      document.addEventListener('click',ev=>{
        if(!ev.target.closest('[data-main-settings]'))return;
        const at=performance.now();
        const next=()=>{
          if(document.querySelector('[data-setting-back],#mainSettingsTitle,.main-menu-modal')){
            window.startupTiming.action=performance.now()-at;
          }else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      },true);
    });
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.startupTiming?.ready&&window.startupTiming?.font);
    await page.evaluate(()=>document.fonts.ready);
    const data=await page.evaluate(()=>{
      const requests=performance.getEntriesByType('resource').filter(r=>r.name.startsWith(location.origin+'/'));
      const fonts=requests.filter(r=>r.name.includes('.woff2'));
      const modules=requests.filter(r=>new URL(r.name).pathname.endsWith('.js'));
      const bytes=arr=>arr.reduce((sum,r)=>sum+r.encodedBodySize,0);
      const unique=new Set(modules.map(r=>new URL(r.name).pathname));
      const wire=arr=>arr.reduce((sum,r)=>sum+r.transferSize,0);
      const configs=requests.filter(r=>/\/config\/[^/]+\.json/.test(r.name));
      const keys=configs.map(r=>new URL(r.name).pathname);
      return {...window.startupTiming,fonts:fonts.length,fontBytes:bytes(fonts),bytes:bytes(requests),transfer:wire(requests),
        fontTransfer:wire(fonts),scripts:modules.length,configs:configs.length,duplicateConfigs:keys.length-new Set(keys).size,
        duplicates:modules.length-unique.size,active:document.getAnimations().length};
    });
    await page.locator('[data-main-settings]').click();
    await page.waitForFunction(()=>window.startupTiming.action!=null);
    data.action=await page.evaluate(()=>window.startupTiming.action);
    assert.deepEqual(errs,[]);
    assert.ok(data.fontBytes>0);
    if(name==='candidate'){
      assert.equal(data.duplicates,0);
      assert.equal(data.duplicateConfigs,0);
      assert.ok(data.fontBytes<180*1024);
      assert.equal(data.fonts,1);
    }
    return data;
  }finally{await page.close();}
}
function summary(samples){
  const p=(k,n)=>Math.round(samples.map(r=>r[k]).sort((a,b)=>a-b)[Math.ceil(n*samples.length)-1]);
  return Object.fromEntries(['ready','font','action','fontBytes','bytes','transfer','fontTransfer','scripts','duplicates','configs','duplicateConfigs','active'].map(k=>[k,{p50:p(k,.5),p75:p(k,.75),p95:p(k,.95)}]));
}
try{
  env.browser=browser.version();
  for(let i=0;i<count;i++){
    const order=Object.keys(servers);
    if(i%2===0)order.reverse();
    for(const name of order){
      const result=await measure(name);
      console.log(i+1,name,Math.round(result.ready),Math.round(result.font),Math.round(result.action),result.fontBytes,result.duplicates);
      results.push({name,round:i+1,...result});
    }
  }
  const stats=Object.fromEntries(Object.keys(servers).map(name=>[name,summary(results.filter(r=>r.name===name))]));
  console.log(JSON.stringify(stats));
  if(process.argv[4])writeFileSync(process.argv[4],JSON.stringify({env,stats,results},null,2)+'\n');
}finally{
  await browser.close();
  for(const {server} of Object.values(servers))server.close();
}
