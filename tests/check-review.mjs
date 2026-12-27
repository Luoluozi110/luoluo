// 核对交付物及实测数据。可选参数为本次复跑的完整对局与受控殿试 JSON。
// node tests/check-review.mjs [balance.json palace.json]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {repoRoot} from './rules-fixture.mjs';

const folder=new URL('docs/wenxinqi-review-20261227/execution/',repoRoot);
const file=name=>new URL(name,folder);
const read=name=>readFileSync(file(name),'utf8');
const report=name=>JSON.parse(read('measurements/'+name+'.json'));
const proof=read('verification.md');
const guide=read('README.md');

for(const name of ['wenxinqi','listen','playtest']){
  const bytes=readFileSync(file(name+'.html'));
  const hash=createHash('sha256').update(bytes).digest('hex');
  const row=proof.split('\n').find(line=>line.includes(']('+name+'.html) |'));
  assert.ok(row?.includes(bytes.length.toLocaleString('en-US'))&&row.includes(hash),name+' 字节数或 SHA-256 与报告不符');
}
for(const name of ['README.md','verification.md','BACKUPS.md','balance.md','../README.md']){
  for(const m of read(name).matchAll(/\]\(([^)]+)\)|(?:src|href)="([^"]+)"/g)){
    const link=new URL(m[1]||m[2],file(name));
    if(link.protocol==='file:')assert.ok(existsSync(link),name+' 的链接无效 '+link.href);
  }
}
const screens=new Set(Array.from(guide.matchAll(/src="(screens\/[^"]+\.png)"/g),m=>m[1]));
assert.equal(screens.size,9);
for(const name of screens){
  const png=readFileSync(file(name));
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[390,844],name);
}
console.log('三个离线文件、指南链接和九张截图均与交付记录一致');

for(const name of ['startup-first','startup-opening','startup']){
  const {stats,results,env}=report(name);
  assert.equal(env.rounds,20);
  assert.equal(results.length,2*env.rounds);
  for(const [build,metrics] of Object.entries(stats)){
    const rows=results.filter(r=>r.name===build);
    assert.equal(new Set(rows.map(r=>r.round)).size,env.rounds);
    for(const [metric,summary] of Object.entries(metrics)){
      const values=rows.map(r=>r[metric]).sort((a,b)=>a-b);
      for(const p of [50,75,95]){
        const value=values[Math.ceil(values.length*p/100)-1];
        assert.equal(Math.round(value),summary['p'+p],`${name} ${build} ${metric} P${p}`);
      }
    }
  }
}
const {before,after}=report('mix');
assert.deepEqual(before.cues,after.cues);
assert.deepEqual(before.cuts,after.cuts);
function gaps(record){
  const [reference,...themes]=record.results;
  assert.equal(reference.mode,'adaptive');
  assert.equal(themes.length,6);
  return themes.flatMap(({mode,scenes})=>{
    assert.equal(mode,'theme');
    assert.deepEqual(scenes.map(s=>s.name),reference.scenes.map(s=>s.name));
    return scenes.map(({lufs},i)=>Math.abs(lufs-reference.scenes[i].lufs));
  });
}
const a=gaps(before),b=gaps(after);
const mean=values=>(values.reduce((sum,x)=>sum+x,0)/values.length).toFixed(2);
assert.equal(a.length,18);
assert.deepEqual(before.results.map(r=>r.offset),after.results.map(r=>r.offset));
assert.deepEqual([mean(a),mean(b),Math.max(...b).toFixed(2),b.filter((v,i)=>v<a[i]).length],['9.72','0.77','2.51',17]);
console.log('三轮冷启动百分位与 18 组混音差值复算通过');

const inputs=process.argv.slice(2);
if(inputs.length){
  assert.equal(inputs.length,2,'同时提供七套方案的完整模拟结果及受控殿试结果');
  for(const [index,name] of ['after-cap','forced-palace'].entries()){
    const {engineCommit,...expected}=report(name);
    const actual=JSON.parse(readFileSync(inputs[index],'utf8'));
    assert.deepEqual(actual,expected,name+' 与对照版本 '+engineCommit+' 不一致');
    console.log(name,actual.seeds*actual.results.length,'场，所有分组汇总与存档一致');
  }
}
