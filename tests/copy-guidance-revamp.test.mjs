import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from './dom-fixture.mjs';
import { intentHint, weaknessHint, settleLines } from '../js/engine/mech-hints.js';
import { RoutePreview } from '../js/ui/route-preview.js';
import { Hud } from '../js/ui/hud.js';
import { gameRules, repoRoot } from './rules-fixture.mjs';

const read = rel => fs.readFileSync(
  rel.startsWith('feihuaqi-miniprogram/') ? new URL(rel, repoRoot) : new URL('../' + rel, import.meta.url),
  'utf8'
);

test('核心引导、叙事与界面移除了翻案腔、造作半文言与待实装占位', () => {
  const checkedFiles = [
    'config/narrative.json',
    'config/schools.json',
    'js/engine/mech-hints.js',
    'js/engine/talent-text.js',
    'js/engine/battle-dice.js',
    'js/ui/app.js',
    'js/ui/battle.js',
    'js/ui/hud.js',
    'js/ui/modals.js',
    'js/ui/codex.js',
    'feihuaqi-miniprogram/pages/game/game.wxml',
    'feihuaqi-miniprogram/pkg-meta/pages/tutorial/tutorial.wxml',
    'feihuaqi-miniprogram/pkg-meta/pages/settings/settings.wxml',
  ];
  const banned = /成熟的构筑|墨将尽，慎之|此僚|临题有人言|不是退却|输的只是状态，不是成长|脚下的路不再由棋盘|页面待实装|腹笥既广/;
  for (const rel of checkedFiles) {
    assert.doesNotMatch(read(rel), banned, `${rel} 不应残留生硬 AI 腔或待实装占位`);
  }
});

test('论战机制提示直接说明对手招数与克制动作，结算给出直白结果', () => {
  const cfg = gameRules();
  const zhou = cfg.npcs[0].npcs[0];
  const ctx = { styleNames: { shi: '诗', ci: '词', lian: '联' }, mannerNames: { haofang: '豪放', wanyue: '婉约' } };
  const hints = intentHint(zhou, { style: 'shi', manner: 'haofang', styleDisclosed: true, mannerDisclosed: true }, ctx);
  assert.ok(hints.some(h => h.tag === '对手打算' && h.title.includes('准备用「诗」应战')));
  assert.ok(hints.some(h => h.tag === '对手招牌'));
  assert.ok(hints.some(h => h.tag === '怎么克制' && /选词.*废掉/.test(h.body)));

  const wHint = weaknessHint(zhou.mech, ctx);
  assert.match(wHint, /克制「声律未稳」.*选词/);

  const settled = settleLines(zhou, {
    tri: { level: 'main', key: '诗兴初发' },
    wea: { hit: true, retention: 0, reason: '改用词体应战' },
    mods: { pct: [], flat: [] }
  });
  assert.ok(settled.some(line => /已被完全封住/.test(line.body)));
  assert.ok(settled.some(line => /克制成功/.test(line.body)));
});

test('HUD 修习可用提醒与前方六格落点预览高亮正常联动', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="hud"></div><div id="peek"></div></body></html>', {
    url: 'http://localhost/', pretendToBeVisual: true
  });
  const prevWin = globalThis.window, prevDoc = globalThis.document, prevLS = globalThis.localStorage;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  try {
    const cfg = gameRules();
    const hud = new Hud(document.querySelector('#hud'));
    const baseState = {
      attrs: { shi: 5, ci: 5, lian: 5, bi: 5, xue: 5, si: 5 },
      inspiration: 20, inspirationMax: 54, sky: [], passive: [], active: [], synergies: [],
      nextBattlePct: 0, school: {}, schoolState: {}, log: [], turn: 1, phase: 'child', playerName: '',
      abilityState: { insight: 4, strategy: { charges: 1, plan: 'guard' }, manuscript: { pages: 0 } }
    };
    const fakeGame = {
      cfg,
      insightCost: () => 4,
      manuscriptQuote: () => ({ ok: false }),
      talentConversionStatus: () => ({ available: false }),
      abilityFeedback: () => ({ insightCap: 8, strategyCap: 3, manuscriptCap: 3, strategyRemainder: 0, strategyProgressNeed: 10 })
    };
    hud.render(baseState, fakeGame);
    assert.equal(document.querySelector('#abilityBtn').textContent, '修习 · 可用');

    baseState.abilityState.insight = 1;
    hud.render(baseState, fakeGame);
    assert.equal(document.querySelector('#abilityBtn').textContent, '修习');

    const selected = [];
    const rp = new RoutePreview(document.querySelector('#peek'));
    rp.onSelect = item => selected.push(item ? item.steps : null);
    rp.update(cfg.board, { routeIndex: 0, pos: 0, ringId: 'outer', phaseGateSeen: {}, turn: 1 });
    rp.expand(true);
    assert.match(document.querySelector('#peek .route-detail').textContent, /掷出 1 点 →/);
    assert.equal(selected.at(-1), 1);
    rp.expand(false);
    assert.equal(selected.at(-1), null);
    if (hud._vpTimer) clearTimeout(hud._vpTimer);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.localStorage = prevLS;
    dom.window.close();
  }
});

test('小程序战斗投影提供百分比相性与持续可见的克制提示', async () => {
  const { createUiAdapter } = await import(new URL('feihuaqi-miniprogram/utils/ui-adapter.js', repoRoot));
  const cfg = gameRules();
  let captured = null;
  const ui = createUiAdapter({
    sink(evt) {
      if (evt.type === 'request' && evt.key === 'battle') {
        captured = evt.view;
        evt.resolve({ result: 'win' });
        return true;
      }
    }
  });
  await ui.runBattle({
    label: '论战',
    topic: '春江花月夜',
    themeName: '山水',
    npc: cfg.npcs[0].npcs[0],
    inspiration: 12,
    manners: ['wanyue'],
    mannerNames: { wanyue: '婉约' },
    affinityOf: () => 0.15,
    styleScore: () => 60,
    canUseStyle: () => true,
    styleHint: () => '提示',
    activeTalents: []
  });
  assert.ok(captured);
  assert.equal(captured.manners[0].affinityPct, '+15%');
  assert.match(captured.weaknessText, /克制「声律未稳」/);
});
