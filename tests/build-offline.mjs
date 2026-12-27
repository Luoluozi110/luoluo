// 将已核对的网页、配置、字库与试听资源打成单个 HTML，双击即可离线运行。
// 不修改配置、不启动服务器、不打包云端配置或排行榜凭据。Node 内置模块即可构建。
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,posix,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {webRoot,repoRoot} from './rules-fixture.mjs';
import {createNotebook} from './offline-notebook.mjs';

const target=new URL('docs/wenxinqi-review-20261227/execution/',repoRoot);
const out=process.argv.find((s,i)=>i>1&&!s.startsWith('--'));
const dest=out?resolve(out):fileURLToPath(new URL('wenxinqi.html',target));
const read=(file,base=webRoot)=>readFileSync(new URL(file,base),'utf8').replaceAll('\r\n','\n');
const base64=file=>readFileSync(new URL(file,webRoot)).toString('base64');
const encode=obj=>JSON.stringify(obj).replaceAll('<','\\u003c');
const replace=(s,from,to)=>{
  assert.ok(s.includes(from),'网页模板已改变，请检查离线版适配位置 '+from.slice(0,60));
  return s.replace(from,()=>to);
};
const json={};
for(const key of ['attrs','inspiration','board','questions','events','talents','schools','affinity','npcs',
  'sky','grades','album','synergies','npc-mechanics','talent-upgrade','narrative','sidequests',
  'sidequest-talents','sidequest-npcs']){
  json[key]=JSON.parse(read('config/'+key+'.json'));
}
const trialNames={'early-four':'外圈换四格','interactive':'外圈换十二格','palace':'旧殿试灵感补偿','poetry':'诗魁殿声 24%'};
const trials=Object.fromEntries(Object.keys(trialNames).map(k=>[k,JSON.parse(read('trials/'+k+'.json',target))]));
const media={};
for(const f of ['art/peach-academy-island-v1-640.webp','art/peach-academy-island-v1.webp',
  ...readdirSync(new URL('assets/portraits/',webRoot)).filter(s=>s.endsWith('.webp')).sort().map(s=>'portraits/'+s),
  'music/luomo-tinghua.mp3']){
  media['assets/'+f]=[f.endsWith('.mp3')?'audio/mpeg':'image/webp',base64('assets/'+f)];
}
// 首次使用时才创建 Blob，随后释放原始编码。没有开启主题音乐就不会启动解码。
function install(content,files,trials){
  const memo=new Map();
  globalThis.wenxinPack={
    config(name) {
      if(!Object.hasOwn(content,name))throw Error('缺少内置配置 '+name);
      return JSON.parse(JSON.stringify(content[name]));
    },
    url(path) {
      if(!memo.has(path)){
        const [mime,data]=files[path],text=atob(data),buf=new Uint8Array(text.length);
        for(let i=0;i<text.length;i++)buf[i]=text.charCodeAt(i);
        memo.set(path,URL.createObjectURL(new Blob([buf],{type:mime})));
        delete files[path];
      }
      return memo.get(path);
    },
    trial(name){return JSON.stringify(trials[name],null,2);}
  };
}
const revision=JSON.parse(read('feihua-content.json',repoRoot))._version;
assert.ok(Number.isSafeInteger(revision));
const fn=callback=>'('+callback.toString().replaceAll('\r\n','\n')+')';
const boot=fn(install)+'('+[json,media,trials].map(encode).join(',')+');\n'
  +'globalThis.wenxinPack.notes='+fn(createNotebook)+'('+revision+');';
const optionList=Object.entries(trialNames).map(([name,title])=>'<option value="'+name+'">'+title+' · v'+trials[name]._version+'</option>').join('');
const selector='<label class="offline-selector">试玩方案<select id="trialSet"><option value="">选择后点应用配置</option>'+optionList+'</select></label>';

function adapt(name,s){
  if(name==='js/ui/leaderboard.js'){
    return 'export const Leaderboard={async init(){return false;},async submit(){return false;},openModal(){}};';
  }
  if(name==='js/engine/config.js'){
    const io=s.match(/async function loadOne\(name\) \{[\s\S]*?(?=\nexport async function loadConfig)/);
    assert.ok(io,'配置加载器已变化，请同步离线加载逻辑');
    s=replace(s,io[0],'async function loadOne(name) {\n  configSource[name]="offline";\n  return globalThis.wenxinPack.config(name);\n}\n');
  }
  if(name==='js/ui/app.js'){
    s=replace(s,'function makeUi() {',
      'function makeUi() { return globalThis.wenxinPack.notes.observe(makeOfflineUi(),()=>inRun?game?.s:null); }\nfunction makeOfflineUi() {');
    for(const [marker,loaded] of [["const s = game.start(schoolId, { loadout: cards, name: playerName || '', tutorial });",false],['game.s = res.state;',true]]){
      s=replace(s,marker,marker+'\n  globalThis.wenxinPack.notes.enter(game.s,customProject?._version,'+loaded+');');
    }
    s=replace(s,'bindSoundControls(ov);','bindSoundControls(ov);\n    globalThis.wenxinPack.notes.mount(ov,inRun);');
    s=replace(s,'data-sound-settings>声音设置','data-sound-settings>声音与试玩记录');
    s=replace(s,'src="assets/art/peach-academy-island-v1-640.webp"','src="${globalThis.wenxinPack.url(\'assets/art/peach-academy-island-v1-640.webp\')}"');
    s=replace(s,'<a href="legacy/numeric-v2/index.html">旧局续玩 <span aria-hidden="true">↗</span></a>','<span>离线试玩 · 进度保存在本机</span>');
    s=replace(s,'<button class="btn btn-ink menu-item" data-leaderboard>☁ 云端排行榜</button>','');
    s=replace(s,"cloudConfigUrl = localStorage.getItem('feihua_cloud_config_url') || await loadCloudUrl() || '';","cloudConfigUrl = '';");
    s=replace(s,'<details class="config-cloud">','<details class="config-cloud" hidden>');
    s=replace(s,'<p>选择编辑器导出的 JSON，或直接粘贴内容。应用后会替换上一次自定义配置，刷新后仍生效。当前对局保持原规则。</p>',
      '<p>可选内置方案，也可导入 JSON。应用后覆盖上次选择，下局生效。恢复默认即可回到正式规则。</p>'+selector);
    s=replace(s,"  const ta = ov.querySelector('#cfgTA');",`  const ta = ov.querySelector('#cfgTA');
  ov.querySelector('#trialSet').addEventListener('change',event=>{
    const choice=event.target.value;
    ta.value=choice?globalThis.wenxinPack.trial(choice):(customProject?JSON.stringify(customProject,null,2):'');
    setMsg(choice?'点击应用配置，新一局生效。':'已还原编辑框。');
  });
  ta.addEventListener('input',()=>{ ov.querySelector('#trialSet').value=''; });`);
    s=replace(s,'      ta.value = value;',"      ov.querySelector('#trialSet').value = '';\n      ta.value = value;");
  }
  if(name==='js/ui/battle.js')s=replace(s,"img.src = art + '-' + state + '.webp';","img.src = globalThis.wenxinPack.url(art + '-' + state + '.webp');");
  if(name==='js/ui/board.js'){
    s=s.replace(/srcset: '(assets\/art\/[^']+)'/g,(_,src)=>'srcset: '+src.split(', ').map(v=>{
      const [url,size]=v.split(' ');
      return 'globalThis.wenxinPack.url('+JSON.stringify(url)+')+'+JSON.stringify(' '+size);
    }).join('+", "+'));
    s=s.replaceAll("fallback: 'assets/art/peach-academy-island-v1.png'","fallback: globalThis.wenxinPack.url('assets/art/peach-academy-island-v1.webp')");
  }
  if(name==='js/ui/music.js'){
    s=replace(s,"new URL('../../assets/music/luomo-tinghua.mp3', import.meta.url)","{href:'assets/music/luomo-tinghua.mp3'}");
    s=replace(s,'fetch(URL_THEME,','fetch(globalThis.wenxinPack.url(URL_THEME.href),');
  }
  // 兼容可选的操作说明等按需样式，保留原来首次打开面板时才挂载的时机。
  s=s.replace(/new URL\(['"]\.\.\/\.\.\/(css\/[a-z0-9-]+\.css)['"],\s*import\.meta\.url\)\.href/gi,
    (_,file)=>JSON.stringify('data:text/css;base64,'+Buffer.from(style(file)).toString('base64')));
  assert.ok(!s.includes('import.meta.url'),name);
  return s;
}

// 将相对 ESM 引用映射为包内唯一的模块名，保留循环依赖与模块单例语义。
const imports={};
const used=new Set();
const nameOf=path=>'wenxin/'+path.replace(/^\.\//,'').split('?')[0];
const template=read('index.html');
const webMap=JSON.parse(template.match(/<script type="importmap"[^>]*>(.*?)<\/script>/)[1]).imports;
for(const path of Object.keys(webMap).filter(p=>!p.includes('?'))){
  const name=path.slice(2);
  const src=adapt(name,read(path)).replace(/((?:\bfrom\s*|\bimport\s*\(?\s*)['"])(\.{1,2}\/[^'"]+\.js(?:\?[^'"]+)?)(['"])/g,
    (_,a,relative,b)=>{
      const key=nameOf(posix.join(posix.dirname(name),relative));
      used.add(key);
      return a+key+b;
    });
  imports[nameOf(name)]='data:text/javascript;charset=utf-8;base64,'+Buffer.from(src).toString('base64');
}
for(const key of used)assert.ok(imports[key],key);
function style(path){
  return read(path)
  .replace(/@import url\(['"]\.\/([^?'"]+\.css)(?:\?[^'"]+)?['"]\);/g,(_,name)=>style('css/'+name))
  .replace(/url\(['"]\.\.\/([^?'"]+\.woff2)(?:\?[^'"]+)?['"]\)/g,(_,file)=>'url("data:font/woff2;base64,'+base64(file)+'")');
}
const css=['base','board','ui'].map(k=>style('css/'+k+'.css')).join('\n')+`
.offline-selector{display:grid;gap:4px;margin:10px 0;color:#224742;font-weight:bold;font-size:15px}
.offline-selector select{min-height:44px;width:100%;border:1px solid #8a7650;border-radius:8px;padding:6px;background:#fffaf0;color:#243b36;font-size:16px}
.book-legacy>span{font-size:13px;color:#65533e}
html[data-noting] .book-legacy>span{font-size:0}
html[data-noting] .book-legacy>span::after{content:"试玩记录中 · 仅此页";font-size:13px;color:var(--seal)}
.config-cloud[hidden]{display:none}
.trial-notes{background:#fff9e9;border:1px solid #bfa97d;border-radius:8px;color:#274942;text-align:left;padding:0 10px}
.trial-notes summary{cursor:pointer;font:600 15px/44px system-ui,sans-serif}
.trial-notes p{font-size:14px;line-height:1.6;margin:0 0 8px;color:#463e34}
.trial-notes div{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:7px}
.trial-notes button:not([hidden]){flex:auto;min-height:44px;border:1px solid #4a695b;border-radius:6px;padding:4px 9px;background:#27554d;color:#fff8e8;font-size:15px;cursor:pointer}
.trial-notes button[hidden]{display:none}
`;
const limits="default-src 'none'; img-src data: blob:; media-src blob: data:; connect-src blob: data:; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; font-src data:; base-uri 'none'; form-action 'none'";
let html=template
  .replace('<title>文心棋</title>','<meta http-equiv="Content-Security-Policy" content="'+limits+'">\n  <title>文心棋 · 离线试玩</title>')
  .replace(/^ +<link rel="(?:preload|modulepreload|stylesheet)".*\n/gm,'')
  .replace(/^ +<script type="module" async .*?\n/gm,'')
  .replace('  <script>\n',()=>'<style>\n'+css+'\n</style>\n  <script>\n')
  .replace(/<script type="importmap"[^>]*>.*?<\/script>/,()=>'<script>'+boot+'</script>\n  <script type="importmap">'+encode({imports})+'</script>')
  .replace(/<script type="module" src="js\/ui\/app\.js[^"]+"><\/script>/,'<script type="module">import "wenxin/js/ui/app.js";</script>')
  .replace('</body>',()=>'<script type="text/plain" id="font-license">'+read('assets/fonts/OFL.txt')+'</script>\n</body>');
assert.ok(html.includes('import "wenxin/js/ui/app.js"') && html.includes('data:font/woff2;base64,'));
assert.ok(html.includes('http-equiv="Content-Security-Policy"') && html.includes('id="font-license"'));
assert.ok(!css.includes('@import url(') && !css.includes('url("../'),'离线样式仍需要外部文件');
assert.ok(!/<script [^>]*src=|<link rel="stylesheet"/.test(html));
assert.ok(!html.includes('sb_publishable_'));
html=html.replace(/[ \t]+$/gm,'');
if(process.argv.includes('--check')){
  assert.equal(readFileSync(dest,'utf8').replaceAll('\r\n','\n')===html,true,'请按同一版源码重新构建离线试玩页');
}else {
  mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,html);
}
console.log('双击离线运行',dest,Buffer.byteLength(html),'bytes',Object.keys(imports).length,'modules');
