import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {repoRoot} from './rules-fixture.mjs';

const file=name=>JSON.parse(readFileSync(new URL('docs/wenxinqi-review-20261227/execution/measurements/'+name+'.json',repoRoot),'utf8'));
const sum=(rows,get)=>rows.reduce((s,r)=>s+get(r),0);
const total=o=>Object.values(o).reduce((a,b)=>a+b,0);
const source=file('board-and-palace'),sensitivity=file('sensitivity'),before=file('before-lian');
const reports=[before,source,sensitivity];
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
