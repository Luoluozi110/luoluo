import {getLevels,setVolume,isMuted,setMuted,onMuteChange,play} from './audio.js';
import {getMusicState,setMusicMode,onMusicChange,retryMusic} from './music.js';

export function soundControls() {
  const levels=getLevels();
  return `<section class="sound-controls" aria-label="声音设置">
    <button class="btn btn-ink menu-item" data-setting-audio data-sfx="none"></button>
    <label>配乐
      <select data-score>
        <option value="adaptive">随局变化 · 分层配乐</option>
        <option value="theme">落墨听花 · 主题小样</option>
      </select>
    </label>
    ${['music','sfx'].map(k=>`<label>${k==='music'?'音乐':'音效'}
      <input type="range" data-channel="${k}" min="0" max="100" step="1" value="${levels[k]}">
      <output data-value="${k}">${levels[k]}%</output></label>`).join('')}
    <p role="status" data-music-note></p>
    <button data-retry-music class="btn btn-ink" hidden>重新加载主题曲</button>
  </section>`;
}

function reflect(root=document) {
  const section=root.querySelector('.sound-controls');
  if (!section) return;
  const state=getMusicState(), muted=isMuted();
  const master=section.querySelector('[data-setting-audio]');
  master.textContent=muted?'总声音 · 已静音':'总声音 · 已开启';
  master.setAttribute('aria-pressed',String(!muted));
  section.querySelector('[data-score]').value=state.mode;
  const retry=!muted && getLevels().music>0 && state.mode==='theme' && state.failed;
  section.querySelector('[data-retry-music]').hidden=!retry;
  section.querySelector('[data-music-note]').textContent=muted?'解除静音后按当前音量播放。':
    !getLevels().music?'音乐音量为零。':retry?'主题加载失败，仍可继续游戏。':
    state.loading?'正在加载主题曲…':state.mode==='theme'?'《落墨听花》 · 约 1.78 MiB':'配乐随题面、论战和科考阶段变化。';
}

export function bindSoundControls(root) {
  reflect(root);
  root.querySelector('[data-setting-audio]').onclick=()=>setMuted(!isMuted());
  root.querySelector('[data-score]').onchange=event=>setMusicMode(event.target.value);
  root.querySelector('[data-retry-music]').onclick=()=>retryMusic();
  for(const input of root.querySelectorAll('[data-channel]')) {
    const key=input.dataset.channel;
    input.oninput=()=>{
      setVolume(key,input.value);
      root.querySelector('[data-value="'+key+'"]').textContent=input.value+'%';
      reflect(root);
    };
    input.onchange=()=>{ if(key==='sfx')play('move',{final:true}); };
  }
}
// 只绑定一次。关闭面板时不保留已销毁的 DOM 或计时器。
onMusicChange(()=>reflect());
onMuteChange(()=>reflect());
