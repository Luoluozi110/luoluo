import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameRules} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {routePreview} from '../js/engine/route-preview.js';
const cfg=gameRules(), board=cfg.board;
const nop = new Proxy({}, {get:()=>()=>{}});
const g=new Game(cfg,nop,()=>.5);
g.start('bowen',{tutorial:true});
function at(i) {
  return {routeIndex:i,pos:i,ringId:board.routeCells[i].ring,phaseGateSeen:{},turn:1};
}

test('192 个起点的 1152 种移动均与真实逐步移动和跨门余步一致',async()=>{
  for (let i=0;i<board.routeSize;i++) {
    const start=at(i);
    const view=routePreview(board,start);
    assert.deepEqual(start,at(i));
    assert.equal(view.choices.length,6);
    for (const choice of view.choices) {
      Object.assign(g.s,at(i));
      let movement=await g.moveSteps(choice.steps);
      if (movement?.arrived==='gate') {
        assert.equal(view.next.steps,g.s.routeIndex-i);
        assert.equal(movement.remainingSteps,choice.steps-view.next.steps);
        assert.match(choice.hint,/试/);
        if (movement.remainingSteps) {
          g.s.phaseGateSeen[board.routeCells[g.s.routeIndex].phaseGate.phase]=true;
          movement=await g.moveSteps(movement.remainingSteps);
        }
      }
      if (movement==='palace') assert.equal(choice.type,'palace');
      else if (choice.type==='next') {
        assert.notEqual(g.s.ringId,start.ringId);
        assert.equal(choice.cellId,null);
        assert.ok(!choice.hint.includes(g.currentCell().name));
      } else {
        assert.equal(choice.cellId,board.route[g.s.routeIndex].cellId);
        assert.equal(choice.name,g.currentCell().name);
      }
    }
  }
});
test('定策、未揭圈、终局和支线只显示可公开的落点',()=>{
  const [gate]=routePreview(board,{...at(34),plannedMoveDice:4}).choices;
  assert.match(gate.hint,/秀才试，再走 2 步/);
  assert.equal(gate.cellId,board.route[38].cellId);
  const x=routePreview(board,at(70));
  assert.equal(x.choices[1].type,'gate');
  assert.equal(x.choices[2].type,'next');
  assert.equal(routePreview(board,at(191)).next.steps,1);
  assert.equal(routePreview(board,{...at(191),ringId:board.hiddenFinalRing.id}),null);
  assert.equal(routePreview(board,{...at(191),over:true}),null);
  const c=routePreview(board,{...at(16),sideQuest:{stage:'climax'}});
  assert.match(c.choices[0].hint,/支线决战/);
  const legacy={layout:'single_ring',branches:{abc:{cells:[70,88]}},cellById:new Map([[88,{name:'归途',type:'landmark'}]])};
  assert.ok(routePreview(legacy,{track:'branch',branchId:'abc',branchIndex:0}).choices.every(x=>x.cellId===88));
  const alternate={...board,route:board.route.map((x,i)=>({...x,cellId:i+300}))};
  assert.equal(routePreview(alternate,at(0)).choices[0].cellId,301);
});
