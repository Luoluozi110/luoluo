import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../js/engine/game.js';
import {applyProjectOverride} from '../js/engine/config.js';
import {deserializeRun,serializeRun} from '../js/engine/save.js';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {createRunRandom} from '../js/engine/run-random.js';
const project=()=>JSON.parse(readFileSync(new URL('feihua-content.json',repoRoot),'utf8'));
function setup(cfg=gameRules()){
  const stages=[];
  const game=new Game(cfg,{onState(){},toast(){},floatAttrs(){},floatInspiration(){},
    async showStageChange(gate){stages.push(gate);}, async showResult(){}},createRunRandom(31));
  game.start('bowen',{tutorial:true});
  game.doBattle=async()=>{};
  return {game,stages};
}
const save=g=>JSON.parse(JSON.stringify(serializeRun(g)));
for(const [id,choiceId,mark,prop,attr,amount,cost] of [
  ['E006','return_pen','还笔','empty_rest','si',3,5],
  ['E006','keep_pen','留笔','faded_pen','bi',4,7],
  ['E012','read_on','添油','lamp','xue',4,6],
  ['E012','rest','掩卷','leaf',null,0,0]
])test(id+' '+choiceId+' 变序后正确配对，经过 36 不消耗，换圈一次且成卷不重发奖励',async()=>{
  const {game:g}=setup();
  const ev=g.cfg.events.find(e=>e.id===id);
  ev.choices.reverse();
  const index=ev.choices.findIndex(c=>c.choiceId===choiceId);
  assert.ok(index>=0);
  const start=structuredClone(g.s.attrs);
  const insp=g.s.inspiration;
  await g.applyEventChoice(ev,index);
  if(attr) start[attr]+=amount;
  assert.deepEqual(g.s.attrs,start);
  assert.equal(g.s.inspiration,insp-cost);
  const {game:continued,stages}=setup();
  continued.s=deserializeRun(save(g),continued.cfg).state;
  continued.rehydrate();
  for(const gate of continued.cfg.board.phaseGates) await continued.doBattleCell({phaseGate:gate});
  assert.deepEqual(stages.map(stage=>stage.echoes.length),[0,1,0]);
  const hit=stages[1].echoes[0];
  assert.deepEqual([hit.choiceId,hit.mark,hit.prop],[choiceId,mark,prop]);
  assert.deepEqual(continued.s.attrs,start);
  assert.equal(continued.s.inspiration,insp-cost);
  const {game:last}=setup();
  last.s=deserializeRun(save(continued),last.cfg).state;
  last.rehydrate();
  const rand=last.rand.snapshot();
  assert.deepEqual(last.consumeNarrativeEchoes(),[]);
  const {endScroll}=await last.endGame('fengbi');
  assert.deepEqual(last.rand.snapshot(),rand);
  assert.equal(endScroll.imprints.length,1);
  assert.equal(endScroll.imprints[0].choiceId,choiceId);
  assert.equal(endScroll.imprints[0].note,hit.note);
  assert.deepEqual(last.s.attrs,start);
  assert.equal(last.s.inspiration,insp-cost);
});

test('缺编号的旧档即使文字相同也走中性回声，未到换圈不提前编写小记',async()=>{
  const {game}=setup();
  await game.applyEventChoice(game.cfg.events.find(e=>e.id==='E006'),0);
  const raw=save(game);
  delete raw.state.narrativeState.eventChoices[0].choiceId;
  const next=setup().game;
  next.s=deserializeRun(raw,next.cfg).state;
  next.rehydrate();
  const [hit]=next.consumeNarrativeEchoes();
  assert.equal(hit.mark,'');
  assert.doesNotMatch(hit.text,/包袱|空着|褪色|舍不得/);
  assert.deepEqual((await next.endGame('fengbi')).endScroll.imprints,[]);
  assert.deepEqual((await game.endGame('fengbi')).endScroll.imprints,[]);
});

test('官方 26 工程完整匹配可补充新版选项，自定义内容不猜，重复编号拒绝',()=>{
  const base=gameRules(),p=project();
  p._version=26;
  for (const event of p.events) for (const choice of event.choices||[]) delete choice.choiceId;
  for (const chain of p.narrative.echoChains) delete chain.branches;
  const old=applyProjectOverride(base,p);
  assert.equal(old.events.find(e=>e.id==='E006').choices[0].choiceId,'return_pen');
  const choices=p.events.find(e=>e.id==='E006').choices;
  assert.equal(choices[0].choiceId,undefined);
  choices[0].text='我的新选择';
  const custom=applyProjectOverride(base,p);
  assert.equal(custom.events.find(e=>e.id==='E006').choices[0].choiceId,undefined);
  choices[0].choiceId=choices[1].choiceId='same';
  assert.throws(()=>applyProjectOverride(base,p),/choiceId/);
});
