import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {webRoot,repoRoot} from './rules-fixture.mjs';

const base=new URL('docs/wenxinqi-review-20261227/execution/',repoRoot);
const {before,after}=JSON.parse(readFileSync(new URL('measurements/mix.json',base),'utf8'));
const html=readFileSync(new URL('listen.html',base),'utf8');
const clips=JSON.parse(html.match(/id="mixes">([^\n]+)<\/script>/)[1]);

test('盲听页使用校正后的实际音频代码和母带，操作时序与测量一致',()=>{
  for(const key of ['sources','cues','cuts'])assert.deepEqual(clips[key],after[key]);
  for(const [file,sha] of Object.entries(after.sources)){
    const raw=readFileSync(new URL(file,webRoot));
    const normalized=file.endsWith('.mp3')?raw:raw.toString('utf8').replaceAll('\r\n','\n');
    assert.equal(createHash('sha256').update(normalized).digest('hex'),sha,file);
  }
  for(const [i,scene] of clips.samples.entries()){
    const pair=[scene.adaptive,scene.theme];
    for(const [j,sample] of pair.entries()){
      const bytes=Buffer.from(sample.bytes,'base64');
      assert.equal(createHash('sha256').update(bytes).digest('hex'),sample.sha256);
      assert.ok(Math.abs(sample.before-after.results[j].scenes[i].lufs)<.05);
      assert.ok(Math.abs(sample.lufs-clips.target)<.15&&sample.peak<=-1.5);
    }
    assert.ok(Math.abs(pair[0].lufs-pair[1].lufs)<=.25);
  }
});

test('相同音效、相同六个起点。只改变主题混音，保留分层配乐和操作音',()=>{
  assert.deepEqual(before.cues,after.cues);
  assert.deepEqual(before.cuts,after.cuts);
  assert.equal(after.rate,44100);
  assert.equal(before.rate,after.rate);
  const changed=Object.keys(after.sources).filter(f=>before.sources[f]!==after.sources[f]);
  assert.deepEqual(changed,['js/ui/music.js']);
  const [adaptive,...themed]=after.results;
  assert.equal(adaptive.mode,'adaptive');
  assert.deepEqual(before.results[0],adaptive);
  assert.deepEqual(themed.map(r=>r.offset),[0,38,76,19,57,95]);
  for(const [i,row] of themed.entries()){
    const original=before.results[i+1];
    assert.equal(row.mode,'theme');
    assert.equal(original.offset,row.offset);
    assert.equal(row.scenes.length,3);
    for(const [j,m] of row.scenes.entries()){
      assert.equal(m.name,after.cuts[j][0]);
      assert.ok(m.peak<-1.5&&m.peak>-50);
      assert.ok(Math.abs(m.lufs-adaptive.scenes[j].lufs)<3,row.offset+'s '+m.name);
    }
  }
});
