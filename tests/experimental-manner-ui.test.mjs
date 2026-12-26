import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../js/ui/battle.js', import.meta.url), 'utf8');
assert.match(source, /const isExperimental = m === session\.experimentalManner/, '按配置识别实验文风');
assert.match(source, /Number\(session\.experimentalMannerPct\)/, '使用会话锁定的实验值');
assert.match(source, /isExperimental \? .*本场实验.*experimentPct/, '实验结果在选择前公开，与结算预览一致');
console.log('experimental-manner-ui.test.mjs: 实验风格显示本场锁定值 ✓');
