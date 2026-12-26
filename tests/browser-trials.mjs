import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {withBrowser} from './browser-host.mjs';
import {repoRoot} from './rules-fixture.mjs';

const file=name=>fileURLToPath(new URL('docs/wenxinqi-review-20261227/execution/trials/'+name+'.json',repoRoot));
const key='feihua_custom_config';
await withBrowser(async visit=>{
  for(const [w,h] of [[390,844],[320,740],[844,390]])await visit(w,h,async(page,shot)=>{
    const click=s=>page.locator(s).click();
    const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    const open=async()=>{
      await page.locator('[data-main-start]').waitFor({timeout:30000});
      await click('[data-main-settings]');
      await click('[data-setting-content]');
      await page.locator('#cfgChoose').waitFor();
      await page.locator('.config-modal').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))));
      assert.ok(await page.locator('.config-modal').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1));
      for(const id of ['cfgChoose','cfgReset','cfgApply','cfgClose']){
        const b=await page.locator('#'+id).boundingBox();
        assert.ok(b.width>=44 && b.height>=44,JSON.stringify(b));
      }
    };
    const apply=async name=>{
      console.log('试载',name);
      const trial=JSON.parse(readFileSync(file(name),'utf8'));
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click('#cfgChoose')]);
      await chooser.setFiles(file(name));
      await page.locator('#cfgMsg').filter({hasText:name+'.json'}).waitFor();
      await click('#cfgApply');
      await page.locator('[data-main-settings] small').filter({hasText:'自定义'}).waitFor();
      await page.locator('#cfgChoose').waitFor({state:'detached'});
      const actual=await read();
      assert.equal(JSON.stringify(actual)===JSON.stringify(trial),true,name);
      await page.reload();
      await open();
      await page.locator('.config-modal [data-config-status]').filter({hasText:'自定义 v'+trial._version}).waitFor();
      assert.equal(JSON.stringify(await read())===JSON.stringify(trial),true);
    };
    await open();
    await shot('import');
    await apply('early-four');
    if(w===390) {
      const prev=await read();
      await page.fill('#cfgTA','{');
      await click('#cfgApply');
      assert.match(await page.innerText('#cfgMsg'),/JSON 解析失败/);
      assert.deepEqual(await read(),prev);
      for(const name of ['interactive','palace','poetry'])await apply(name);
    }
    await click('#cfgReset');
    await page.locator('#cfgChoose').waitFor({state:'detached'});
    await page.reload();
    await open();
    assert.equal(await read(),null);
    assert.equal(await page.locator('[data-main-settings] small').count(),0);
    assert.equal(await page.inputValue('#cfgTA'),'');
    assert.doesNotMatch(await page.innerText('.config-modal [data-config-status]'),/自定义 v/);
    await click('#cfgClose');
    console.log(w+'x'+h,'选择文件 → 应用 → 刷新 → 恢复默认通过');
  });
});
