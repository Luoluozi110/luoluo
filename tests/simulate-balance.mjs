// 用法见执行报告。每个 worker 的存储仅在内存中存在，每局清空。
// 一份原始配置归一化一次，同校、同种子、同策略可比较实验前后。不依赖网页或微信设备。
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {Game,Reincarnate,TURN_LIMIT} from '../js/engine/game.js';
import {createRunRandom} from '../js/engine/run-random.js';
import {normalizeConfig} from '../js/engine/config.js';
import {weaknessList} from '../js/engine/mech-hints.js';
import {variantProject} from './balance-variants.mjs';
import {repoRoot} from './rules-fixture.mjs';
const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
const project=()=>JSON.parse(readFileSync(new URL('feihua-content.json',repoRoot),'utf8'));
const styles=['shi','ci','lian'];
const gates=[36,72,136,192];
const policies=['hold','low','counter'];
const count=(o,k,n=1)=>{o[k]=(o[k]||0)+n;};
const byScore=(arr,score)=>arr.reduce((a,b)=>score(b)>score(a)?b:a);
function percentile(items,p){
  if(!items.length) return null;
  items.sort((a,b)=>a-b);
  return items[Math.max(0,Math.ceil(p*items.length)-1)];
}
const distribution=values=>[.1,.5,.9].map(p=>percentile(values,p));

// 只看公开破绽、明牌意图和玩家已知的上场文体。遇到无法直接执行的条件用常规选择。
function decision(session,available,policy) {
  const {intentLocked:intent,manners,lastStyle}=session;
  let styles=available, candidates=manners;
  if (policy==='counter') {
    for (const w of weaknessList(session.npc.mech)) {
      let st=[], mn=[];
      if (w.template==='wea_use_other_style') {
        const avoid=w.npcStyle || (intent?.styleDisclosed && intent.style);
        st=available.filter(key=>w.fullClose?.includes(key));
        if(!st.length && avoid) st=available.filter(key=>key!==avoid);
      } else if (w.template==='wea_switch_style' && lastStyle) st=available.filter(k=>k!==lastStyle);
      else if (w.template==='wea_style_manner_combo' || w.template==='wea_harmonious_manner') {
        st=available.filter(k=>k===w.style);
        mn=manners.filter(m=>w.manners?.includes(m));
      } else if (w.template==='wea_counter_intent') {
        if (intent?.styleDisclosed) st=available.filter(k=>k===intent.style);
        if (intent?.mannerDisclosed) mn=manners.filter(m=>m===intent.manner);
      } else if (w.template==='wea_go_against_zeitgeist') {
        mn=manners.filter(m=>m!==session.zeitgeist && session.affinityOf(m)>=Number(w.minAffinity||0));
      }
      if(st.length) styles=st;
      if(mn.length) candidates=mn;
      if(st.length || mn.length) break;
    }
  }
  return [byScore(styles,k=>session.styleScore(k)),byScore(candidates,m=>session.affinityOf(m))];
}

async function batch({variant,school,policy,seeds,accuracy}) {
  const raw=variantProject(project(),variant);
  const cfg=normalizeConfig(raw), before=JSON.stringify(cfg);
  const data=new Map();
  globalThis.localStorage={
    getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,String(v)), removeItem:k=>data.delete(k)
  };
  const n={variant,school,policy,seeds};
  const turns=[],scores=[],first=[],gains=[],palace=[],fengbi={},endings={};
  const gateSamples=gates.map(()=>[]);
  const eligible={},selected={},npcStyles={};
  let wins=0,battles=0,weakness=0,extra=0,early=0,encounters=0;
  let echoEligible=0,echoHits=0,repeated=0,palaceAided=0,answered=0,right=0;
  for (let seed=1;seed<=seeds;seed++){
    data.clear();
    Reincarnate.reset();
    // 标准局，新档基础属性，不受入门版首战保护或前一盘的养成加成影响。
    data.set('feihua_album','{"stats":{"games":1}}');
    const ui=createUiAdapter({autoAnswer:true});
    const g=new Game(cfg,ui,createRunRandom(seed));
    const quizRoll=createRunRandom((seed^0x5a3ca19b)>>>0),choiceRoll=createRunRandom((seed^0x71d4ac6f)>>>0);
    const seen=new Set(),shown=new Set();
    let summary=null, fought=false;
    const gate=i=>{
      if(seen.has(i)) return;
      seen.add(i);
      gateSamples[i].push(g.s.inspiration);
    };
    ui.movePiece=s=>{
      const i=gates.indexOf(s.routeIndex);
      if(i>=0) gate(i);
    };
    ui.showQuiz=q=>{
      if(g.s.routeIndex<36)encounters++;
      const index=Math.floor(choiceRoll()*q.options.length);
      if(q.type!=='knowledge' || !Number.isInteger(q.answer))return {index,timedOut:false};
      answered++;
      const correct=quizRoll()<accuracy;
      if(correct)right++;
      return {index:correct?q.answer:(q.answer+1)%q.options.length,timedOut:false};
    };
    ui.showEvent=ev=>{
      if(g.s.routeIndex<36)encounters++;
      return ev.choices?.length?Math.floor(choiceRoll()*ev.choices.length):0;
    };
    const showEcho=echoes=>{
      for(const e of echoes||[]){
        if(shown.has(e.id))repeated++;
        shown.add(e.id);
      }
    };
    ui.showStageChange=gate=>{showEcho(gate.echoes);return gate.chapterDraft?.selectedId;};
    ui.showPalaceIntro=(_themes,_names,_ink,_questions,echoes,_final,draft)=>{
      gate(3);showEcho(echoes);
      return draft?.selectedId;
    };
    ui.runBattle=session=>{
      const available=styles.filter(style=>session.canUseStyle(style));
      available.forEach(style=>count(eligible,style));
      const [style,manner]=decision(session,available,policy);
      count(selected,style);
      if(!fought) {
        fought=true;first.push(g.s.turn);
        if(g.s.routeIndex<36) early++;
      }
      if(session.isPalace){
        palace.push(g.s.inspiration);
        if(g.s.passive.some(t=>t.id==='T028')) palaceAided++;
      }
      const dice=session.dice;
      let v=dice.first(dice.begin(style,manner).revision);
      if(policy==='low' && v.pips[0]<=2 && v.canExtra && v.after>=3) {
        v=dice.append(v.revision);
        extra++;
      }
      const out=dice.finish(v.revision);
      assert(out);
      count(npcStyles,out.oppStyle || out.npcStyle || session.intentLocked?.style || 'other');
      battles++;
      if(out.result==='win')wins++;
      if(out.mech?.wea?.hit)weakness++;
      return out;
    };
    ui.showResult=sum=>{summary=sum;};
    g.start(school);
    assert(!g.s.onboarding.enabled && !g._pendingFlame && g.s.masteryLevel===1);
    for(let i=0;i<TURN_LIMIT+2 && !g.s.over;i++) await g.playTurn();
    assert(summary && g.s.over && Number.isFinite(summary.total),school+' '+seed);
    counts(g);
    function counts(g){
      const s=g.s;
      count(endings,s.endReason);
      turns.push(s.turn);scores.push(summary.total);gains.push(s.inspiration);
      if(s.endReason==='fengbi')count(fengbi,s.routeIndex);
      const hits=g.narrativeEchoes().filter(item=>item.choiceId);
      echoEligible+=hits.length;
      echoHits+=hits.filter(item=>shown.has(item.id)).length;
      for(let i=0;i<3;i++)assert.equal(seen.has(i),s.routeIndex>=gates[i]);
      assert.equal(seen.has(3),!!s.reachedEnd);
    }
  }
  assert.equal(JSON.stringify(cfg)===before,true,'对局修改了共享配置');
  assert.equal(repeated,0);
  return {...n,endings,turns:distribution(turns),firstTurn:distribution(first),early,encounters,answered,right,
    gates:gateSamples.map((a,i)=>({at:gates[i],reached:a.length,inspiration:distribution(a)})),
    battles,wins,weakness,extra,eligible,selected,npcStyles,score:distribution(scores),finalInspiration:distribution(gains),
    palaceStart:distribution(palace),palaceAided,fengbi,echoEligible,echoHits,repeated};
}

if(!isMainThread){
  parentPort.on('message',async job=>{
    try{parentPort.postMessage({result:await batch(job)});}
    catch(error){parentPort.postMessage({error:error.stack,job});}
  });
}else{
  const arg=(name,fallback)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.split('=').slice(1).join('=')||fallback;
  const seeds=Number(arg('seeds',1000)),jobs=Number(arg('jobs',Math.min(4,availableParallelism()))),accuracy=Number(arg('accuracy',0.7));
  assert(Number.isSafeInteger(seeds) && seeds>0 && seeds<=100000);
  assert(Number.isSafeInteger(jobs) && jobs>=1 && jobs<=16 && accuracy>=0 && accuracy<=1);
  const output=arg('out',''),variants=arg('variants','current').split(',');
  const tasks=[],results=[];
  const raw=project();
  for(const variant of variants)for(const {id:school} of raw.schools)for(const policy of policies){
    tasks.push({variant,school,policy,seeds,accuracy,index:tasks.length});
  }
  let cursor=0;
  async function run() {
    const w=new Worker(new URL(import.meta.url));
    try{
      while(cursor<tasks.length) {
        const job=tasks[cursor++];
        const {result,error}=await new Promise((resolve,reject)=>{
          const fail=e=>{w.off('message',done);reject(e);};
          const done=d=>{w.off('error',fail);resolve(d);};
          w.once('error',fail);w.once('message',done);w.postMessage(job);
        });
        if(error)throw Error(JSON.stringify(job)+' '+error);
        results[job.index]=result;
        console.log(job.variant,job.school,job.policy,result.gates.map(g=>g.reached).join('/'),result.endings);
      }
    }finally{await w.terminate();}
  }
  await Promise.all(Array.from({length:Math.min(jobs,tasks.length)},run));
  const report={version:raw._version,numericVersion:raw.numericVersion,
    seeds,accuracy,variants,policies,results};
  if(output)writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  console.log('verified',results.length*seeds,'games');
}
