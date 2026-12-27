import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {repoRoot} from './rules-fixture.mjs';

const file=name=>JSON.parse(readFileSync(new URL('docs/wenxinqi-review-20261227/execution/measurements/'+name+'.json',repoRoot),'utf8'));
const sum=(rows,get)=>rows.reduce((s,r)=>s+get(r),0);
const total=o=>Object.values(o).reduce((a,b)=>a+b,0);
const source=file('board-and-palace'),sensitivity=file('sensitivity'),before=file('before-lian');
const reports=[before,source,sensitivity];
test('v28 追加骰响应复测，保守和克制策略完全不变，各组按同一千个种子比较',()=>{
  const prev=file('before-cap'),current=file('after-cap');
  assert.equal(prev.version,28);
  assert.equal(current.version,28);
  assert.equal(prev.seeds,1000);
  assert.equal(current.seeds,prev.seeds);
  assert.equal(current.accuracy,prev.accuracy);
  assert.deepEqual(prev.results,source.results.filter(r=>r.variant==='original'));
  assert.deepEqual(current.policies,prev.policies);
  const expected={
    original:[8993,7847,5435,529,27239], 'early-four':[8989,7644,5225,557,36633],
    interactive:[8952,7047,4622,543,47540], 'qishi-test':[8993,7728,5105,504,27239],
    'extra-four':[8996,8007,5625,557,27239],palace:[8993,7847,5435,529,27239],poetry:[8993,7847,5435,529,27239]
  };
  assert.deepEqual(new Set(current.variants),new Set(Object.keys(expected)));
  assert.equal(sum(current.results,x=>x.seeds),63000);
  for(const v of current.variants){
    const rows=current.results.filter(r=>r.variant===v);
    assert.equal(rows.length,9);
    assert.deepEqual(new Set(rows.map(x=>x.school+'/'+x.policy)),new Set(prev.results.map(x=>x.school+'/'+x.policy)));
    assert.deepEqual([...[1,2,3].map(i=>sum(rows,x=>x.gates[i].reached)),sum(rows,x=>x.endings.jinbang),sum(rows,x=>x.encounters)],expected[v]);
    for(const row of rows){
      assert.equal(row.gates[0].reached,row.seeds);
      assert.equal(total(row.endings),row.seeds);
      assert.equal(total(row.fengbi),row.endings.fengbi);
      assert.equal(total(row.selected),row.battles);
      assert.equal(total(row.npcStyles),row.battles);
      assert.equal(row.repeated,0);
      assert.equal(row.gates[3].reached,row.endings.jinbang+row.endings.palace);
      if(v==='original' && row.policy!=='low')assert.deepEqual(row,prev.results.find(p=>p.school===row.school&&p.policy===row.policy));
    }
    if(v==='original'){
      assert.deepEqual(['battles','wins','extra','echoEligible','echoHits'].map(k=>sum(rows,x=>x[k])),[131089,25718,11547,2867,2546]);
    }
  }
});
test('七万二千局均按流派、策略和门槛分组，封笔与胜负总数闭合',()=>{
  for (const r of reports){
    assert.equal(r.seeds,1000);
    assert.equal(r.numericVersion,3);
    assert.equal(r.variants.length*9,r.results.length);
    const unique=new Set();
    for(const x of r.results){
      unique.add([x.variant,x.policy,x.school].join('/'));
      assert.equal(total(x.endings),x.seeds);
      assert.equal(total(x.fengbi),x.endings.fengbi);
      assert.equal(total(x.selected),x.battles);
      assert.equal(total(x.npcStyles),x.battles);
      assert.equal(x.gates.at(-1).reached,x.endings.jinbang+x.endings.palace);
      assert.equal(x.repeated,0);
      assert.ok(x.echoHits<=x.echoEligible);
      assert.equal(x.gates[0].reached,x.seeds);
      for(const style of ['shi','ci','lian'])assert.ok(x.selected[style]<=x.eligible[style]);
      x.gates.forEach((g,i)=>{
        assert.ok(g.reached<=(x.gates[i-1]?.reached??x.seeds));
        const [p10,p50,p90]=g.inspiration;
        assert.ok(p10<=p50&&p50<=p90);
      });
    }
    assert.equal(unique.size,r.results.length);
  }
  assert.equal(sum(reports.flatMap(r=>r.results),x=>x.seeds),72000);
  assert.equal(sum(before.results,x=>x.npcStyles.lian||0),0);
  const expected={
    original:[8993,7849,5436,529,27239],interactive:[8952,7048,4623,547,47540],
    'early-four':[8989,7645,5226,561,36633],'qishi-test':[8993,7729,5106,502,27239],
    'extra-four':[8996,8008,5627,557,27239]
  };
  for(const v of [...source.variants,...sensitivity.variants]){
    const rows=[...source.results,...sensitivity.results].filter(x=>x.variant===v);
    assert.deepEqual([...[1,2,3].map(i=>sum(rows,x=>x.gates[i].reached)),sum(rows,x=>x.endings.jinbang),sum(rows,x=>x.encounters)],expected[v]||expected.original);
    if(v==='original'){
      assert.equal(sum(rows,x=>x.npcStyles.lian),10456);
      assert.equal(sum(rows,x=>x.battles),131117);
    }
  }
});

test('二万四千场受控殿试同组对手相同，附加费用与上限单独统计',()=>{
  const report=file('forced-palace');
  const {seeds,results}=report;
  assert.equal(results.length*seeds,24000);
  for(const row of results){
    const base=results.find(x=>x.variant==='original'&&x.group===row.group&&x.policy===row.policy);
    assert.deepEqual(row.foes,base.foes);
    assert.equal(total(row.foes),seeds);
    assert.equal(row.fee,2);
    assert.ok(row.wins>=0&&row.wins<=seeds);
    assert.ok(row.entry<=54);
    if(row.group==='cap')assert.equal(row.entry,54);
    if(row.group==='stack'&&row.policy==='low'){
      assert.equal(row.wins,row.variant==='poetry'?564:458);
      assert.equal(row.entry,row.variant==='palace'?43:25);
    }
  }
});
