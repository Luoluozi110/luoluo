import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rememberBattle,runRecap} from '../js/engine/run-recap.js';
import {repoRoot} from './rules-fixture.mjs';
const {projectSummary}=await import(new URL('feihuaqi-miniprogram/utils/engine-runtime.js',repoRoot));

test('无收据略去推荐，关键战保留实际得分和追加成本，双端使用同一记录',()=>{
  const state={turn:8};
  assert.deepEqual(runRecap(state),{play:null,suggestion:''});
  const session={npc:{name:'周小满'}};
  const extra={style:'ci',result:'win',mech:{wea:{hit:true}},receipt:{
    raw:[5,1],explanation:'破招生效。',spent:4,self:73,opponent:60}};
  rememberBattle(state,session,extra);
  state.turn++;
  rememberBattle(state,session,{...extra,mech:null,receipt:{...extra.receipt,self:56}});
  const recap=runRecap(JSON.parse(JSON.stringify(state)));
  assert.match(recap.play.line,/第 8 回合.*周小满.*词.*追加耗费 4 灵感.*73 比 60 胜/);
  assert.match(recap.suggestion,/2 场追加/);
  const data=projectSummary({recap,dims:[{key:'art',name:'艺',score:22}]});
  assert.equal(data.highlight,recap.play.line);
  assert.equal(data.explanation,'破招生效。');
  assert.equal(data.sixDim[0].score,22);
});

test('单骰建议只在至少两次真实单骰取胜且尚未追加时出现',()=>{
  const state={turn:1};
  const add=(result,raw=[4])=>rememberBattle(state,{npc:{name:'同窗'}},{style:'shi',result,
    receipt:{raw,explanation:'单骰。',spent:0,self:42,opponent:42}});
  add('win');add('draw');add('lose');
  assert.equal(runRecap(state).suggestion,'');
  add('win');
  assert.match(runRecap(state).suggestion,/2 场单骰取胜/);
  add('lose',[5,1]);
  assert.equal(runRecap(state).suggestion,'');
});
