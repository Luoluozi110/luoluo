import assert from 'node:assert/strict';
import {withBrowser} from './browser-host.mjs';

await withBrowser(async visit=>{
  for(const [w,h] of [[390,844],[844,390],[1440,900]])await visit(w,h,async(page,shot)=>{
    const press=key=>page.keyboard.press(key);
    const focused=selector=>page.waitForFunction(sel=>document.activeElement.matches(sel),selector);
    const click=s=>page.locator(s).click();
    await page.locator('[data-main-settings]').focus();
    await press('Enter');
    await focused('[role=dialog]');
    await press('Shift+Tab');
    await focused('[data-setting-back]');
    await press('Tab');
    assert.ok(await page.evaluate(()=>!!document.activeElement.closest('.mainSettings')));
    await press('Escape');
    await focused('[data-main-settings]');
    await press('Enter');
    await click('.mainSettings:not([inert]) [data-setting-content]');
    await focused('.config-modal');
    await page.locator('.config-cloud summary').focus();
    await press('Enter');
    await press('Tab');
    await focused('#cloudUrlInput');
    await press('Escape');
    await focused('[data-main-settings]');
    await click('[data-main-help]');
    await focused('[role=dialog]');
    await press('Escape');
    await focused('[data-main-help]');
    await page.evaluate(async()=>{
      const {Modals}=await import('./js/ui/modals.js');
      const test=new Modals(document.querySelector('#modalLayer'),{});
      const q={type:'knowledge',options:['甲','乙','丙','丁'],stem:'应选哪一项？',category:'shi',answer:1};
      window.focusAnswer=test.showQuiz(q,{seconds:90}).then(async result=>{
        await test.showQuizResult(q,result,result.index===1);
        return result;
      });
    });
    await page.locator('.quiz-modal').waitFor();
    await focused('.quiz-modal');
    await press('Escape');
    await press('Tab');
    await focused('.quiz-modal [data-i="0"]');
    await press('Shift+Tab');
    await focused('.quiz-modal [data-i="3"]');
    await page.locator('.quiz-modal [data-i="1"]').focus();
    await press('Enter');
    await focused('.quiz-modal [data-ok]');
    await press('Enter');
    const decision=await page.evaluate(()=>window.focusAnswer);
    assert.equal(decision.index,1);
    await focused('[data-main-help]');
    console.log(w+'x'+h,'键盘操作、嵌套切换、关闭归还及必答题通过');
  });
});
