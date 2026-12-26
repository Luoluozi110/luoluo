import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../js/engine/game.js';
import {normalizeConfig} from '../js/engine/config.js';
import {npcDifficultyRole, poolForOnboarding} from '../js/engine/npc-selection.js';

const raw=JSON.parse(readFileSync(new URL('../feihua-content.json',import.meta.url),'utf8'));
const cfg=normalizeConfig(raw);
const challenge=cfg.events.find(ev=>ev.id==='E029');
const opponents=cfg.npcs.flatMap(t=>t.npcs);
const role=npc=>npcDifficultyRole(opponents.find(n=>n.id===npc.id));
const ui=new Proxy({}, {get:(obj,key)=>obj[key] || (()=>{})});
function make(p=.81) {
  const g=new Game(cfg,ui,()=>p);
  g.start('bowen',{tutorial:true});
  g.s.turn=4;
  g.s.pos=g.s.routeIndex=17;
  g.s.onboarding.enabled=true;
  return g;
}
test('通过落格和 E029 进入的前两次论战均按实际角色池选人', async()=>{
  const seen=new Set();
  for(const p of [0,.05,.17,.27,.49,.56,.62,.81,.9,.999]) {
    for(const viaEvent of [false,true]) {
      const g=make(p);
      const calls=[];
      g.doBattle=async opts=>{calls.push(opts);return 'lose';};
      const play=()=>viaEvent?g.runChallenge(challenge):g.resolveCell();
      await play();
      g.s.onboarding.battleCount=1;
      await play();
      assert.equal(calls.length,2);
      assert.equal(role(calls[0].npc),'tutorial',calls[0].npc.name);
      assert.ok(['tutorial','basic'].includes(role(calls[1].npc)));
      assert.equal(calls[0].onboardingContext.battleCount,0);
      assert.equal(calls[1].onboardingContext.battleCount,1);
      seen.add(calls[0].npc.id);
    }
  }
  assert.ok(seen.size>1);
});
test('奇遇连战每次结算重算场次，普通首败点拨每阶段最多一次',async()=>{
  const g=make(.81);
  const count=[];
  g.ui=new Proxy({runBattle:async session=>{
    count.push(session.onboardingContext?.battleCount);
    const out=session.resolve('shi',session.manners?.[0] || 'wanyue',[1]);
    out.result='lose';
    return out;
  }},{get:(obj,key)=>obj[key]||(()=>{})});
  const before=g.s.inspiration;
  await g.runChallenge({...challenge,challenge:{...challenge.challenge,battles:2}});
  assert.deepEqual(count,[0,1]);
  assert.equal(g.s.onboarding.battleCount,2);
  assert.equal(g.s.onboarding.lossAidUsedByPhase.child,true);
  assert.equal(g.s.inspiration,before+2*(cfg.inspiration.battleCost+cfg.inspiration.battleLoseExtra)+2);
});
test('秀才首门、支线接管、主动关闭、候选不足及殿试都保留原有边界',async()=>{
  const g=make(.99);
  let options;
  g.doBattle=async opts=>{options=opts;return 'lose';};
  await g.doBattleCell(cfg.board.mainRing[36]);
  assert.equal(options.onboardingContext.isFirstXiucaiGate,true);
  assert.equal(role(options.npc),'basic');
  const h=make();
  h.s.sideQuest={stage:'climax'};
  h.doSideQuestClimax=async (cell,npc,context)=>{options={npc,context};return true;};
  await h.resolveCell();
  assert.equal(role(options.npc),'tutorial');
  assert.equal(options.context.battleCount,0);
  const fallback=[{id:'backup',difficultyRole:'advanced'}];
  assert.equal(poolForOnboarding(h,{id:'custom',npcs:fallback},{battleCount:0})[0].id,'backup');
  assert.equal(h.pickNpc(true).tierId,'zhukaoguan');
  h.s.sideQuest=null;
  h.s.onboarding.disabledByPlayer=true;
  h.doBattle=g.doBattle;
  await h.resolveCell();
  assert.equal(options.onboardingContext,null);
  assert.equal(role(options.npc),'advanced');
});

function offer(ids, rand=0) {
  const g=make(rand);
  const talent=id=>cfg.talentById.get(id);
  g.s.passive=['T004','T009'].map(talent);
  const talents=ids.map(talent);
  g.cfg={...cfg,talents,synergies:ids.map(id=>({members:['T004','T009',id]}))};
  g.s.turn=3;
  return g;
}
test('真实羁绊补位不会越过 T030 门槛，5/6 回合边界与直接掉落一致',()=>{
  const g=make(0);
  g.s.turn=3;
  g.s.passive=['T004','T009'].map(id=>cfg.talentById.get(id));
  assert.ok(!g.talentDropCandidates(2).some(t=>t.id==='T030'));
  const h=offer(['T001','T002','T030']);
  h.s.turn=5;
  assert.deepEqual(h.talentDropCandidates().map(t=>t.id),['T001','T002']);
  h.s.turn=6;
  assert.deepEqual(h.talentDropCandidates().map(t=>t.id),['T001','T030']);
});
test('T033 只在三圈的中圈及以后、五胜、未扩容时出现，兼容旧双圈',()=>{
  const g=offer(['T033']);
  for (const [phase,ring] of [['child','outer'],['xiucai','outer'],['juren','middle'],['jinshi','inner']]) {
    for (const wins of [4,5]) for(const used of [true,false]) {
      g.s.phase=phase;g.s.ringId=ring;g.s.battle.win=wins;
      g.s.talentState.flags.inspiration_capacity=used;
      const allowed=ring!=='outer'&&wins===5&&!used;
      assert.equal(g.randomTalent()?.id,allowed?'T033':undefined);
      assert.equal(g.talentDropCandidates().length,Number(allowed));
    }
  }
  g.cfg={...g.cfg,board:{...g.cfg.board,layout:'double_ring'}};
  assert.equal(g.randomTalent(),null);
  g.s.phase='lap2';
  assert.equal(g.randomTalent().id,'T033');
});
test('补位对来源、已持有、互斥、灵感、空池、重复候选均作相同过滤',()=>{
  const g=offer(['T001','T002','T031','T032','T034','T004']);
  const restricted=['album','sidequest'].map(source=>({id:source,source,kind:'passive'}));
  g.cfg.talents.push(...restricted);
  g.cfg.talentById=new Map(g.cfg.talents.map(t=>[t.id,t]));
  g.cfg.synergies.push(...restricted.map(t=>({members:['T004',t.id]})));
  g.s.turn=12;
  g.s.inspiration=19;
  assert.deepEqual(g.talentDropCandidates(5).map(t=>t.id),['T001','T002']);
  g.s.inspiration=18;
  assert.deepEqual(g.talentDropCandidates().map(t=>t.id),['T001','T031']);
  g.s.passive.push(cfg.talentById.get('T031'));
  assert.deepEqual(g.talentDropCandidates().map(t=>t.id),['T001','T032']);
  g.s.talentState.flags.inspiration_capacity=true;
  assert.deepEqual(g.talentDropCandidates().map(t=>t.id),['T001','T002']);
  assert.equal(g.randomTalent(undefined,['T001','T002']),null);
  assert.deepEqual(g.talentDropCandidates(0),[]);
});
