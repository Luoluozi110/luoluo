import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withBrowser} from './browser-host.mjs';

const raw = JSON.parse(readFileSync(new URL('../feihua-content.json',import.meta.url),'utf8'));
const cache = 'feihua_cloud_config_cache_v3_staged_rings';
let served = {...raw, _version:1001};
const status = '[data-config-status]';

await withBrowser(visit => visit(390,844,async (page, shot) => {
  const check = async expected => {
    await page.click('[data-main-settings]');
    await page.locator(status).filter({hasText: expected}).waitFor();
    const data = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cache);
    assert.equal(data.project._version,1001);
    assert.deepEqual(data.project.talents,raw.talents);
    assert.deepEqual(data.project.attrs,raw.attrs);
    return page.locator(status).innerText();
  };
  console.log(await check(/云端 v1001/));
  served = {...raw, _version:1002,numericVersion:2};
  await page.reload();
  const message = await check(/沿用上次有效配置/);
  assert.match(message,/云端 v1001.*数值版本不匹配/);
  console.log(message);
  await shot('config-fallback');
  served = {_type:'feihua-content',numericVersion:3,_version:1003,questions:raw.questions.slice(0,2)};
  await page.reload();
  await page.click('[data-main-settings]');
  await page.locator(status).filter({hasText:'云端 v1003'}).waitFor();
  assert.doesNotMatch(await page.innerText(status),/沿用/);
  const cached = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cache);
  assert.deepEqual(cached.project,served);
  console.log('v1003 题库补丁已经替换坏包，缓存保持原始单位');
}, {project:()=>JSON.stringify(served)}));
