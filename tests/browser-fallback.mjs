import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(visit=>visit(390,844,async(page,shot)=>{
  await page.click('[data-main-settings]');
  const status=await page.innerText('[data-config-status]');
  assert.match(status,/已用备用配置（故事、支线、支线文心）/);
  await shot('fallback');
  await page.click('[data-setting-back]');
  await page.click('[data-main-try]');
  await page.click('.school-card[data-id=bowen]');
  await page.click('[data-school-confirm]');
  await page.locator('[data-practice-now]').waitFor();
  console.log('无云端、同时缺失三块配置时仍能开局并进入练习');
},{prepare:async page=>{
  await page.route(/\/(?:config|config-dev)\/(?:narrative|sidequests|sidequest-talents|cloud)\.json/,r=>r.fulfill({status:404,body:''}));
  await page.route('**/feihua-content.json*',r=>r.abort());
}}));
