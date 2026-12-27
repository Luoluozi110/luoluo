import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {repoRoot,storedBlock} from './rules-fixture.mjs';
import {normalizeNumericRates} from '../js/engine/numeric.js';
import {signatureTriggered,signatureScoreMods} from '../js/engine/rules.js';

const raw={
  numericVersion:3,npcs:storedBlock('npcs'),'sidequest-npcs':storedBlock('sidequest-npcs'),
  'npc-mechanics':storedBlock('npc-mechanics')
};
const ordinary=(cfg,id)=>cfg.npcs.flatMap(t=>t.npcs).find(n=>n.id===id).mech.signature;
const side=cfg=>cfg['sidequest-npcs'].routes.biansai.final.secondary.same_second.mech.signature;
const signatures=cfg=>[ordinary(cfg,'fan_jieyuan'),ordinary(cfg,'npc_juren_1'),side(cfg),ordinary(cfg,'yuwen_yuan')];

test('固定加分封顶与比例上限分开换算，普通和支线对手均按骰数结算',async()=>{
  const mp=part=>import(new URL('feihuaqi-miniprogram/engine/'+part+'.js',repoRoot));
  const mpNumeric=await mp('numeric'),mpRules=await mp('rules');
  for(const [normalize,trigger,score] of [
    [normalizeNumericRates,signatureTriggered,signatureScoreMods],
    [mpNumeric.normalizeNumericRates,mpRules.signatureTriggered,mpRules.signatureScoreMods]
  ]){
    const cfg=normalize(structuredClone(raw));
    const caps=signatures(normalize(cfg)).map(x=>x.cap);
    assert.deepEqual(caps,[26,22,7,.10]);
    const expected=[[0,16,26,26],[0,14,22,22],[0,5,7,7]];
    for(const [i,signature] of signatures(cfg).slice(0,3).entries()){
      assert.equal(signature.template,'sig_dice_response');
      for(const [extraDice,points] of expected[i].entries()){
        const tri=trigger({mech:{signature},templates:cfg['npc-mechanics'],playerMove:{extraDice}});
        const total=wea=>score(tri,wea,signature,{extraDice}).flat.reduce((a,b)=>a+b.value,0);
        assert.equal(total({hit:false}),points,signature.name+' 加骰 '+extraDice);
        assert.equal(total({hit:true,retention:0}),0);
        assert.equal(total({hit:true,retention:.5}),Math.round(points/2));
      }
    }
  }
});

test('编辑器种子、导入、修改、导出、旧草稿和运行时使用同一封顶分',()=>{
  const src=readFileSync(new URL('feihua-editors/assets/js/common.js',repoRoot),'utf8');
  const storage=new Map(),window={GAME_NPCS:structuredClone(raw.npcs)};
  vm.runInNewContext(src,{window,localStorage:{getItem:key=>storage.get(key)??null}});
  const c=window.Common;
  const display=c.numericProjectToEditor(raw);
  assert.equal(ordinary({npcs:window.GAME_NPCS},'npc_juren_1').cap,22);
  assert.deepEqual(signatures(display).map(s=>s.cap),[26,22,7,.1]);
  assert.deepEqual(structuredClone(c.numericProjectToStorage(display)),raw);
  ordinary(display,'npc_juren_1').cap=19;
  side(display).cap=6;
  const exported=structuredClone(c.numericProjectToStorage(display));
  assert.deepEqual(signatures(exported).map(s=>s.cap),[26,19,6,1000]);
  assert.deepEqual(signatures(normalizeNumericRates(exported)).map(s=>s.cap),[26,19,6,.1]);
  const old=structuredClone(display);
  for(const s of signatures(old).slice(0,3))s.cap/=10000;
  const load=()=>{
    storage.set('feihua_editors_v1_npcs',JSON.stringify(old.npcs));
    storage.set('feihua_editors_v1_sidequest_npcs',JSON.stringify(old['sidequest-npcs']));
    return {npcs:c.load('npcs',null),'sidequest-npcs':c.load('sidequest_npcs',null)};
  };
  assert.deepEqual(signatures(load()).map(s=>s.cap),[26,19,6,.1]);
  Object.assign(old,load());
  assert.deepEqual(signatures(load()).map(s=>s.cap),[26,19,6,.1]);
});
