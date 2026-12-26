// 用开发者工具附带的命令行编译器检查所有页面。无需打开 IDE 服务端口。
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { setup, tap } from './mini-host.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const folder = process.env.WX_COMPILER_DIR || 'C:/Program Files (x86)/Tencent/微信web开发者工具/resources/app.asar.unpacked/node_modules/wcc-exec';
const exe = name => join(folder, name + (process.platform === 'win32' ? '.exe' : ''));
const run = (name, files) => execFileSync(exe(name), files.map(f => './'+f), {
  cwd:root, encoding:'utf8', maxBuffer:16*1024*1024, windowsHide:true,
});
const read = path => readFileSync(join(root,path),'utf8');
const manifest = JSON.parse(read('app.json'));
const pages = [...manifest.pages, ...manifest.subpackages.flatMap(pkg => pkg.pages.map(p => pkg.root + '/' + p))];
const wxml = pages.map(page => page + '.wxml').concat('pages/loadout/cards.wxml');
const styles = ['app.wxss', ...wxml.map(f => f.replace('.wxml','.wxss'))];

export async function compile(renderCheck = () => {}) {
  assert.ok(existsSync(exe('wcc')) && existsSync(exe('wcsc')), '请用 WX_COMPILER_DIR 指定开发者工具中 wcc 与 wcsc 所在的目录');
  const css = {};
  for (const entry of styles) {
    const imports = Array.from(read(entry).matchAll(/@import\s+["']([^"']+)["']/g), m => posix.join(posix.dirname(entry),m[1]));
    css[entry] = run('wcsc',[entry,...imports]).replaceAll('%%HERESUFFIX%%','');
    assert.ok(css[entry].trim(),entry);
  }
  const errors = [];
  const log = (...args) => errors.push(args.join(' '));
  const factory = vm.runInNewContext(run('wcc',wxml) + '\n;$gwx;', {
    window:{},console:{log,warn:log,error:log},
  },{timeout:3000});
  const {open} = await setup();
  let snapshots = 0;
  for (const path of pages) {
    const game = path === 'pages/game/game';
    const page = await open(path,{schoolId:'bowen', tutorial:'1'});
    const render = factory('./' + path + '.wxml');
    const check = async (name, expected) => {
      const tree = render(page.data);
      const raw = JSON.stringify(tree);
      assert.ok(tree.children.length && raw.length > 160, path);
      if (expected) assert.ok(raw.includes(expected),name + ' 缺少 ' + expected);
      assert.deepEqual(errors,[],name + ' 模板错误 ' + errors.join(' '));
      await renderCheck({name,tree,style:css['app.wxss'] + '\n' + css[path + '.wxss']});
      snapshots++;
    };
    const name = path.split('/').pop();
    await check(name,game ? '掷骰走一步' : name === 'codex' ? '仰天大笑' : '');
    if (game) {
      page.openStudy();
      await check('study','穷览求心');
      page.closeStudy();
      page.openTalents();
      await check('talents','博览');
      page.closeTalents();
      const practice = page.practice();
      const action = data => tap({request:page.data.dialog.requestId, ...data});
      await check('encounter','周小满');
      page.battleNext(action());
      await check('style','选择出战文体');
      page.pickStyle(action({key:'shi'}));
      await check('manner','选择文风');
      page.pickManner(action({key:page.data.dialog.view.manners[0].key}));
      page.rollDice(action({rev:0}));
      await check('dice','收笔');
      page.finishBattle(action({rev:1}));
      await check('receipt','返回棋盘');
      page.confirmDialog(action());
      await practice;
      const q = page.game.cfg.questions[0];
      const awaiting = page.game.ui.showQuiz(q,{seconds:30});
      await check('quiz','确认作答');
      page.selectOption(action({index:0}));
      page.confirmDialog(action());
      await awaiting;
    } else if (name === 'loadout') {
      page.toggleLocked();
      page.toggleDetail(tap({id:'A001'}));
      await check('cards','豪情入篇');
    }
    page.onHide?.();
    page.onUnload?.();
  }
  // 从编译结果提取实际绑定的事件和 dataset，避免调用了页面方法却漏掉 WXML 按钮。
  const render = factory('./pages/game/game.wxml');
  const buttons = node => [
    ...(node.attr?.bindtap ? [node.attr] : []),
    ...(node.children || []).flatMap(buttons),
  ];
  let choices = 0;
  let seed = 242411;
  const original = Math.random;
  Math.random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    for (const schoolId of ['bowen','qishi','cizong_bi']) {
      const page = await open('pages/game/game',{schoolId});
      const click = (handler, matches = () => true) => {
        const controls = buttons(render(page.data));
        const button = controls.find(a => a.bindtap === handler && matches(a));
        assert.ok(button, schoolId + ' ' + page.data.dialog?.key + ' 缺少可用的 ' + handler);
        const data = Object.fromEntries(Object.entries(button)
          .filter(([k]) => k.startsWith('data-')).map(([key,value]) => [key.slice(5),value]));
        return page[handler](tap(data));
      };
      const enabled = a => !a.class?.includes('--off');
      for (let turn = 0; turn < 125 && !page.data.summary; turn++) {
        const advancing = click('nextTurn');
        for (let step = 0; step < 160 && page.data.busy; step++) {
          await delay(0);
          const d = page.data.dialog;
          if (!d) continue;
          choices++;
          if (d.key === 'battle') {
            if (d.step === 'encounter') click('battleNext');
            else if (d.step === 'style') click('pickStyle',enabled);
            else if (d.step === 'manner') click('pickManner');
            else if (d.step === 'dice') click(d.dice.raw.length ? 'finishBattle' : 'rollDice');
            else click('confirmDialog');
          } else if (d.key === 'scenic') {
            const action = d.view.canStartSideQuest ? 'sidequest' : 'leave';
            click('pickScenicAction',a => a['data-action'] === action);
          } else if (['scenicTalent','replaceTalent'].includes(d.key)) click('cancelChoice');
          else {
            if (d.view?.options?.length || d.key === 'bowen') click('selectOption',enabled);
            if (d.view?.chapter?.candidates?.length) click('pickLine');
            click('confirmDialog');
          }
        }
        assert.ok(!page.data.busy,'未结束的操作 ' + page.data.dialog?.key);
        await advancing;
        assert.ok(!page.data.failed,'本回合中断');
      }
      assert.equal(page.data.summary?.sixDim.length,6);
      const tree = render(page.data);
      assert.ok(JSON.stringify(tree).includes('返回主菜单'));
      assert.deepEqual(errors,[]);
      if (schoolId === 'bowen') {
        await renderCheck({name:'summary',tree,style:css['app.wxss'] + '\n' + css['pages/game/game.wxss']});
        snapshots++;
      }
      page.onUnload();
    }
  } finally { Math.random = original; }
  console.log('三派编译模板实测完成，共操作 ' + choices + ' 次');
  console.log('微信编译通过 · WXML ' + wxml.length + ' / WXSS ' + styles.length + ' / 渲染状态 ' + snapshots);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await compile();
