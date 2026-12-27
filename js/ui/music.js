// 两种配乐共用同一总线。只有音乐打开、前台可见且首次交互已解锁时才启动。
import {getAudioContext, getMusicBus, onFirstUnlock, onMuteChange, onLevelsChange,
  isMuted, getLevels, setDuckCallback, stopFeedback, MUSIC_GAIN} from './audio.js';
import * as adaptive from './adaptive-score.js';

const URL_THEME = new URL('../../assets/music/luomo-tinghua.mp3', import.meta.url);
const MODE_KEY = 'fhq.audio.score';
// 按主题母带的实测电平分场景调节。仅改变主题源，音乐总线和音效仍遵循玩家偏好。
// 行棋留给落子，论战给破招让位，揭榜在钟声后回升。短音触发的压低由 duck 统一处理。
const sceneGain = {idle:.116,menu:.084,board:.082,reading:.044,battle:.095,palace:.082,final:.064,result:.19};
let mode = 'adaptive';
try { if (localStorage.getItem(MODE_KEY)==='theme') mode='theme'; } catch {}
let scene='idle', stage=0, tension=0, running=false, ready=false, bound=false;
let source=null, output=null, buffer=null, loading=null, failed=false;
let offset=0, began=0;
const listeners=new Set();

export function getMusicState() {
  return {scene,stage,tension,mode,loading:!!loading,failed,playing:!!source || adaptive.isPlaying(),
    themePlaying:!!source,adaptivePlaying:adaptive.isPlaying(),url:URL_THEME.href,gain:MUSIC_GAIN*getLevels().music/100};
}
export function onMusicChange(cb) { listeners.add(cb); return ()=>listeners.delete(cb); }
function publish() { for (const cb of listeners) cb(getMusicState()); }
function audible() {
  return running && ready && !document.hidden && !isMuted() && getLevels().music > 0 && getAudioContext()?.state !== 'closed';
}
function themeGain(immediate=false) {
  if (!output) return;
  const time=getAudioContext().currentTime;
  const target=sceneGain[scene] + (scene==='battle' ? tension*.016 : 0);
  output.gain.cancelScheduledValues(time);
  output.gain.setValueAtTime(output.gain.value,time);
  output.gain.linearRampToValueAtTime(target,time+(immediate ? .08 : 1.1));
}
function stopTheme() {
  if (loading) {
    const pending=loading;
    loading=null;
    pending.abort();
  }
  if (!source) return;
  offset=(offset+Math.max(0,getAudioContext().currentTime-began))%buffer.duration;
  const player=source;
  source=null;
  try { player.stop(); } catch {}
  player.disconnect?.();
  output?.disconnect?.();
  output=null;
}

function startTheme() {
  if (mode!=='theme' || !audible() || failed || loading) return;
  if (source) { themeGain(); return; }
  const ctx=getAudioContext();
  if (!buffer) {
    const request=new AbortController();
    loading=request;
    const timeout=setTimeout(()=>request.abort(),15000);
    publish();
    Promise.resolve().then(async()=>{
      if (loading!==request) return;
      const res=await fetch(URL_THEME,{signal:request.signal});
      if (!res.ok) throw Error('音乐资源未就绪');
      const decoded=await ctx.decodeAudioData(await res.arrayBuffer());
      if (loading!==request) return;
      if (request.signal.aborted || !decoded?.duration) throw Error('主题解码失败');
      buffer=decoded;
    }).catch(()=>{
      // 被用户主动取消的旧请求不得覆盖新请求的状态。
      if (loading===request) failed=true;
    }).finally(()=>{
      clearTimeout(timeout);
      if (loading!==request) return;
      loading=null;
      if (buffer) startTheme();
      publish();
    });
    return;
  }
  try {
    output=ctx.createGain();
    output.gain.value=0;
    output.connect(getMusicBus());
    const player=ctx.createBufferSource();
    player.buffer=buffer;
    player.loop=true;
    player.loopStart=0;
    player.loopEnd=buffer.duration;
    player.connect(output);
    player.onended=()=>{if(source===player){ source=null; publish(); }};
    source=player;
    began=ctx.currentTime;
    themeGain(true);
    player.start(began,offset);
  } catch {
    stopTheme();
    failed=true;
  }
}

function update(retry=false) {
  if (retry) failed=false;
  if (!audible()) {
    adaptive.stopMusic();
    stopTheme();
  } else if (mode==='adaptive') {
    stopTheme();
    adaptive.setStage(stage);
    adaptive.setTension(tension);
    adaptive.setScene(scene);
  } else {
    adaptive.stopMusic();
    startTheme();
  }
  publish();
}

function duck(cue) {
  if (!audible()) return;
  const at=getAudioContext().currentTime;
  const gain=getMusicBus().gain;
  const max=MUSIC_GAIN*getLevels().music/100;
  const quiet=cue==='finish';
  const major=['win','lose','stage','talent','unlock','counter'].includes(cue);
  gain.cancelScheduledValues(at);
  gain.setValueAtTime(gain.value,at);
  gain.linearRampToValueAtTime(max*(quiet ? .025 : major ? .22 : .34),at+.025);
  if (quiet) gain.setValueAtTime(max*.025,at+.37);
  gain.linearRampToValueAtTime(max,at+(major || quiet ? .74 : .48));
}
export function initMusic() {
  running=true;
  if (bound) return;
  bound=true;
  setDuckCallback(duck);
  onMuteChange(muted=>update(!muted));
  onLevelsChange((channel,level,before)=>{
    if (channel==='music' && (!level || !before)) update(!before);
  });
  document.addEventListener('visibilitychange',()=>update());
  onFirstUnlock(()=>{ready=true;update();});
}
export function setMusicMode(next) {
  if (!['adaptive','theme'].includes(next) || mode===next) return;
  mode=next;
  try { localStorage.setItem(MODE_KEY,next); } catch {}
  update(true);
}
export function retryMusic() { if(failed && !loading)update(true); }
export function setScene(name) {
  if (!Object.hasOwn(sceneGain,name)) return;
  if (name!==scene && ['idle','board','result'].includes(name)) stopFeedback();
  scene=name;
  initMusic();
  update();
}
export function setTension(value) {
  tension=Math.min(1,Math.max(0,Number(value)||0));
  if (mode==='adaptive') adaptive.setTension(tension);
  else themeGain();
}
export function setStage(level) {
  stage=Math.min(4,Math.max(0,Number(level)|0));
  if (mode==='adaptive') adaptive.setStage(stage);
}
export function getStage() { return stage; }
export function stopMusic() { running=false; update(); }
