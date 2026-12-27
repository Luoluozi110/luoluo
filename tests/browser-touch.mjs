import assert from 'node:assert/strict';
import { withBrowser, matrix, checkPrimary } from './browser-host.mjs';

async function hit(page, selector) {
  const button = page.locator(selector).first();
  await button.waitFor();
  await button.scrollIntoViewIfNeeded();
  const blocked = await button.evaluate(el => {
    const { left, top, width, height } = el.getBoundingClientRect();
    const points = [[.5,.5], [.15,.5], [.85,.5], [.5,.18], [.5,.82]];
    return points.filter(([x,y]) => !el.contains(document.elementFromPoint(left + width*x, top + height*y)));
  });
  assert.deepEqual(blocked, [], selector + ' 按钮被遮挡 ' + JSON.stringify(blocked));
  await button.click();
}

await withBrowser(visit => matrix(visit, async (page, shot) => {
  await page.click('[data-main-onboarding]');
  await page.click('[data-guide-start]');
  await page.click('.school-card[data-id=bowen]');
  await page.click('[data-school-confirm]');
  await page.locator('#modalLayer .ob-intro [data-ok]').waitFor();
  await page.waitForTimeout(510);
  await checkPrimary(page.locator('[data-practice-now]'));
  await shot('intro');
  await hit(page, '#modalLayer .ob-intro [data-ok]');
  await page.click('#modalLayer .stage-intro button');
  await page.waitForTimeout(750);
  await shot('board');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  const overlaps = await page.evaluate(() => {
    const pairs = [];
    const buttons = [...document.querySelectorAll('#hud button, #ob-badge, #menuBtn, #soundToggle')]
      .filter(b => b.offsetWidth && b.offsetHeight && !b.closest('.pc-body'));
    for (let i=0; i<buttons.length; i++) for (const other of buttons.slice(i+1)) {
      const a = buttons[i].getBoundingClientRect(), b = other.getBoundingClientRect();
      if (Math.min(a.right,b.right) - Math.max(a.left,b.left) > 1 &&
          Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > 1) pairs.push([buttons[i].id,other.id]);
    }
    return pairs;
  });
  assert.deepEqual(overlaps, [], '控件重叠 ' + JSON.stringify(overlaps));
  await hit(page, '.route-summary');
  assert.equal(await page.locator('[data-steps]').count(),6);
  await hit(page,'[data-steps="6"]');
  assert.match(await page.innerText('.route-detail'),/经义堂/);
  await shot('route');
  await hit(page,'[data-steps="1"]');
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('.route-summary','aria-expanded'),'false');
  await hit(page, 'button#ob-badge');
  await page.click('.ob-confirm [data-cancel]');
  await page.locator('#ob-badge').press('Enter');
  await page.click('.ob-confirm [data-cancel]');
  await hit(page, '#menuBtn');
  await page.locator('#menuBtn.on').waitFor();
}));
