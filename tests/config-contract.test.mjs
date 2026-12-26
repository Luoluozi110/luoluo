import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateConfig, validateProject, applyProjectOverride, normalizeConfig } from '../js/engine/config.js';

const names = ['attrs','inspiration','board','questions','events','talents','schools','affinity','npcs','sky','grades','album','synergies','npc-mechanics','talent-upgrade','narrative','sidequests','sidequest-talents'];
const raw = {};
for (const name of names) raw[name] = JSON.parse(readFileSync(new URL(`../config/${name}.json`, import.meta.url), 'utf8'));

const clone = value => JSON.parse(JSON.stringify(value));

const valid = validateConfig(raw);
assert.equal(valid.ok, true, JSON.stringify(valid.errors.slice(0, 5)));

const missingNpcId = clone(raw);
missingNpcId.npcs[0].npcs[0].id = '';
let result = validateConfig(missingNpcId);
assert.equal(result.ok, false);
assert.ok(result.errors.some(x => x.path === 'npcs[0].npcs[0].id' && x.code === 'id'));

const duplicateNpcId = clone(raw);
duplicateNpcId.npcs[1].npcs[0].id = duplicateNpcId.npcs[0].npcs[0].id;
result = validateConfig(duplicateNpcId);
assert.ok(result.errors.some(x => x.path === 'npcs[1].npcs[0].id' && x.code === 'duplicate_id'));

const badAnswer = clone(raw);
badAnswer.questions[0].answer = 999;
result = validateConfig(badAnswer);
assert.equal(result.ok, false);
assert.ok(result.errors.some(x => x.path === 'questions[0].answer'));

const badScenario = clone(raw);
badScenario.questions[0].scenario = '太短';
badScenario.questions[0].optionActs[0] = '短';
result = validateConfig(badScenario);
assert.ok(result.errors.some(x => x.path === 'questions[0].scenario'));
assert.ok(result.errors.some(x => x.path === 'questions[0].optionActs[0]'));

const leakedChoice = clone(raw);
const choiceIndex = leakedChoice.questions.findIndex(q => q.type === 'choice');
leakedChoice.questions[choiceIndex].scenario = raw.questions[0].scenario;
leakedChoice.questions[choiceIndex].optionActs = raw.questions[0].optionActs;
result = validateConfig(leakedChoice);
assert.ok(result.errors.some(x => x.path === `questions[${choiceIndex}].scenario`));
assert.ok(result.errors.some(x => x.path === `questions[${choiceIndex}].optionActs`));

const badChoiceAxes = clone(raw);
badChoiceAxes.questions[choiceIndex].options[0].inkTags = ['逐名', '求真'];
result = validateConfig(badChoiceAxes);
assert.ok(result.errors.some(x => x.path === `questions[${choiceIndex}].options[0].inkTags`));

const legacyKnowledge = clone(raw);
delete legacyKnowledge.questions[0].scenario;
delete legacyKnowledge.questions[0].optionActs;
assert.equal(validateConfig(legacyKnowledge).ok, true, '旧知识题仍应兼容');

const badUpgrade = clone(raw);
badUpgrade['talent-upgrade'].UNKNOWN = { maxLevel: 2, upCost: [1], levels: [{ effect: {} }, { effect: {} }] };
result = validateConfig(badUpgrade);
assert.ok(result.errors.some(x => x.code === 'missing_ref' && x.path === 'talent-upgrade.UNKNOWN'));

const badRoute = clone(raw);
badRoute.board.route[0].cellId = 99999;
result = validateConfig(badRoute);
assert.ok(result.errors.some(x => x.path === 'board.route[0].cellId'));

const badSecretGate = clone(raw);
badSecretGate.board.hiddenFinalRing.requirements.allAlbums = false;
result = validateConfig(badSecretGate);
assert.ok(result.errors.some(x => x.path === 'board.hiddenFinalRing.requirements'));

const badSecretNpc = clone(raw);
badSecretNpc.npcs.find(t => t.isHiddenFinal).npcs[0].attrs.si = 49;
result = validateConfig(badSecretNpc);
assert.ok(result.errors.some(x => x.path.endsWith('.attrs')));

const badAlbumBranch = clone(raw);
badAlbumBranch.album[0].branches[0].id = badAlbumBranch.album[0].branches[1].id;
result = validateConfig(badAlbumBranch);
assert.ok(result.errors.some(x => x.code === 'duplicate_id' && x.path.includes('.branches[1].id')));
const badAlbumEffectLevel = clone(raw);
badAlbumEffectLevel.album[0].branches[0].effects[0].minLevel = 0;
result = validateConfig(badAlbumEffectLevel);
assert.ok(result.errors.some(x => x.path.includes('.branches[0].effects[0].minLevel')));
const legacyAlbum = clone(raw);
legacyAlbum.album = legacyAlbum.album.map(card => { delete card.branches; delete card.growth; return card; });
assert.equal(validateConfig(legacyAlbum).ok, true, '旧名篇无成长字段仍应兼容');

const incomplete = validateProject({ _type: 'feihua-content', talents: raw.talents });
assert.equal(incomplete.ok, false);
assert.ok(incomplete.errors.some(x => x.code === 'required'));

const normalized = normalizeConfig(clone(raw));
const legacyPatch = { _type: 'feihua-content', questions: raw.questions.slice(0, 2) };
assert.throws(
  () => applyProjectOverride(normalized, legacyPatch, { requireType: true }),
  /数值版本不匹配.*工程 1/
);
const patch = { _type: 'feihua-content', numericVersion: raw.attrs.numericVersion, questions: raw.questions.slice(0, 2) };
assert.equal(validateProject(patch, { requireComplete: false }).ok, true);
const merged = applyProjectOverride(normalized, patch, { requireType: true });
assert.equal(merged.questions.length, 2);

const oldNpcProject = { _type: 'feihua-content', numericVersion: raw.attrs.numericVersion, npcs: clone(raw.npcs) };
const oldKang = oldNpcProject.npcs.find(tier => tier.id === 'zhukaoguan').npcs.find(npc => npc.name === '康尔玉');
oldKang.id = '';
const migratedNpcs = applyProjectOverride(normalized, oldNpcProject, { requireType: true });
const migratedKang = migratedNpcs.npcs.find(tier => tier.id === 'zhukaoguan').npcs.find(npc => npc.name === '康尔玉');
assert.equal(migratedKang.id, 'kang_er_yu', '旧工程的康尔玉 ID 会在载入前恢复');

// 云端内容工程可能只带主路线，不能覆盖掉本地正式配置中的隐藏终圈资格与入口。
const cloudBoard = clone(raw.board);
delete cloudBoard.hiddenFinalRing;
const mergedWithoutSecretRing = applyProjectOverride(normalized, {
  _type: 'feihua-content',
  numericVersion: raw.attrs.numericVersion,
  board: cloudBoard
}, { requireType: true });
assert.ok(mergedWithoutSecretRing.board.hiddenFinalRing, '云端旧棋盘缺少隐藏终圈时应保留本地配置');
assert.equal(mergedWithoutSecretRing.board.hiddenFinalRing.battleCellId, raw.board.hiddenFinalRing.battleCellId);

assert.throws(
  () => applyProjectOverride(normalized, { _type: 'wrong', questions: [] }, { requireType: true }),
  /_type/
);

console.log('config-contract.test.mjs: 本地配置 / 云端补丁 / 引用与字段路径校验全部通过');
