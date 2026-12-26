import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadConfig, applyProjectOverride, normalizeConfig, validateProject} from '../js/engine/config.js';
import {Game} from '../js/engine/game.js';
import {serializeRun, deserializeRun} from '../js/engine/save.js';

const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const project = () => JSON.parse(file('feihua-content.json'));
const strict = {requireType:true};
const merge = (base, patch) => applyProjectOverride(base,patch,strict);
async function local() {
  const fetch = globalThis.fetch;
  globalThis.fetch = async name => ({ok:true,text:async()=>file(name)});
  try { return await loadConfig(); }
  finally { globalThis.fetch = fetch; }
}
function game(config, onQuiz) {
  const ui = new Proxy({showQuiz:onQuiz}, {get:(obj,key)=>obj[key] || (()=>{})});
  const g = new Game(config,ui,()=>.01);
  g.start('bowen',{tutorial:true});
  return g;
}

test('本地 → 完整云端工程 → 自定义补丁，输入、基点和所有派生索引均稳定', async()=>{
  const base=await local(), raw=project();
  const original=JSON.stringify(raw);
  assert.equal(validateProject(raw).ok,true);
  const a=merge(base, raw), b=merge(a, raw);
  const q={_type:raw._type,numericVersion:raw.numericVersion,questions:raw.questions.slice(0,2)};
  const c=merge(b,q);
  assert.equal(JSON.stringify(raw),original);
  const pristine=normalizeConfig(project());
  for (const layer of [a,b,c]) {
    assert.equal(layer.attrs.talentDropRate,base.attrs.talentDropRate);
    assert.equal(layer.talentById.get('T032').effect.fillRatio,.5);
    assert.deepEqual(layer.talents,pristine.talents);
    assert.deepEqual(layer.npcs,pristine.npcs);
    assert.equal(layer.talentById.size,61);
    assert.equal(layer.talents.length,61);
    assert.ok(layer.sidequests.routeById instanceof Map);
    assert.equal(normalizeConfig(layer),layer);
  }
  assert.equal(c.questions.length,2);
  c.questions[0].options[0]='只改运行值';
  assert.equal(JSON.stringify(raw),original);
  assert.deepEqual(a.questions,b.questions);
  assert.notEqual(c.questions[0].options[0],q.questions[0].options[0]);
});

test('由真实对局抽出新题，活跃局仍使用旧题，保存的局面可以读回',async()=>{
  const base=await local(), raw=project();
  const seen=[];
  const capture=q=>{seen.push(q.stem);return {index:q.answer};};
  const old=game(base,capture);
  const saved=serializeRun(old);
  const newQuestion={...raw.questions[0],stem:'【出卷回归】客船夜泊何处？'};
  const next=merge(base,{_type:raw._type,numericVersion:3,questions:[newQuestion]});
  const fresh=game(next,capture);
  await old.doQuiz({type:'quiz'});
  await fresh.doQuiz({type:'quiz'});
  assert.notEqual(seen[0],newQuestion.stem);
  assert.equal(seen[1],newQuestion.stem);
  const resumed=deserializeRun(saved,next);
  assert.equal(resumed.ok,true,resumed.reason);
  assert.equal(resumed.state.turn,0);
  assert.equal(resumed.state.school.id,old.s.school.id);
});

test('坏工程无法污染上一层，外部工程拒绝错版、浮点基点和伪类型，内部补丁继承版本',async()=>{
  const base=await local(), raw=project(), good=merge(base,raw);
  const saved=JSON.stringify(raw);
  assert.throws(()=>merge(good,{...raw,numericVersion:2}),/数值版本/);
  assert.throws(()=>merge(good,{_type:raw._type,questions:raw.questions}),/数值版本/);
  assert.throws(()=>merge(good,{...raw,_type:'bad'}),/_type/);
  assert.throws(()=>merge(good,{...raw,attrs:{...raw.attrs,talentDropRate:.2}}),/talentDropRate/);
  const patch=applyProjectOverride(good,{questions:raw.questions.slice(0,3)});
  assert.equal(patch.questions.length,3);
  assert.equal(good.questions.length,raw.questions.length);
  assert.equal(JSON.stringify(raw),saved);
  assert.equal(patch.attrs.talentDropRate,good.attrs.talentDropRate);
});

test('支线人物的机制比例和主线一样只换算一次',()=>{
  const raw=project();
  const route=Object.values(raw['sidequest-npcs'].routes)[0];
  route.npcs={guide:structuredClone(route.climax)};
  const npc=route.npcs.guide;
  npc.mech={...npc.mech, intentBias:300};
  const cfg=normalizeConfig(raw);
  assert.equal(Object.values(Object.values(cfg['sidequest-npcs'].routes)[0].npcs)[0].mech.intentBias,.03);
});

test('普通文心与支线可分别覆盖，跨池引用依照当前工程检查，错误补丁不污染任何输入',async()=>{
  const raw=project(),base=await local();
  const header={_type:raw._type,numericVersion:raw.numericVersion};
  const a={...header,talents:raw.talents,synergies:raw.synergies,'talent-upgrade':raw['talent-upgrade']};
  const b={...header,'sidequest-talents':raw['sidequest-talents'],synergies:raw.synergies};
  const pristine=JSON.stringify([a,b]);
  const current=merge(merge(base,a),b);
  assert.ok(current.talentById.has('T041'));
  assert.ok(current.talentById.has('T028'));
  const bad=structuredClone(a);
  bad.synergies[0].members[0]='T_MISSING';
  assert.throws(()=>merge(current,bad),/T_MISSING/);
  assert.throws(()=>merge(current,{...a,'sidequest-talents':null}),/sidequest-talents|T041/);
  const noSide=structuredClone(b);
  noSide['sidequest-talents'].talents=[];
  assert.throws(()=>merge(current,noSide),/T041/);
  assert.equal(JSON.stringify([a,b]),pristine);
  assert.ok(current.talentById.has('T041'));
});
