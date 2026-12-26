// main-menu-entry.test.mjs —— 游戏前主菜单结构与跳转静态回归
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../js/ui/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../css/opening.css', import.meta.url), 'utf8');

assert.match(app, /buildMenu\(\);\s*openMainMenu\(\{ resync: false \}\);/,
  '启动时先进入独立主菜单，不直接进入选流派页');
assert.match(app, /function openMainMenu\(opts = \{\}\)/, '存在主菜单入口函数');
assert.match(app, /function openSchoolScreen\(opts = \{\}\)/, '选流派仍为独立页面');

const menu = app.slice(app.indexOf('function buildMainMenu()'), app.indexOf('function openOnboardingHub()'));
for (const action of ['start', 'try', 'continue', 'onboarding', 'settings', 'help']) {
  assert.ok(menu.includes('data-main-' + action));
}
assert.match(menu, /canContinue \? [^]*?data-main-continue[^]*?newActions\}/, '有存档时优先续局');
assert.match(menu, /data-main-try[^]*?startOnboardingTutorial\(\)/, '新玩家直接进入教学');
assert.match(menu, /testMode \? [^]*?data-main-content-test/, '测试按钮只显示在测试入口');
assert.match(app, /startGame\(school.id, \[\], '小书生', \{tutorial:true\}\)/, '教学可用空行囊和默认名号');
assert.match(app, /const canContinue = hasRun\(\)/, '主菜单实时检测是否有可继续存档');
assert.match(app, /data-main-start[^]*?openSchoolScreen\(\{ resync: false \}\)/,
  '开始游戏进入选流派的新局链');
assert.match(app, /data-main-continue[^]*?if \(hasRun\(\)\) loadGame\(\)/,
  '继续游戏只在仍有存档时调用 loadGame');

const hubStart = app.indexOf('function openOnboardingHub()');
const guideStart = app.indexOf('function openOnboardingGuide()', hubStart);
const settingsStart = app.indexOf('function openMainSettings()', guideStart);
assert.ok(hubStart > -1 && guideStart > hubStart && settingsStart > guideStart, '入门卷主页面/规则提纲/设置依次存在');
const hub = app.slice(hubStart, guideStart);
// 入门卷主页面（hub）：提供「开始教学局 / 继续教学局」真实教学局入口（不依赖正式首局链）
assert.match(hub, /开始教学局/, '主页面提供开始教学局入口');
assert.match(hub, /data-guide-start[^]*?startOnboardingTutorial\(\)/, '开始教学局走独立教学开局链');
assert.match(hub, /loadGame\(\{ tutorial: true \}\)/, '有教学存档时可继续教学局');
assert.match(app, /function startOnboardingTutorial\(\)[\s\S]*?openSchoolScreen\(\{ resync: false, tutorial: true \}\)/, '教学开局复用选流派链并打 tutorial 标记');
const guide = app.slice(guideStart, settingsStart);
// 规则提纲页保持独立静态说明，不直接创建 Game / 正式局
assert.ok(guide.includes('论战怎么算？文心怎么用？'), '规则提纲页聚焦论战与文心');
assert.ok(!/new Game\(|game\.start\(/.test(guide), '规则提纲不创建 Game');
assert.match(guide, /data-guide-back[^]*?openOnboardingHub\(\)/, '规则提纲可返回入门卷主页面');
// 教学局独立存档槽与结束清理
assert.match(app, /RUN_SAVE_TUTORIAL_KEY/, '教学局使用独立存档槽');
assert.match(app, /function endOnboardingTutorial\(\)[\s\S]*?clearRun\(RUN_SAVE_TUTORIAL_KEY\)/, '结束教学局会清独立教学存档');
assert.match(app, /data-restart[^]*?(endOnboardingTutorial|openMainMenu)/, '局内菜单仍可退出/结束');
assert.match(app, /setCodexSilent\(tutorial\)/, '教学局开启图鉴静默，演练不计跨局图鉴');

assert.match(app, /function openMainSettings\(\)/, '设置入口存在');
const sound = fs.readFileSync(new URL('../js/ui/sound-settings.js', import.meta.url), 'utf8');
assert.match(app, /bindSoundControls\(ov\)/, '设置绑定声音分控');
assert.match(sound, /setMuted\(!isMuted\(\)\)/, '设置可切换总静音');
assert.match(sound, /setVolume\(key,input.value\)/, '音量滑杆独立响应');
assert.match(app, /setTier\(getTier\(\) === 'low' \? 'high' : 'low'\)/, '设置可切换画质');
assert.match(app, /function openMainHelp\(\)/, '说明入口存在');
assert.match(app, /data-school-back[^]*?openMainMenu\(\{ resync: false \}\)/,
  '选流派页可返回主菜单');
assert.match(app, /data-restart[^]*?openMainMenu\(\)/, '局内菜单返回主菜单');

assert.match(css, /\.opening-book \{ display: grid; grid-template-columns:/);
assert.match(css, /@media \(max-width:780px\)[^]*?\.opening-book \{ display:flex; flex-direction:column/);
assert.match(css, /@media \(orientation:landscape\) and \(max-height:520px\)/);
console.log('main-menu-entry.test.mjs: 主菜单顺序 / 存档启用 / 独立入门卷 / 设置说明 / 响应式 全部通过');
