// 受控殿试实验。刻意放入新档无法稳定获得的文心，不能据此估算正常玩家的胜率。
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {Game,Reincarnate} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {applyProjectOverride} from '../js/engine/config.js';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const base=gameRules();
const getCfg=variant=>variant==='original'?base:applyProjectOverride(base,JSON.parse(readFileSync(
  new URL('docs/wenxinqi-review-20261227/execution/trials/'+variant+'.json',repoRoot),'utf8')),{requireType:true});
const groups=[
  {id:'reply',members:['T028'],initial:0},
  {id:'poet',members:['T099','T012'],initial:12},
  {id:'stack',members:['T028','T099','T033','T012','T034'],initial:0},
  {id:'cap',members:['T028','T099','T033','T012','T034'],initial:35}
];
const results=[],seeds=1000,attr=22;
const storage=new Map();
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const output=process.argv[2];
for (const variant of ['original','palace','poetry']){
  const cfg=getCfg(variant);
  for (const group of groups)for (const policy of ['hold','low']){
    let wins=0,extra=0,score=0,opp=0,entry,paid=0;
    const foes={};
    for(let seed=1;seed<=seeds;seed++){
      storage.clear();
      Reincarnate.reset();
      storage.set('feihua_album','{"stats":{"games":1}}');
      const ui=createUiAdapter({autoAnswer:true});
      const g=new Game(cfg,ui,createRunRandom(seed));
      g.start('bowen');
      Object.assign(g.s,{routeIndex:192,phase:'jinshi',inspiration:group.initial,inspirationMax:54,
        passive:group.members.map(id=>structuredClone(cfg.talentById.get(id)))});
      for (const k in g.s.attrs)g.s.attrs[k]=attr;
      const start=g.doBattle.bind(g);
      g.doBattle=options=>{
        assert.ok(options.isPalace);
        entry ??= g.s.inspiration;
        assert.equal(g.s.inspiration,entry);
        return start(options);
      };
      ui.runBattle=s=>{
        paid+=entry-g.s.inspiration;
        const foe=s.npc.id||s.npc.name;
        foes[foe]=(foes[foe]||0)+1;
        const manner=s.manners.reduce((a,b)=>s.affinityOf(b)>s.affinityOf(a)?b:a);
        const dice=s.dice;
        let v=dice.first(dice.begin('shi',manner).revision);
        if(policy==='low'&&v.pips[0]<=2&&v.canExtra&&v.after>=3){
          v=dice.append(v.revision);extra++;
        }
        const out=dice.finish(v.revision);
        if(out.result==='win')wins++;
        score+=out.selfCalc.total;
        opp+=out.oppCalc.total;
        return out;
      };
      ui.askHiddenFinal=()=>false;
      await g.runPalace();
      assert.equal(g.s.palaceDone,1);
      assert.ok(g.s.over);
    }
    assert.equal(Object.values(foes).reduce((a,b)=>a+b,0),seeds);
    assert.ok(Number.isFinite(score) && Number.isFinite(opp) && score>0 && opp>0);
    results.push({variant,group:group.id,policy,entry,fee:paid/seeds,extra,wins,score,opp,foes});
    console.log(variant,group.id,policy,entry,extra,wins,score/seeds);
  }
}
if(output)writeFileSync(output,JSON.stringify({seeds,attr,groups,results},null,2)+'\n');
console.log('verified',seeds*results.length,'palace battles');
