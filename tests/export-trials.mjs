import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {repoRoot,gameRules} from './rules-fixture.mjs';
import {applyProjectOverride,CONTENT_KEYS} from '../js/engine/config.js';
import {variantProject} from './balance-variants.mjs';

// 输出可通过本机「载入自定义配置」导入的补丁。正式配置与云端工程均不写入。
const path=new URL('docs/wenxinqi-review-20261227/execution/trials/',repoRoot);
const source=JSON.parse(readFileSync(new URL('feihua-content.json',repoRoot),'utf8'));
const blocks={
  'early-four':['board'],interactive:['board'],
  palace:['talents','talent-upgrade','synergies'],poetry:['synergies']
};
const check=process.argv.includes('--check');
if(!check)mkdirSync(path,{recursive:true});
const base=gameRules();
for(const [index,[name,keys]] of Object.entries(blocks).entries()){
  const variant=variantProject(structuredClone(source),name);
  const out={_type:source._type,numericVersion:source.numericVersion,_version:100*source._version+index+1};
  const diff=Object.keys(source).filter(k=>JSON.stringify(source[k])!==JSON.stringify(variant[k]));
  assert.deepEqual(diff.sort(),[...keys].sort());
  for (const k of keys){
    assert.ok(CONTENT_KEYS.includes(k));
    out[k]=variant[k];
  }
  const full=applyProjectOverride(base,variant,{requireType:true});
  const merged=applyProjectOverride(base,out,{requireType:true});
  for(const key of keys)assert.deepEqual(merged[key],full[key]);
  const url=new URL(name+'.json',path);
  if(check)assert.deepEqual(JSON.parse(readFileSync(url,'utf8')),out);
  else writeFileSync(url,JSON.stringify(out,null,2)+'\n');
  console.log(check?'已核对':'已导出',name,out._version,keys.join('/'));
}
