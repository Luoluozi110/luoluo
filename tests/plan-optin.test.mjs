#!/usr/bin/env node
// 回归：布局谋篇改为「主动点击触发」，playTurn 不应每回合自动弹窗。
import assert from 'node:assert/strict';
import { Game } from '../js/engine/game.js';
import {gameRules as buildCfg} from './rules-fixture.mjs';

function makeUI() {
  const ui = { floatAttrs() {}, floatInspiration() {}, onState() {}, toast() {}, highlightCell() {}, showQuizResult() {}, showSky() {}, skyExpired() {}, showTalentGain() {}, showPalaceIntro() {}, async showResult() {}, async askReplaceTalent() { return 0; }, async askScenic() { return false; }, async showQuiz() { return { index: 0, timedOut: false }; }, async showEvent() { return 0; }, async runBattle() { return { win: true, score: 1, oppScore: 0 }; } };
  ui.promptCalls = 0;
  ui.showPlannedMovePrompt = () => { ui.promptCalls++; return Promise.resolve(false); };
  ui.showDice = () => {};
  ui.movePiece = () => {};
  ui.syncStageRing = () => {};
  ui.showStageChange = async () => {};
  return ui;
}

const cfg = buildCfg();
const ui = makeUI();
const g = new Game(cfg, ui, () => 0.5);
g.start('bowen', { name: '测' });
g.s.inspiration = 30; g.s.inspirationMax = 48;
await g.grantTalent(cfg.talentById.get('TA08'), { silent: true });

// 关键回归：拥有布局谋篇时，playTurn 不应自动弹窗
await g.playTurn();
assert.equal(ui.promptCalls, 0, 'playTurn 不应自动弹出布局谋篇弹窗');

// 主动定策后，下一次 playTurn 应消费 plannedMoveDice，且仍不自动弹窗
assert.equal(g.planMoveDice(3), true, '可主动定策');
assert.equal(g.s.plannedMoveDice, 3, '定策值已写入');
g.s.inspiration = 40; // 保证不封笔
await g.playTurn();
assert.equal(ui.promptCalls, 0, '定策后 playTurn 仍不自动弹窗');
assert.equal(g.s.plannedMoveDice, null, '定策值已被本次掷骰消费');

console.log('布局谋篇·主动触发回归：playTurn 不再自动弹窗，定策值于掷骰时生效，全部通过');
