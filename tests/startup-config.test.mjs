import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=new URL('../',import.meta.url);
const read=f=>readFileSync(new URL(f,root),'utf8');

test('页面预载和应用入口使用同一个模块地址，目录内文件和缓存戳一致',()=>{
  execFileSync(process.execPath,[fileURLToPath(new URL('tests/build-web-map.mjs',root)),'--check']);
  const html=read('index.html');
  const {imports}=JSON.parse(html.match(/<script type="importmap"[^>]*>(.*?)<\/script>/)[1]);
  for(const [key,dest] of Object.entries(imports))assert.equal(dest,imports[key.split('?')[0]]);
  for(const match of html.matchAll(/(?:src|href)="(js\/[^"]+\.js\?v=[^"]+)"/g)){
    const key='./'+match[1].split('?')[0];
    assert.equal('./'+match[1],imports[key]);
  }
  assert.match(html,/<script type="module" async src="js\/ui\/startup-config\.js\?v=/);
  assert.ok(html.indexOf('async src="js/ui/startup-config.js')<html.indexOf('</head>'));
  assert.match(read('js/ui/app.js'),/cfg = await initialConfig/);
});

test('预读配置只发一次，缺失可选项可以降级，必需项失败能由界面捕获',async t=>{
  const original=globalThis.fetch,counts={};
  t.after(()=>globalThis.fetch=original);
  globalThis.fetch=async url=>{
    counts[url]=(counts[url]||0)+1;
    if(url.includes('narrative'))return {ok:false};
    return {ok:true,text:async()=>read(url)};
  };
  const a=await import('../js/ui/startup-config.js');
  const b=await import('../js/ui/startup-config.js');
  assert.equal(a.initialConfig,b.initialConfig);
  const cfg=await a.initialConfig;
  assert.ok(cfg.board.route.length===192&&cfg.numericVersion===3);
  assert.equal(counts['config/narrative.json'],1);
  assert.equal(counts['config-dev/narrative.json'],1);
  assert.ok(Object.values(counts).every(n=>n===1));
  globalThis.fetch=async()=>{throw Error('offline')};
  const offline=await import('../js/ui/startup-config.js?offline');
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(offline.initialConfig,/配置缺失/);
});

test('8 个可选块逐个缺失和全缺仍能走一回合，随后完整工程能恢复所有文心与羁绊',async t=>{
  const {loadConfig,applyProjectOverride,configSource}=await import('../js/engine/config.js');
  const {Game}=await import('../js/engine/game.js');
  const {repoRoot}=await import('./rules-fixture.mjs');
  const {createUiAdapter}=await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js',repoRoot));
  const original=globalThis.fetch,project=JSON.parse(read('feihua-content.json'));
  t.after(()=>globalThis.fetch=original);
  const keys=['album','synergies','npc-mechanics','talent-upgrade','narrative','sidequests','sidequest-talents','sidequest-npcs'];
  for (const absent of [...keys.map(k=>[k]),keys]){
    globalThis.fetch=async url=>absent.some(k=>url.endsWith('/'+k+'.json'))?{ok:false}:{ok:true,text:async()=>read(url)};
    const cfg=await loadConfig();
    for(const k of absent)assert.equal(configSource[k],'缺失');
    const g=new Game(cfg,createUiAdapter({autoAnswer:true}),()=>.1);
    g.start('bowen',{tutorial:true});
    await g.playTurn();
    assert.equal(g.s.turn,1);
    if(absent.includes('sidequest-talents')){
      assert.ok(cfg.synergies.every(s=>s.members.every(id=>cfg.talentById.has(id))));
      if(!absent.includes('synergies')){
        assert.ok(cfg.synergies.some(s=>s.id==='S24'));
        assert.ok(cfg.synergies.length<project.synergies.length);
      }
    }
    const restored=applyProjectOverride(cfg,project,{requireType:true});
    assert.equal(restored.synergies.length,project.synergies.length);
    assert.ok(restored.talentById.has('T041'));
    assert.ok(restored.narrative.hiddenFinal.invite.text);
    assert.ok(restored.sidequests.routes.length);
    assert.ok(!cfg.narrative||!absent.includes('narrative'));
  }
  for (const key of ['narrative','sidequests']){
    globalThis.fetch=async url=>({ok:true,text:async()=>url.endsWith('/'+key+'.json')?'{}':read(url)});
    await assert.rejects(loadConfig(),new RegExp(key));
  }
});
