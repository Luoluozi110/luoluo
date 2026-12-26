import test from 'node:test';
import assert from 'node:assert/strict';
import {gameRules,repoRoot} from './rules-fixture.mjs';
import {Game} from '../js/engine/game.js';
import {talentEffectText,synergyEffectText} from '../js/ui/modals.js';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const cfg=gameRules();

test('三圈单场的主考、文心和升级文案显示结算中的入场资源与作品得分',()=>{
  const pool=cfg.npcs.find(g=>g.isFinal);
  assert.equal(pool.battles,1);
  assert.equal(pool.npcs.length,4);
  assert.match(pool.desc,/只论一场/);
  for (const id of ['T028','T099']){
    const t=cfg.talentById.get(id);
    assert.doesNotMatch(t.text,/三场|每场/);
    for (const {effect} of cfg['talent-upgrade'][id].levels){
      const text=talentEffectText({effect});
      assert.ok(text.includes('进入殿试，灵感 +'+(effect.startValue ?? effect.startInspiration)),text);
      if(id==='T028')assert.ok(text.includes('殿试开场，灵感 +'+effect.value),text);
      const rate=id==='T028'?effect.scorePct:effect.value;
      if(rate)assert.ok(text.includes('殿试作品得分 +'+Math.round(rate*100)+'%'),text);
    }
  }
  const proof=cfg.synergies.find(s=>s.id==='S24');
  assert.match(synergyEffectText(proof.effects[0]),/殿试作品得分 \+18%（限诗体）/);
  assert.match(synergyEffectText(proof.effects[1]),/诗战获胜，心得 \+3/);
});

test('诗魁殿声、倚声双绝和声传井巷在日常论战取胜后确实发心得，换体或落败不发',()=>{
  const growth=(syn,style,result,enabled,free=Infinity)=>{
    const g=new Game(cfg,createUiAdapter({autoAnswer:true}),()=>0.3);
    g.start('bowen',{tutorial:true});
    g.s.passive=syn.members.map(id=>structuredClone(cfg.talentById.get(id)));
    // 恒定文心，只对照是否允许这条羁绊。
    if (!enabled) g.synergySet=()=>[];
    else assert.ok(g.synergySet().some(s=>s.id===syn.id));
    g.s.attrs.xue=30; // 预留心得容量，避免初始学力的上限截断奖励。
    const before=structuredClone(g.s.attrs);
    const a=g.ensureAbilityState(),session={isPalace:false};
    a.insight=Math.max(0,g.insightCap()-free);
    const prev=a.insight;
    g.applyAbilityBattleGrowth(session,{style,result,dicePips:[3],talentTriggers:[]});
    const {nominal,actual,overflow}=session.resourceReceipt.insight;
    assert.equal(actual,Math.min(nominal,free));
    assert.equal(actual,a.insight-prev);
    assert.equal(overflow,nominal-actual);
    return [nominal,g.s.attrs[style]-before[style]];
  };
  for (const [id,style,bonus] of [['S24','shi',3],['S02','ci',3],['S39','ci',2]]){
    const syn=cfg.synergies.find(s=>s.id===id);
    assert.ok(syn.desc.includes('心得 +'+bonus));
    for (const [s,result,delta] of [[style,'win',bonus],[style,'lose',0],[style==='shi'?'ci':'shi','win',0]]){
      for (const free of [Infinity,1,0]){
        const a=growth(syn,s,result,true,free),b=growth(syn,s,result,false,free);
        assert.deepEqual([a[0]-b[0],a[1]-b[1]],[delta,0],id+' '+s+' '+result);
      }
    }
  }
});
