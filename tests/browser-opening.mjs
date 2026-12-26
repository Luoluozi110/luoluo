import assert from 'node:assert/strict';
import {withBrowser,matrix} from './browser-host.mjs';

await withBrowser(visit => matrix(visit,async (page, shot) => {
  const visible = async selector => {
    const box = await page.locator(selector).boundingBox();
    const {width,height} = page.viewportSize();
    assert.ok(box && box.height >= 43.8 && box.y >= 0 && box.x >= 0 &&
      box.y + box.height <= height + 1 && box.x + box.width <= width + 1,selector+' '+JSON.stringify(box));
  };
  await page.locator('.book-island').evaluate(img=>img.decode());
  await shot('cover');
  await visible('[data-main-start]');
  await visible('[data-main-try]');
  await page.click('[data-main-start]');
  await page.locator('#schoolDetails').waitFor();
  await shot('picker');
  assert.equal(await page.locator('.school-card').count(),3);
  assert.match(await page.innerText('#schoolDetails'),/学力 11/);
  assert.match(await page.innerText('#schoolDetails'),/基础 5.*流派 3.*文心 3/);
  for(const [id,expect] of [['bowen',/8 心得.*45%/],['qishi',/2 构思.*40%/],['cizong_bi',/3 稿页.*50%/]]) {
    const selector='.school-card[data-id="'+id+'"]';
    await visible(selector);
    await page.click(selector);
    assert.match(await page.innerText('#schoolDetails'),expect);
    assert.equal(await page.getAttribute(selector,'aria-pressed'),'true');
    await visible('[data-school-confirm]');
  }
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.getAttribute('[data-id=qishi]','aria-pressed'),'true');
  await page.click('[data-school-confirm]');
  await page.locator('#loadout-screen [data-start]').waitFor();
  await page.click('#loadout-screen [data-start]');
  await page.locator('#nameInput').waitFor();
  await page.reload();
  await page.click('[data-main-try]');
  await page.click('[data-school-confirm]');
  await page.waitForSelector('.ob-intro [data-ok]');
  assert.equal(await page.locator('#nameInput:visible, #loadout-screen [data-start]:visible').count(),0);
}));
