// 在临时导出的旧版目录运行对照，绝不向正式存档写第二份结果。
// node tests/battle-parity.mjs <旧版网页根目录>
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {Game} from '../js/engine/game.js';
import {gameRules} from './rules-fixture.mjs';
if(!process.argv[2]) throw new Error('请传入旧版网页根目录');
const {Game:Previous}=await import(pathToFileURL(resolve(process.argv[2],'js/engine/game.js')));
const cfg=gameRules(), oldCfg=gameRules();
const ui = new Proxy({}, {get:()=>()=>{}});
const cases = [
  [], [{type:'dice_plus',value:2}], [{type:'dice_mult',value:7}],
  [{type:'dice_transform',mode:'low_lift',value:1},{type:'dice_transform',mode:'lowest_to'}],
  [{type:'dice_transform',mode:'polarize'}], [{type:'fixed_dice',value:25}],
  [{type:'dice_transform',mode:'first_floor',floor:5}],
  [{type:'extra_dice_pct',value:.06},{type:'dice_pattern',pattern:'pair',value:.18}],
];
function outcome(Engine,cfg,school,seed,style,pips,effects) {
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const g=new Engine(cfg,ui,rand);
  g.start(school,{tutorial:true});
  g.s.passive=[];g.s.active=[];
  const npc=cfg.npcs[0].npcs[seed%cfg.npcs[0].npcs.length];
  const session=g.createSession({npc});
  session.usedActive=effects.map((effect,i)=>({id:'test'+i,name:'样本'+i,effect}));
  const out=session.resolve(style,session.manners[0],pips);
  return {out,next:rand()};
}
let n=0;
for(const school of cfg.schools.map(s=>s.id))for(const style of ['shi','ci','lian']){
  for(const effects of cases)for(let i=0;i<18;i++){
    const pips=[1+i%6,1+(i+1)%6,1+(i+3)%6].slice(0,1+Math.floor(i/6));
    const args=[school,100042+n,style,pips,effects];
    assert.deepEqual(outcome(Game,cfg,...args),outcome(Previous,oldCfg,...args));
    n++;
  }
}
console.log('新旧结算明细及后续随机数逐项一致',n,'组');
