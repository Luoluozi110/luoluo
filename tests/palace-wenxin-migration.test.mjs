import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Game} from '../js/engine/game.js';
import {synergyEffectText,talentEffectText} from '../js/ui/modals.js';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {applyProjectOverride} from '../js/engine/config.js';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const base=gameRules();
const trial=name=>applyProjectOverride(base,JSON.parse(readFileSync(
  new URL('docs/wenxinqi-review-20261227/execution/trials/'+name+'.json',repoRoot),'utf8')),{requireType:true});
const palace=trial('palace'),poem=trial('poetry');
const synergy=(cfg,id)=>cfg.synergies.find(s=>s.id===id);

test('当前值与三场回复折算试验分别读入，五级均保留作品得分与 v3 叠加规则',()=>{
  assert.deepEqual(base.talentById.get('T028').effect,{type:'palace_insp',value:3,startValue:4,scorePct:0});
  assert.deepEqual(palace.talentById.get('T028').effect,{type:'palace_insp',value:0,startValue:13,scorePct:0});
  const levels=cfg=>cfg['talent-upgrade'].T028.levels.map(({effect:e})=>[e.startValue+e.value,e.scorePct]);
  assert.deepEqual(levels(base),[[7,0],[8,.02],[10,.04],[11,.06],[13,.08]]);
  assert.deepEqual(levels(palace),[[13,0],[14,.02],[18,.04],[19,.06],[23,.08]]);
  for(const [id,entry,each] of [['S16',5,4],['S47',3,2]]){
    const meta={effectId:id+'-E1',stackGroup:'score:'+id+'-E1',stackMode:'add',type:'palace_insp'};
    assert.deepEqual(synergy(base,id).effects[0],{...meta,value:each,startValue:entry});
    assert.deepEqual(synergy(palace,id).effects[0],{...meta,value:0,startValue:entry+3*each});
  }
  assert.match(palace.talentById.get('T099').text,/殿试作品得分/);
  assert.doesNotMatch(palace.talentById.get('T099').text,/三场/);
  assert.match(talentEffectText(palace.talentById.get('T028')),/进入殿试，灵感 \+13/);
  assert.match(synergyEffectText(synergy(palace,'S48').effects[0]),/殿试作品得分 \+12%/);
});

test('诗魁殿声原版的诗胜心得适用于全程，24% 只作为独立殿试对照',()=>{
  const live=synergy(base,'S24'),poetry=synergy(poem,'S24');
  assert.equal(live.effects[0].value,.18);
  assert.equal(live.effects[1].type,'on_win_bonus');
  assert.equal(live.effects[1].resource,'insight');
  assert.equal(live.effects[1].value,3);
  assert.equal(poetry.effects.filter(e=>e.type==='palace_pct').reduce((sum,e)=>sum+e.value,0),.24);
  assert.ok(poetry.effects.every(e=>e.type!=='on_win_bonus'));
  assert.deepEqual(poetry.effects[0].when.styles,['shi']);
  assert.deepEqual(synergy(palace,'S24'),live);
  assert.deepEqual(poem.talentById.get('T028'),base.talentById.get('T028'));
});

test('真实三圈 runPalace 只开一场。正式四羁绊入场 25，旧补偿方案 43，满额时不溢出',async()=>{
  for (const [cfg,entry] of [[base,25],[palace,43],[poem,25]])for(const initial of [0,30,54]){
    const game=new Game(cfg,createUiAdapter({autoAnswer:true}),()=>0.2);
    game.start('bowen',{tutorial:true});
    Object.assign(game.s,{phase:'jinshi',routeIndex:192,inspiration:initial,inspirationMax:54,
      passive:['T028','T099','T033','T012','T034'].map(id=>structuredClone(cfg.talentById.get(id)))});
    let calls=0;
    game.doBattle=async opts=>{
      calls++;
      assert.equal(opts.isPalace,true);
      assert.equal(game.s.inspiration,Math.min(initial+entry,54));
      game.s.palaceWins+=1;
      return {result:'win',selfCalc:{total:100},oppCalc:{total:80}};
    };
    game.hiddenFinalEligibility=()=>({eligible:false});
    await game.runPalace();
    assert.equal(calls,1);
    assert.equal(game.s.endReason,'jinbang');
  }
});
