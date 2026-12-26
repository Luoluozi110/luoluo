// 打印对局状态的字段结构，用于确定「视图模型」要投影哪些字段。
// 用法：先 node test/smoke-run.mjs 生成 .tmp，再 node test/inspect-state.mjs

import { stage } from './_stage.mjs';

const loader = await stage();
const load = (rel) => loader.load(rel);

const { Game } = await load('engine/game.js');
const { normalizeConfig } = await load('engine/config.js');
const { RAW_CONFIG } = await load('engine/embed-config.js');
const { createUiAdapter } = await load('utils/ui-adapter.js');

const cfg = normalizeConfig(JSON.parse(JSON.stringify(RAW_CONFIG)));
const ui = createUiAdapter({ autoAnswer: true, sink: () => {} });
const game = new Game(cfg, ui, Math.random);
const s = game.start((cfg.schools[0] || {}).id, { loadout: [], name: '试笔' });

console.log('--- state 顶层字段 ---');
console.log(Object.keys(s).sort().join(', '));
console.log('\n--- 关键标量 ---');
for (const k of ['turn', 'lap', 'phase', 'inspiration', 'inspirationMax', 'cellId', 'pos', 'routeIndex', 'over', 'endReason', 'playerName']) {
  console.log(`${k} = ${JSON.stringify(s[k])}`);
}
console.log('\n--- attrs ---');
console.log(JSON.stringify(s.attrs));
console.log('\n--- battle ---');
console.log(JSON.stringify(s.battle));
console.log('\n--- school ---');
console.log(JSON.stringify({ id: s.school && s.school.id, name: s.school && s.school.name, homeManner: s.school && s.school.homeManner }));
console.log('\n--- progress() ---');
console.log(JSON.stringify(game.progress()));
console.log('\n--- currentCell() ---');
console.log(JSON.stringify(game.currentCell()));
console.log('\n--- 推进 6 回合后 ---');
for (let i = 0; i < 6; i++) await game.playTurn();
console.log(`turn=${game.s.turn} inspiration=${game.s.inspiration} phase=${game.s.phase}`);
console.log('attrs=' + JSON.stringify(game.s.attrs));
console.log('currentCell=' + JSON.stringify(game.currentCell()));
