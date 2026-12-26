import assert from 'node:assert/strict';
import {withBrowser,matrix} from './browser-host.mjs';

await withBrowser(visit=>matrix(visit,async(page,shot)=>{
  const width=page.viewportSize().width;
  const high=width!==320;
  await page.evaluate(v=>localStorage.setItem('feihuaqi_quality',v),high?'high':'low');
  await page.reload();
  const press=async selector=>{
    const target=page.locator(selector).first();
    await target.waitFor();
    await target.scrollIntoViewIfNeeded();
    const size=await target.evaluate(el=>{
      const {left,top,width,height}=el.getBoundingClientRect();
      return {width,height,hit:el.contains(document.elementFromPoint(left+width/2,top+height/2))};
    });
    assert(size.width>43&&size.height>43&&size.hit,selector+' '+JSON.stringify(size));
    await target.click();
  };
  const snap=async name=>{
    await page.waitForTimeout(280);
    await shot(name);
    assert.ok(await page.locator('#battleStage').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'论战横向溢出 '+name);
  };
  await press('[data-main-try]');
  await press('.school-card[data-id=bowen]');
  await press('[data-school-confirm]');
  await press('[data-practice-now]');
  await page.waitForSelector('.bt-brief');
  if(high)await page.locator('.bt-figure img').evaluate(img=>img.decode());
  else assert.equal(await page.locator('.bt-figure img').count(),0);
  await snap('meet');
  assert.match(await page.innerText('.bt-brief'),/周小满/);
  assert.match(await page.innerText('.bt-advice'),/选词/);
  await press('#btPanel .meet-confirm');
  await snap('styles');
  await press('[data-s=ci]');
  await snap('manners');
  await press('[data-m=wanyue]');
  await press('#btRoll');
  await snap('dice');
  assert.match(await page.innerText('#btPanel'),/骰面 \+28%/);
  assert.match(await page.innerText('#btExtra'),/耗 4 灵感 · 余 8/);
  await page.locator('#btExtra').dblclick({delay:35});
  await page.waitForTimeout(90);
  assert.match(await page.innerText('#btPanel'),/骰面 \+32%.*作品 \+6%/);
  assert.match(await page.innerText('#btConfirm'),/保留 8/);
  await press('#btConfirm');
  await press('#btFast');
  await page.waitForSelector('#btClose');
  if(high)assert.match(await page.getAttribute('.bt-figure img','src'),/countered/);
  await snap('verdict');
  assert.match(await page.innerText('.bt-reason'),/诗兴初发.*未生效/);
  assert.match(await page.innerText('.bt-review summary'),/追加耗 4.*收笔余 8/);
  await press('.bt-review summary');
  assert.match(await page.innerText('.bt-review'),/灵感骰/);
  await press('#btClose');
  await press('.stage-intro button');
  await page.waitForFunction(()=>localStorage.getItem('feihua_run_save_tutorial'));
  const result = await page.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem('feihua_run_save_tutorial'));
    return {state:saved.state||saved.s||saved, regular:localStorage.getItem('feihua_run_save'), manual:localStorage.getItem('feihua_run_save_manual')};
  });
  assert.equal(result.regular,null);assert.equal(result.manual,null);
  assert.equal(result.state.turn,0);
  assert.equal(result.state.schoolState.battleSeq||0,0);
  assert.equal(result.state.tutorialState.practiceOffered,true);
  assert.equal(result.state.tutorialState.firstBattleSeen,false);
}));
