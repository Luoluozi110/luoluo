// 将网页现有的短反馈音离线渲染为微信本地 PCM 文件。开发时手动运行，回归测试不写文件。
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {withBrowser} from './browser-host.mjs';
import {repoRoot} from './rules-fixture.mjs';

const out=new URL('feihuaqi-miniprogram/assets/sfx/',repoRoot);
mkdirSync(out,{recursive:true});
const rate=22050;
function wav(samples){
  const size=samples.length*2;
  const buf=Buffer.alloc(44+size);
  buf.write('RIFF',0);buf.writeUInt32LE(size+36,4);
  buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);
  buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*2,28);
  buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);
  buf.write('data',36);buf.writeUInt32LE(size,40);
  samples.forEach((v,i)=>buf.writeInt16LE(v,44+2*i));
  return buf;
}

await withBrowser(visit=>visit(375,667,async page=>{
  const cues={move:.31,finish:.34,counter:.6,talent:1.15,win:1.55,lose:1.1};
  const sounds=await page.evaluate(async({cues,rate})=>{
    const result={};
    let seed=2197;
    // 本次隔离页面内固定噪声纹理，导出不受开局序列影响。
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    for(const [cue,duration] of Object.entries(cues)){
      const ctx=new OfflineAudioContext(1,Math.round(rate*duration),rate);
      window.AudioContext=function(){return ctx;};
      localStorage.setItem('fhq.audio.muted','0');
      const audio=await import('/js/ui/audio.js?export='+cue);
      audio.unlock();
      if(!audio.play(cue,{final:true,index:2}))throw new Error('无法生成音效 '+cue);
      const track=await ctx.startRendering();
      const pcm=track.getChannelData(0);
      let peak=0;
      for(const s of pcm)peak=Math.max(peak,Math.abs(s));
      if(peak<.001)throw new Error('空音轨 '+cue);
      const gain=Math.min(2.6,.72/peak);
      result[cue]=Array.from(pcm,(v,index)=>Math.round(v*gain*32767*Math.min(1,(pcm.length-1-index)/220)));
    }
    return result;
  },{cues,rate});
  let total=0;
  for(const [cue,pcm] of Object.entries(sounds)){
    const audio=wav(pcm);
    total+=audio.length;
    writeFileSync(new URL(cue+'.wav',out),audio);
  }
  assert(total<240*1024);
  console.log(Object.keys(sounds).length,'个程序化短音效',total,'字节');
}));
