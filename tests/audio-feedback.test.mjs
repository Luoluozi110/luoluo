/* audio-feedback.test.mjs —— 程序化音效总线、语义声纹与静音回归 */
import { JSDOM } from './dom-fixture.mjs';

const dom = new JSDOM('<!doctype html><body><button id="sound"></button></body>', {
  url: 'http://localhost/',
  pretendToBeVisual: true
});
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;

class Param {
  constructor(value = 0) { this.value = value; }
  setValueAtTime(value) { this.value = value; }
  exponentialRampToValueAtTime(value) { this.value = value; }
  linearRampToValueAtTime(value) { this.value = value; }
  cancelScheduledValues() {}
}

class Node {
  constructor() { this.connections = []; }
  connect(target) { this.connections.push(target); return target; }
}

class FakeAudioContext {
  static instances = [];
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.state = 'suspended';
    this.destination = new Node();
    this.created = { gain: 0, compressor: 0, oscillator: 0, buffer: 0, source: 0, filter: 0, panner: 0 };
    FakeAudioContext.instances.push(this);
  }
  createGain() {
    this.created.gain++;
    const node = new Node();
    node.gain = new Param(1);
    return node;
  }
  createDynamicsCompressor() {
    this.created.compressor++;
    const node = new Node();
    for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) node[key] = new Param();
    return node;
  }
  createOscillator() {
    this.created.oscillator++;
    const node = new Node();
    node.frequency = new Param();
    node.detune = new Param();
    node.start = () => {};
    node.stop = () => {};
    return node;
  }
  createBuffer(channels, length) {
    this.created.buffer++;
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    this.created.source++;
    const node = new Node();
    this.latestSource = node;
    node.start = () => {};
    node.stop = () => {};
    return node;
  }
  decodeAudioData() { return Promise.resolve({ duration: 116.36 }); }
  createBiquadFilter() {
    this.created.filter++;
    const node = new Node();
    node.frequency = new Param();
    node.Q = new Param();
    return node;
  }
  createStereoPanner() {
    this.created.panner++;
    const node = new Node();
    node.pan = new Param();
    return node;
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}

window.AudioContext = FakeAudioContext;
window.webkitAudioContext = undefined;

let pass = 0;
let fail = 0;
const ok = (condition, name, detail = '') => {
  if (condition) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ` [${detail}]` : ''}`); }
};

const audio = await import('../js/ui/audio.js');
audio.initAudio(document.querySelector('#sound'));
audio.unlock();
const context = FakeAudioContext.instances[0];

console.log('[1] 总线与完整语义声纹');
ok(FakeAudioContext.instances.length === 1, '只创建一个共享 AudioContext');
ok(context.created.gain >= 3 && context.created.compressor === 1, 'Master / SFX / Music 总线均建立并接入限幅');

const ducked = [];
audio.setDuckCallback(name => ducked.push(name));
const cues = [
  ['click'], ['confirm'], ['deny'], ['choice'], ['dice', { value: 6 }],
  ['move', { index: 5, final: true }], ['right'], ['wrong', { timedOut: true }],
  ['gain', { amount: 8 }], ['spend', { amount: 3 }], ['score', { index: 2, lead: 1 }],
  ['talent'], ['stage'], ['sky'], ['win'], ['lose'], ['unlock']
];
for (const [name, details] of cues) ok(audio.play(name, details) === true, `可播放语义音效：${name}`);
ok(context.created.oscillator > 20 && context.created.buffer > 8, '音高层与材质噪声层均实际生成');
ok(['dice', 'right', 'wrong', 'talent', 'stage', 'sky', 'win', 'lose', 'unlock'].every(x => ducked.includes(x)), '关键反馈会触发配乐闪避');
ok(audio.play('missing-cue') === false, '未知声纹静默失败，不影响游戏');

console.log('[2] 静音与按钮语义');
audio.setMuted(true);
ok(audio.isMuted() && audio.play('right') === false, '静音后不再创建声音事件');
audio.setMuted(false);
ok(!audio.isMuted(), '取消静音后恢复声音系统');

await new Promise(resolve => setTimeout(resolve, 70));
const beforeConfirm = context.created.oscillator;
const confirm = document.createElement('button');
confirm.className = 'btn btn-primary';
document.body.appendChild(confirm);
confirm.click();
ok(context.created.oscillator > beforeConfirm, '主按钮自动获得确认声');

const beforeRoll = context.created.oscillator;
const roll = document.createElement('button');
roll.id = 'rollBtn';
document.body.appendChild(roll);
roll.click();
ok(context.created.oscillator === beforeRoll, '掷骰按钮不叠加通用点击声');

console.log('[3] 自适应配乐复用同一总线');
const themeRequests = [];
global.fetch = async url => {
  themeRequests.push(String(url));
  return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) };
};
const music = await import('../js/ui/music.js');

ok(music.getMusicState().mode === 'adaptive', '默认沿用分层配乐');
music.setScene('battle');
music.setTension(.8);
music.setStage(3);
ok(music.getMusicState().adaptivePlaying && !music.getMusicState().themePlaying, '只有分层配乐在播放');
const flush=()=>new Promise(r=>setTimeout(r,0));
audio.setMuted(true);
music.setMusicMode('theme');
await flush();
ok(!themeRequests.length, '静音不请求主题');
let finishRequest;
global.fetch = url => new Promise(resolve=>{
  finishRequest=resolve;
  themeRequests.push(String(url));
});
audio.setMuted(false);
await flush();
ok(themeRequests.length===1,'解除静音后启动一次请求');
music.setMusicMode('adaptive');
finishRequest({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)});
await flush();
ok(!music.getMusicState().themePlaying && music.getMusicState().adaptivePlaying, '迟到的主题不得覆盖新模式');
global.fetch = async url=>{
  themeRequests.push(String(url));
  return {ok:false,status:503};
};
music.setMusicMode('theme');
await flush();
for(const scene of ['reading','board','battle','final','palace'])music.setScene(scene);
ok(music.getMusicState().failed && themeRequests.length===2, '失败不自动重试');
global.fetch = async url=>{
  themeRequests.push(String(url));
  return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};
};
music.retryMusic();
music.retryMusic();
music.setScene('battle');
await flush();
const musicState=music.getMusicState();
ok(themeRequests.length===3 && themeRequests.every(url=>url.endsWith('assets/music/luomo-tinghua.mp3')), '主题加载失败可重新打开，只发一次重试');
ok(musicState.playing && musicState.scene==='battle' && musicState.tension===.8 && musicState.stage===3,'主题循环进入论战，保留阶段和张力');
const themeNode=context.latestSource.connections[0];
ok(context.latestSource.loop && themeNode.connections[0]===audio.getMusicBus(),'循环音源通过独立的场景增益进入音乐总线');
const originalLevels=audio.getLevels();
const sceneLevels={};
for(const scene of ['idle','menu','reading','board','battle','palace','final','result']){
  music.setScene(scene);
  sceneLevels[scene]=themeNode.gain.value;
  ok(themeNode.gain.value>0 && themeNode.gain.value<.25,scene+' 主题电平有界');
}
ok(sceneLevels.reading<sceneLevels.board && sceneLevels.board<sceneLevels.battle &&
  sceneLevels.battle<sceneLevels.result,'阅读、行棋、论战与揭榜保持强弱层次');
music.setScene('battle');music.setTension(0);
ok(themeNode.gain.value<sceneLevels.battle,'主题张力变化只在论战微调电平');
ok(JSON.stringify(originalLevels)===JSON.stringify(audio.getLevels()),'切场不改用户设置');
audio.setVolume('music',35);
audio.setVolume('sfx',0);
ok(audio.play('finish')===false && music.getMusicState().playing,'只关音效不停止配乐');
audio.setVolume('sfx',75);
for (const cue of ['finish','counter','paper','brush','meet'])ok(audio.play(cue),cue+' 声效能播放');
ok(Math.abs(audio.getMusicBus().gain.value-.35*audio.MUSIC_GAIN)<.0001,'压低配乐后回到用户音量');
audio.setVolume('music',0);
ok(!music.getMusicState().playing && audio.play('counter'),'只关音乐不停止音效');
audio.setVolume('music',65);
ok(music.getMusicState().playing && themeRequests.length===3,'音量恢复复用已解码的主题');
music.stopMusic();
ok(!music.getMusicState().playing && !music.getMusicState().loading,'停止清理播放状态');
ok(FakeAudioContext.instances.length === 1, '配乐与音效复用同一个 AudioContext');

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
if (fail) process.exit(1);
