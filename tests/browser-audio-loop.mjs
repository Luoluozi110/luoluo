import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(visit=>visit(375,667,async page=>{
  const result=await page.evaluate(async()=>{
    const response=await fetch('assets/music/luomo-tinghua.mp3');
    const bytes=await response.arrayBuffer();
    const frames=2565818, rate=22050;
    const ctx=new OfflineAudioContext(2,frames*3,rate);
    const track=await ctx.decodeAudioData(bytes.slice(0));
    const node=ctx.createBufferSource();
    node.buffer=track;
    node.loop=true;
    node.loopEnd=track.duration;
    node.connect(ctx.destination);
    node.start(0);
    const data=await ctx.startRendering();
    let seam=0, difference=0, peak=0;
    for(let channel=0;channel<data.numberOfChannels;channel++){
      const samples=data.getChannelData(channel);
      for(let i=0;i<samples.length;i++){
        peak=Math.max(peak,Math.abs(samples[i]));
        if(i>=frames) difference=Math.max(difference,Math.abs(samples[i]-samples[i-frames]));
      }
      for(let i=1;i<=2;i++)seam=Math.max(seam,Math.abs(samples[frames*i]-samples[frames*i-1]));
    }
    return {bytes:bytes.byteLength,frames:track.length,seconds:track.duration,loops:3,peak,seam,difference};
  });
  console.log('主题曲离线渲染',JSON.stringify(result));
  assert(result.bytes<=2*1024*1024);
  assert.equal(result.frames,2565818);
  assert(result.seam<.001);
  assert(result.difference<.001);
  assert(result.peak>.05&&result.peak<=1);
}));
