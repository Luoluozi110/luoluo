import {readFileSync,existsSync} from 'node:fs';
import {normalizeConfig} from '../js/engine/config.js';
import {normalizeNumericRates, NUMERIC_VERSION} from '../js/engine/numeric.js';

export const webRoot = new URL('../',import.meta.url);
export const repoRoot = existsSync(new URL('feihua-editors/',webRoot)) ? webRoot : new URL('../',webRoot);
export const storedBlock = name => JSON.parse(readFileSync(new URL('config/' + name + '.json',webRoot),'utf8'));

// 规则测试读取与游戏相同的运行值，编辑器与序列化测试保留原始整数。
export function ruleBlock(name) {
  return normalizeNumericRates({numericVersion:NUMERIC_VERSION,[name]:storedBlock(name)})[name];
}
export function gameRules() {
  const keys = ['attrs','inspiration','board','questions','events','talents','schools',
    'affinity','npcs','sky','grades','album','synergies','npc-mechanics','talent-upgrade',
    'narrative','sidequests','sidequest-npcs','sidequest-talents'];
  return normalizeConfig(Object.fromEntries(keys.map(key => [key,storedBlock(key)])));
}
