import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from './dom-fixture.mjs';
import {createNotebook} from './offline-notebook.mjs';

function setup() {
  const dom=new JSDOM('<section><button data-setting-back>返回</button></section><button id="btConfirm"></button>',{
    url:'https://offline.invalid/',runScripts:'outside-only'
  });
  const w=dom.window,doc=w.document;
  const notes=w.eval('('+createNotebook.toString()+')(28)');
  let saved;
  w.Blob=Blob;
  w.URL.createObjectURL=b=>{saved=b;return 'blob:local';};
  w.HTMLAnchorElement.prototype.click=()=>{};
  const panel=doc.querySelector('section');
  notes.mount(panel,false);
  const click=q=>doc.querySelector(q).click();
  return {w,doc,notes,click,read:async()=>{click('[data-notes-export]');return JSON.parse(await saved.text());}};
}

test('未开启不改变 UI 或存储，记录与收笔动作可随时停止，个人信息不写入导出',async()=>{
  const {w,doc,notes,click,read}=setup();
  try{
    const secret='不应外泄的测试名号';
    const state={school:{id:'qishi'},phase:'xiucai',turn:9,inspiration:28,playerName:secret,saveCode:secret};
    const ui={
      showEvent:async ev=>ev.answer,showStageChange:gate=>gate.id,showPalaceIntro:()=>7,
      runBattle:async()=>({result:'win',receipt:{style:'shi',spent:0,left:28,moves:[],explanation:secret}}),
      showResult:s=>s.flag
    };
    const original={...ui};
    assert.equal(notes.observe(ui,()=>state),ui);
    assert.deepEqual(ui,original);
    assert.ok(doc.querySelector('[data-notes-export]').hidden);
    click('[data-notes-toggle]');
    notes.observe(ui,()=>state);
    notes.enter(state,2801,true);
    click('#btConfirm');
    assert.equal(await ui.showEvent({id:'E006',choices:[{choiceId:'return_pen',text:secret}],answer:0}),0);
    assert.equal(await ui.showEvent({id:secret,choices:[{choiceId:secret}],answer:0}),0);
    assert.equal(ui.showStageChange({id:secret,echoes:[{choiceId:'rest'},{choiceId:secret}]}),secret);
    assert.equal(ui.showPalaceIntro(null,null,null,null,[{choiceId:'keep_pen'}]),7);
    assert.equal((await ui.runBattle({practice:false})).receipt.explanation,secret);
    assert.equal(ui.showResult({flag:secret}),secret);
    click('[data-notes-toggle]');
    click('#btConfirm');
    const out=await read();
    assert.deepEqual(out.events.map(e=>e.action),['menu','resume','finish','event','event','stage','palace','battle','receipt','end']);
    assert.equal(out.events[1].school,'qishi');
    assert.equal(out.events[1].revision,2801);
    assert.equal(out.events[3].choice,'return_pen');
    assert.deepEqual(out.events[5].echoes,['rest']);
    assert.deepEqual(out.events[6].echoes,['keep_pen']);
    assert.ok(!JSON.stringify(out).includes(secret));
    click('[data-notes-clear]');
    assert.ok(doc.querySelector('[data-notes-export]').hidden);
    assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  }finally{w.close();}
});

test('清空后重开不重复订阅，达到上限即停止',async()=>{
  const {w,doc,click,read}=setup();
  try{
    for(let i=0;i<3;i++){
      click('[data-notes-toggle]');
      click('#btConfirm');
      click('[data-notes-toggle]');
      assert.deepEqual((await read()).events.map(row=>row.action),['menu','finish']);
      click('[data-notes-clear]');
    }
    click('[data-notes-toggle]');
    for(let i=0;i<1505;i++)doc.dispatchEvent(new w.Event('visibilitychange'));
    const data=await read();
    assert.match(doc.querySelector('.trial-notes [role=status]').textContent,/已到上限/);
    assert.equal(doc.documentElement.hasAttribute('data-noting'),false);
    assert.equal(data.stoppedBy,'limit');
    assert.equal(data.events.length,1500);
  }finally{w.close();}
});

test('实际问心只记录已结清的数额，不记文心名、旧档尝试或重复渲染',async()=>{
  const {w,notes,click,read}=setup();
  try{
    const {Game}=await import('../js/engine/game.js');
    const {gameRules}=await import('./rules-fixture.mjs');
    const {createRunRandom}=await import('../js/engine/run-random.js');
    click('[data-notes-toggle]');
    let updates=0;
    const ui={
      onState(){return ++updates;},toast(){},floatAttrs(){},floatInspiration(){},
      chooseScenicTalent:async()=>0,showTalentGain:async()=>{},askReplaceTalent:async()=>-1
    };
    const g=new Game(gameRules(),notes.observe(ui,()=>g.s),createRunRandom(0));
    g.start('bowen',{tutorial:true,name:'测试玩家'});
    notes.enter(g.s,null,false);
    g.ensureAbilityState().insight=8;
    const miss=await g.attemptSchoolTalentConversion();
    assert.equal(miss.receipt.result,'miss');
    assert.equal(ui.onState(g.s),updates);
    g.s.phase='xiucai';
    g.s.abilityState.insight=8;
    g.rand=()=>0;
    const win=await g.attemptSchoolTalentConversion();
    assert.equal(win.receipt.result,'take');
    ui.onState(g.s);
    notes.enter(g.s,null,true);
    ui.onState(g.s);
    click('[data-notes-toggle]');
    const data=await read();
    assert.deepEqual(data.events.filter(e=>e.action==='inquiry').map(e=>[e.run,e.attempt,e.resource,e.cost,e.offered,e.result]),
      [[1,1,'insight',8,0,'miss'],[1,2,'insight',8,3,'take']]);
    for(const secret of ['测试玩家','穷览求心',win.talent.name])assert.ok(!JSON.stringify(data).includes(secret));
    assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  }finally{w.close();}
});
