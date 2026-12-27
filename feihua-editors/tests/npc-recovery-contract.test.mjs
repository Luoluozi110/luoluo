import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const findNpc = (data, id) => {
  const tiers = Array.isArray(data) ? data : Object.values(data.npcs || {});
  return tiers.flatMap(tier => tier.npcs || []).find(npc => npc.id === id);
};

const workspaceRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = readJson(join(workspaceRoot, 'feihua-content.json'));
const web = existsSync(join(workspaceRoot, 'js/engine/numeric.js'))
  ? workspaceRoot : join(workspaceRoot, 'feihuaqi-playable');
const playable = readJson(join(web, 'config/npcs.json'));
const { normalizeNumericRates, NUMERIC_VERSION } = await import(
  pathToFileURL(join(web,'js/engine/numeric.js'))
);
const seedContext = { window: {} };
vm.runInNewContext(readFileSync(join(workspaceRoot, 'feihua-editors/assets/js/seed-npcs.js'), 'utf8'), seedContext);
const seedNpcs = JSON.parse(JSON.stringify(seedContext.window.GAME_NPCS));

const recovered = {
  npc_tongsheng_1: {
    id: 'npc_tongsheng_1',
    name: '胡丹阳',
    title: '枕月观云',
    style: 'si',
    attrs: { shi: 5, ci: 5, lian: 5, bi: 5, xue: 5, si: 15 },
    mech: {
      signature: { template: 'sig_steady_pressure', name: '识破重复', pct: 0.06, bias: 1.3, floor: 5, ceiling: 5 },
      weakness: { template: 'wea_go_against_zeitgeist', name: '逆潮立骨', minAffinity: 0, retention: 0.003, playerBonus: 0 },
      intent: { template: 'int_declared_stance', name: '定策意图' }
    },
    stageForcedWhen: {
      primary: 'si', minExclusive: 10,
      strictlyHigherThan: ['shi', 'ci', 'lian', 'bi', 'xue']
    }
  },
  npc_juren_1: {
    id: 'npc_juren_1',
    name: '江嫄',
    title: '一叶舟主',
    style: 'lian',
    focusAttr: 'lian',
    attrs: { shi: 21, ci: 21, lian: 33, bi: 20, xue: 21, si: 24 },
    mech: {
      signature: { name: '偏联力专精', template: 'sig_dice_response', style: 'lian', pct: 0.06, bias: 1.3, steps: [14, 9, 4], cap: 22 },
      weakness: { template: 'wea_limited_extra_dice', name: '跨场换策', layerReduce: 1, maxExtraDice: 1, retention: 0.003, playerBonus: 0 },
      intent: { template: 'int_pattern_hunt', name: '审律意图' }
    },
    stageForcedWhen: {
      primary: 'lian', minExclusive: 28,
      strictlyHigherThan: ['shi', 'ci']
    }
  }
};

assert.ok(Number.isSafeInteger(root._version) && root._version>=14,'低于恢复版本的工程不得替代当前数据');
assert.equal(root.numericVersion,NUMERIC_VERSION);
const runtime=normalizeNumericRates({numericVersion:root.numericVersion,npcs:structuredClone(playable)}).npcs;
assert.equal(playable.reduce((sum, tier) => sum + (tier.npcs || []).length, 0), 35, '普通 NPC 总数应为 35');
for (const [id, expected] of Object.entries(recovered)) {
  const display={...expected,difficultyRole:'basic',beginnerWeight:100,standardWeight:100};
  const stored=structuredClone(display);
  // 只有比例字段转为万分比整数。属性、分数、追加骰上限都保留原单位。
  Object.assign(stored.mech.signature,{pct:600,bias:13000});
  stored.mech.weakness.retention=30;
  for(const [source,data] of [['根工程',root],['游戏配置',playable],['编辑器种子',seedNpcs]]) {
    assert.deepEqual(findNpc(data,id),stored,id+' '+source+' 数据恢复完整');
  }
  assert.deepEqual(findNpc(runtime,id),display,id+' 游戏实际使用的比例、分值与权重');
}

console.log('npc-recovery-contract.test.mjs: 两条具名 NPC 在当前版本三处数据源中一致 ✓');
