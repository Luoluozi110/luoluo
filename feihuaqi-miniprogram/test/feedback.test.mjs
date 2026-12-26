import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFeedback} from '../utils/feedback.js';

test('八个音效为本地单声道 PCM，开销不超过 240 KiB',()=>{
  let total=0;
  for(const name of ['move','counter','finish','talent','win','lose','paper','brush']){
    const data=readFileSync(new URL('../assets/sfx/'+name+'.wav',import.meta.url));
    assert.equal(data.toString('ascii',0,4),'RIFF');
    assert.equal(data.readUInt16LE(20),1);
    assert.equal(data.readUInt16LE(22),1);
    assert.equal(data.readUInt32LE(24),['paper','brush'].includes(name)?12000:22050);
    assert.equal(data.readUInt32LE(40)+44,data.length);
    assert(data.subarray(44).some(x=>x));
    total+=data.length;
  }
  assert(total<240*1024);
});

test('点击、后台、系统中断、静音、离开页面都能关闭旧音源',()=>{
  let begin,end,live=0,active=null;
  const plays=[],data=new Map();
  const store={getItem:key=>data.get(key),setItem:(k,v)=>data.set(k,v)};
  const wx={
    onAudioInterruptionBegin:fn=>{begin=fn;},onAudioInterruptionEnd:fn=>{end=fn;},
    offAudioInterruptionBegin:fn=>{assert.equal(begin,fn);begin=null;},
    offAudioInterruptionEnd:fn=>{assert.equal(end,fn);end=null;},
    createInnerAudioContext(){
      active={onEnded(fn){this.end=fn;},play(){plays.push(this.src);live++;},stop(){},destroy(){live--;}};
      return active;
    }
  };
  const fx=createFeedback(wx,store);
  assert(fx.play('move'));
  const old=active;
  assert(fx.play('finish','counter'));
  old.end();assert.equal(live,1);
  active.end();assert.equal(live,1);
  assert.equal(active.src,'/assets/sfx/counter.wav');
  begin();assert.equal(live,0);assert.equal(fx.play('win'),false);
  end();assert.equal(live,0);assert(fx.play('talent'));
  fx.hide();assert.equal(live,0);assert(!fx.play('win'));
  fx.show();assert(fx.play('finish','counter'));
  const queued=active;
  assert(fx.toggle());queued.end();assert.equal(live,0);
  assert(!fx.play('win'));
  fx.dispose();fx.dispose();assert.equal(begin,null);assert.equal(end,null);
  assert(!fx.play('win'));
  assert.equal(plays.length,5);
  assert(createFeedback({},store).muted());
});
