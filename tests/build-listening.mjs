// 用项目已有的两套配乐和实际总线渲染同一组操作。仅在单独的测试页面内控制时钟。
// PLAYWRIGHT_CHANNEL=msedge FFMPEG=... node tests/build-listening.mjs [--check]
// --measure <file.json> 在主题曲的六个位置重复同组操作，测量游戏混音。不会改写试听页。
// --check 只校验已生成文件、源内容指纹和响度，不重写，也不需要 FFmpeg。
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {webRoot,repoRoot} from './rules-fixture.mjs';
import {withBrowser} from './browser-host.mjs';

const modes=['adaptive','theme'];
const cues=[
  [1.5,'dice',{value:5}],[2.25,'move',{index:0}],[3.15,'move',{index:4,final:true}],
  [6,'paper'],[8.25,'choice'],
  [12,'scene','battle'],[12,'meet'],[14.3,'choice'],[16.4,'dice',{value:5}],
  [18.5,'counter'],[20.7,'dice',{value:1}],[23.5,'finish'],
  [26,'scene','result'],[26.6,'win'],[29.2,'paper'],[32,'brush']
];
const cuts=[['行棋',0,12],['论战',12,26],['揭榜',26,38]];
const assets=['js/ui/adaptive-score.js','js/ui/audio.js','js/ui/music.js','assets/music/luomo-tinghua.mp3','tests/build-listening.mjs'];
const dest=new URL('docs/wenxinqi-review-20261227/execution/listen.html',repoRoot);
const read=url=>readFileSync(url,'utf8').replaceAll('\r\n','\n');
const template=read(new URL('./listening-page.html',import.meta.url));
const marker='"__LISTENING_DATA__"';
const hash=x=>createHash('sha256').update(x).digest('hex');
const sources=Object.fromEntries(assets.map(k=>{
  const url=new URL(k,webRoot);
  return [k,hash(k.endsWith('.mp3')?readFileSync(url):read(url))];
}));
const pack=data=>template.replace(marker,()=>JSON.stringify(data).replaceAll('<','\\u003c'));
const rate=44100;
const length=cuts.at(-1)[2];

async function render(visit,mode,startAt=0){
  let pcm;
  await visit(375,667,async page=>{
    await page.route('**/listening-sandbox.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>音频渲染</title>'}));
    await page.goto(new URL('/listening-sandbox.html',page.url()).href);
    const stats=await page.evaluate(async({rate,length,mode,cues,startAt})=>{
      localStorage.setItem('fhq.audio.score',mode);
      const ctx=new OfflineAudioContext(2,rate*length,rate);
      if(startAt){
        // 只平移这一台离线渲染器的循环音源，用同一组音效检查曲内不同位置。
        const start=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(...args){
          if(this.loop)args[1]=(Number(args[1])||0)+startAt;
          return start.apply(this,args);
        };
      }
      // OfflineAudioContext 每次暂停时钟后再调用正式音频接口。只替换测试页的计时来源。
      const timers=new Map();
      let id=0,stamp=0,seed=42;
      Object.defineProperty(performance,'now',{value:()=>stamp});
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      window.setInterval=(fn,period)=>{timers.set(++id,{fn,period});return id;};
      window.clearInterval=key=>timers.delete(key);
      window.AudioContext=function(){
        return new Proxy(ctx,{get(target,k){
          if(k==='state')return 'running';
          const value=target[k];
          return typeof value==='function'?value.bind(target):value;
        }});
      };
      const music=await import('/js/ui/music.js');
      const audio=await import('/js/ui/audio.js');
      music.setScene('board');
      audio.unlock();
      if(music.getMusicState().loading)await new Promise((ok,fail)=>{
        const unbind=music.onMusicChange(state=>{
          if(state.failed){unbind();fail(Error('解码失败'));}
          if(state.playing){unbind();ok();}
        });
      });
      const state=music.getMusicState();
      if(state.mode!==mode||!state.playing||state.failed)throw Error('配乐未启动');
      let used=0;
      const times=[];
      for(let ms=25;ms<length*1000;ms+=25)times.push([ms,ctx.suspend(ms/1000)]);
      const end=ctx.startRendering();
      for(const [ms,gate] of times){
        await gate;
        stamp=ms;
        while(used<cues.length&&Math.round(cues[used][0]*1000)<=ms){
          const [,action,arg]=cues[used++];
          if(action==='scene'){
            music.setScene(arg);
            music.setTension(arg==='battle'?.7:0);
          }else{
            // 对齐两版的材质噪声，避免配乐内部用到的随机数影响落子或收笔。
            seed=used*103;
            if(!audio.play(action,arg))throw Error('音效未触发 '+action);
          }
        }
        for(const {fn,period} of timers.values())if(ms%period===0)fn();
        await ctx.resume();
      }
      const result=await end;
      music.stopMusic();
      const left=result.getChannelData(0),right=result.getChannelData(1);
      const combined=new Float32Array(left.length*2);
      for(let i=0;i<left.length;i++){combined[i*2]=left[i];combined[i*2+1]=right[i];}
      window.mix=new Uint8Array(combined.buffer);
      return {used,size:mix.length,timers:timers.size};
    },{rate,length,mode,cues,startAt});
    assert.deepEqual(stats,{used:cues.length,size:rate*length*8,timers:0});
    const chunks=[];
    for(let offset=0;offset<stats.size;offset+=512*1024){
      const value=await page.evaluate(i=>{
        const bytes=mix.subarray(i,i+512*1024);
        let s='';
        for(let j=0;j<bytes.length;j+=16384)s+=String.fromCharCode(...bytes.subarray(j,j+16384));
        return btoa(s);
      },offset);
      chunks.push(Buffer.from(value,'base64'));
    }
    pcm=Buffer.concat(chunks);
    assert.equal(pcm.length,stats.size);
  },{audio:true});
  return pcm;
}

function run(input,options){
  const p=spawnSync(process.env.FFMPEG||'ffmpeg',['-nostdin','-hide_banner',...options],
    {input,windowsHide:true,maxBuffer:64*1024*1024,timeout:120000});
  if(p.error)throw p.error;
  if(p.status!==0)throw Error(p.stderr.toString().slice(-1600));
  return p;
}
const raw=['-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0'];
function meter(input,format){
  const log=run(input,[...format,'-af','loudnorm=print_format=json','-f','null','-']).stderr.toString();
  const obj=JSON.parse(log.match(/\{[^{}]*"input_i"[^{}]*\}/)[0]);
  const lufs=Number(obj.input_i),peak=Number(obj.input_tp);
  assert.ok(Number.isFinite(lufs)&&Number.isFinite(peak));
  return {lufs,peak};
}
function generateAudio(pcm,start,stop,target,measured){
  const fade='afade=t=in:d=0.06,afade=t=out:st='+(stop-start-.28)+':d=0.28';
  let gain=target-measured.lufs;
  for(let i=0;i<3;i++){
    const mp3=run(pcm,[...raw,'-af',fade+',volume='+gain+'dB','-map_metadata','-1',
      '-codec:a','libmp3lame','-b:a','128k','-write_xing','0','-f','mp3','pipe:1']).stdout;
    const {lufs,peak}=meter(mp3,['-f','mp3','-i','pipe:0']);
    if(Math.abs(lufs-target)<.13&&peak<=-1.5){
      return {lufs,peak,before:measured.lufs,gain:Number(gain.toFixed(3)),sha256:hash(mp3),bytes:mp3.toString('base64')};
    }
    gain+=target-lufs;
  }
  throw Error('响度或真峰值不符合范围');
}

function check(data){
  assert.deepEqual(data.sources,sources,'游戏音频或导出逻辑已更新，请重新生成盲听页');
  assert.deepEqual(data.cuts,cuts);
  assert.deepEqual(data.cues,cues);
  assert.equal(data.samples.length,3);
  for(const [idx,entry] of data.samples.entries()){
    const pair=modes.map(key=>entry[key]);
    for(const sample of pair){
      const bytes=Buffer.from(sample.bytes,'base64');
      assert.ok(bytes.length>100000&&bytes.length<280000);
      assert.equal(hash(bytes),sample.sha256);
      assert.ok(Math.abs(sample.lufs-data.target)<.13&&sample.peak<=-1.5);
    }
    assert.notEqual(pair[0].sha256,pair[1].sha256);
    assert.ok(Math.abs(pair[0].lufs-pair[1].lufs)<=.25);
    console.log(cuts[idx][0],pair.map(x=>x.lufs+' LUFS / '+x.peak+' dBTP').join(' · '));
  }
}
assert.equal(template.split(marker).length,2);
if(process.argv.includes('--measure')){
  const out=process.argv[process.argv.indexOf('--measure')+1];
  assert.ok(out?.endsWith('.json'),'--measure 需要指定 JSON 输出文件');
  const results=[];
  await withBrowser(async visit=>{
    // 前三点用于选取电平，后三点覆盖片段中间和整首循环接缝，检验外推结果。
    const offsets=[0,38,76,19,57,95];
    for(const [mode,offset] of [['adaptive',0],...offsets.map(t=>['theme',t])]){
      const track=await render(visit,mode,offset);
      const scenes=cuts.map(([name,from,to])=>({name,...meter(track.subarray(from*rate*8,to*rate*8),raw)}));
      results.push({mode,offset,scenes});
      console.log(mode,offset,scenes.map(x=>x.lufs+' LUFS / '+x.peak+' dBTP').join(' · '));
    }
  });
  writeFileSync(out,JSON.stringify({rate,sources,cues,cuts,results},null,2)+'\n');
}else if(process.argv.includes('--check')){
  const html=read(dest);
  const data=JSON.parse(html.match(/<script type="application\/json" id="mixes">([^\n]+)<\/script>/)[1]);
  check(data);
  assert.equal(hash(html),hash(pack(data)),'页面模板已更改');
}else{
  const tracks={};
  await withBrowser(async visit=>{
    for(const mode of modes)tracks[mode]=await render(visit,mode);
  });
  const clips=cuts.map(([,start,stop])=>Object.fromEntries(modes.map(mode=>{
    const pcm=tracks[mode].subarray(start*rate*8,stop*rate*8);
    return [mode,{pcm,meter:meter(pcm,raw)}];
  })));
  // 每段仅用固定增益和首尾短淡化，不用动态压缩掩盖两版的音效差别。
  const target=Math.floor(Math.min(-23,...clips.flatMap(clip=>Object.values(clip).map(({meter:m})=>m.lufs-m.peak-3))));
  const samples=clips.map((clip,i)=>Object.fromEntries(modes.map(mode=>[mode,
    generateAudio(clip[mode].pcm,cuts[i][1],cuts[i][2],target,clip[mode].meter)
  ])));
  const data={sources,cuts,cues,target,samples};
  check(data);
  writeFileSync(dest,pack(data));
}
