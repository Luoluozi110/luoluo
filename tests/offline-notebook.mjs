// 随离线版打包。默认不订阅输入，也不读写任何存储。只导出白名单内的动作和计数。
// 该函数由构建脚本转为独立脚本，不能捕获模块外部变量。
export function createNotebook(version) {
  const styles=['shi','ci','lian'];
  const phases=['tongsheng','xiucai','juren','jinshi','zhukaoguan','taohuaxian'];
  const choiceIds=['return_pen','keep_pen','read_on','rest'];
  const safe=(allowed,value)=>allowed.includes(value)?value:null;
  const number=n=>Number.isSafeInteger(n)?n:null;
  let record=null, input=null, state=()=>null, started=0, round=0;
  let tracking=null,seenAttempt=0;
  const limit=1500;
  const baseTitle=document.title;
  function showRecording(active){
    document.title=active?'记录中 · '+baseTitle:baseTitle;
    document.documentElement.toggleAttribute('data-noting',active);
  }
  function stop(reason){
    if(!input)return;
    input.abort();
    input=null;
    tracking=null;
    state=()=>null;
    record.stoppedBy=reason;
    showRecording(false);
    if(reason==='limit')document.querySelector('.trial-notes')?.dispatchEvent(new Event('notes-full'));
  }
  function log(action,fields={}) {
    if(!input)return;
    const s=state();
    record.events.push({
      ms:Math.round(performance.now()-started),run:round,action,
      turn:number(s?.turn),phase:safe(phases,s?.phase),
      inspiration:number(s?.inspiration),...fields
    });
    if(record.events.length>=limit)stop('limit');
  }
  function click(e){
    const b=e.target.closest('button,summary');
    if(!b||b.disabled||b.closest('[inert]'))return;
    const gestures=[
      ['[data-main-start]','formal'],['[data-main-try],[data-guide-start],[data-guide-try]','tutorial'],
      ['[data-main-continue],[data-guide-continue]','continue'],
      ['[data-practice-now]','practice'],['.ob-tutorial-intro [data-ok],.practice-invitation [data-ok]','skipPractice'],
      ['#rollBtn','roll'],['#btRoll','firstDie'],['#btExtra','append'],['#btConfirm','finish'],
      ['#btFast','skipScoring'],['.bt-review summary','review'],['[data-restart]','returnMenu'],
      ['[data-switch-school]','changeSchool']
    ];
    if(b.matches('#btPanel [data-s]')){
      const enabled=[...b.closest('#btPanel').querySelectorAll('[data-s]:enabled')].map(el=>el.dataset.s);
      log('style',{selected:safe(styles,b.dataset.s),available:styles.filter(key=>enabled.includes(key))});
    }else if(b.matches('#btPanel [data-m]')){
      log('manner',{selected:safe(['wanyue','haofang','zheli','qingya','chenyu','qili','experimental'],b.dataset.m)});
    }else{
      const match=gestures.find(([selector])=>b.matches(selector));
      if(match)log(match[1]);
    }
  }
  function start(){
    const id=Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('');
    record={format:1,id,version,events:[]};
    input=new AbortController();
    round=0;
    showRecording(true);
    started=performance.now();
    document.addEventListener('click',click,{capture:true,signal:input.signal});
    document.addEventListener('visibilitychange',()=>log(document.hidden?'hidden':'visible'),{signal:input.signal});
    log('menu');
  }
  function enter(s,revision,resumed){
    if(!input)return;
    round++;
    tracking=s;
    seenAttempt=number(s.schoolState?.talentConversion?.attempts)||0;
    log(resumed?'resume':'start',{
      revision:number(revision),school:safe(['bowen','qishi','cizong_bi'],s.school?.id),
      tutorial:!!s.tutorial
    });
  }
  // 观察已有的答复，不提交操作，不重算费用或重新调用随机函数。
  function observe(ui,getState) {
    if(!input)return ui;
    state=getState;
    const {showStageChange,showPalaceIntro,showEvent,runBattle,showResult,onState}=ui;
    // 每次只读已经落账的最后一条。重复渲染和续档前的尝试不计入这次观察。
    ui.onState=(s,...args)=>{
      if(input&&tracking===s){
        const rows=s?.schoolState?.talentConversion?.receipts;
        const r=Array.isArray(rows)?rows.at(-1):null;
        if(r&&number(r.attempt)>seenAttempt){
          seenAttempt=r.attempt;
          log('inquiry',{attempt:r.attempt,resource:safe(['insight','strategy','manuscript'],r.resource),
            cost:number(r.cost),offered:number(r.offered),result:safe(['miss','pass','take'],r.result)});
        }
      }
      return onState?.call(ui,s,...args);
    };
    function gate(action,echoes) {
      if(input)log(action,{echoes:(echoes||[]).map(e=>safe(choiceIds,e.choiceId)).filter(Boolean)});
    }
    ui.showStageChange=(...args)=>{gate('stage',args[0]?.echoes);return showStageChange(...args);};
    ui.showPalaceIntro=(...args)=>{gate('palace',args[4]);return showPalaceIntro(...args);};
    ui.showEvent=async ev=>{
      const index=await showEvent(ev);
      if(input)log('event',{event:/^E\d{3}$/.test(ev.id)?ev.id:null,index:number(index),
        choice:safe(choiceIds,ev.choices?.[index]?.choiceId)});
      return index;
    };
    ui.runBattle=async session=>{
      log('battle',{practice:!!session.practice});
      const outcome=await runBattle(session);
      if(input&&outcome?.receipt){
        const r=outcome.receipt;
        log('receipt',{practice:!!session.practice,style:safe(styles,r.style),result:safe(['win','tie','draw','lose'],outcome.result),
          spent:number(r.spent),left:number(r.left),moves:r.moves.map(m=>({
            type:safe(['first','extra','polarize'],m.type),before:number(m.before),after:number(m.after),cost:number(m.cost)
          }))});
      }
      return outcome;
    };
    ui.showResult=sum=>{log('end');return showResult(sum);};
    return ui;
  }
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='wenxin-trial-'+record.id+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function mount(overlay,inRun) {
    const panel=document.createElement('details');
    panel.className='trial-notes';
    panel.innerHTML='<summary></summary><p>只记本页的操作、用时和对局数值，不含名号、输入文字或存档码。无上传，刷新即清空。</p>'
      +'<p role="status"></p><div><button type="button" data-notes-toggle></button>'
      +'<button type="button" data-notes-export>导出记录</button><button type="button" data-notes-clear>清空</button></div>';
    const select=s=>panel.querySelector(s);
    const toggle=select('[data-notes-toggle]'),save=select('[data-notes-export]'),clear=select('[data-notes-clear]');
    const render=()=>{
      select('summary').textContent='试玩记录 · '+(input?'记录中':record?'已停止':'未开启');
      const events=record?.events||[];
      const first=events.find(e=>e.action==='style');
      const extra=events.filter(e=>e.action==='append').length;
      const finishes=events.filter(e=>e.action==='finish').length;
      select('[role=status]').textContent=record?
        (record.stoppedBy==='limit'?'已到上限。':'')+'首次主动选文体'+(first?'用时 '+(first.ms/1000).toFixed(1)+' 秒':'尚未发生')
          +' · 追加 '+extra+' 次 · 主动收笔 '+finishes+' 次。':
        inRun?'请从主菜单的设置开始记录。':'从返回主菜单开始计时。进入棋盘后，可在菜单的「声音与试玩记录」里查看。';
      toggle.textContent=input?'停止记录':'开始记录并返回主菜单';
      toggle.hidden=!input&&(!!record||inRun);
      save.hidden=!record;
      clear.hidden=!record||!!input;
    };
    toggle.onclick=()=>{
      if(input){stop('manual');render();save.focus();}
      else if(!inRun&&!record){
        start();
        overlay.querySelector('[data-setting-back]').click();
      }
    };
    panel.addEventListener('notes-full',render);
    save.onclick=download;
    clear.onclick=()=>{record=null;render();select('summary').focus();};
    overlay.querySelector('[data-setting-back]').before(panel);
    render();
  }
  return {mount,enter,observe};
}
