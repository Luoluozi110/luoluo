// 每个页面只保留一个短音源。进入后台与系统中断均丢弃队列，回到前台不补播。
const CUES = new Set(['move','finish','counter','talent','win','lose','paper','brush']);
export function createFeedback(host, store) {
  const KEY='sfxMuted';
  let muted=store.getItem(KEY)==='1', hidden=false, interrupted=false, disposed=false;
  let player=null;
  const usable=()=>!disposed && !muted && !hidden && !interrupted && typeof host?.createInnerAudioContext==='function';
  function cancel() {
    const audio=player;
    player=null;
    if (!audio) return;
    try { audio.stop(); } catch {}
    try { audio.destroy(); } catch {}
  }
  function play(cue,next='') {
    if (!usable() || !CUES.has(cue)) return false;
    cancel();
    try {
      const audio=host.createInnerAudioContext();
      player=audio;
      audio.obeyMuteSwitch=true;
      audio.volume=.75;
      audio.onEnded(()=>{
        if (player!==audio) return;
        cancel();
        if (next) play(next);
      });
      audio.onError?.(()=>{if (player===audio)cancel();});
      audio.src='/assets/sfx/'+cue+'.wav';
      audio.play();
      return true;
    } catch { cancel(); return false; }
  }
  const begin=()=>{interrupted=true;cancel();};
  const end=()=>{interrupted=false;};
  host?.onAudioInterruptionBegin?.(begin);
  host?.onAudioInterruptionEnd?.(end);
  return {
    play, cancel, muted:()=>muted,
    toggle() {
      muted=!muted;
      if(muted)cancel();
      store.setItem(KEY,muted?'1':'0');
      return muted;
    },
    hide(){hidden=true;cancel();},
    show(){hidden=false;},
    dispose(){
      if(disposed)return;
      disposed=true;
      cancel();
      host?.offAudioInterruptionBegin?.(begin);
      host?.offAudioInterruptionEnd?.(end);
    }
  };
}
